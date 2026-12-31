"""DependencyRadar workspace API. Intended for a trusted local workspace."""

from contextlib import asynccontextmanager
import atexit
from datetime import date
import os
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from models import Base, DATABASE_URL, Notification, Project, TaskRow, database, new_id
from accounts import install_accounts
from scheduling import Task, analyze, simulate_delay


class TaskInput(BaseModel):
    id: str = Field(default_factory=new_id, max_length=36)
    name: str = Field(min_length=1, max_length=200)
    duration: int = Field(ge=0, le=3650)
    predecessors: list[str] = Field(default_factory=list)
    status: Literal["Pending", "In progress", "Blocked", "Completed"] = "Pending"
    owner: str = Field(default="", max_length=100)


class ProjectInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    start: date
    deadline: date
    priority: Literal["Low", "Medium", "High"] = "Medium"
    category: str = Field(default="Software", max_length=50)
    tasks: list[TaskInput] = Field(default_factory=list)


class ProjectEdit(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    start: date
    deadline: date
    priority: Literal["Low", "Medium", "High"] = "Medium"
    category: str = Field(default="Software", max_length=50)
    archived: bool = False


class DelayInput(BaseModel):
    task_id: str
    extra_days: int = Field(ge=0, le=3650)


def create_app(url: str = DATABASE_URL) -> FastAPI:
    engine, sessions = database(url)

    @asynccontextmanager
    async def lifespan(app):
        yield
        engine.dispose()

    app = FastAPI(title="DependencyRadar", lifespan=lifespan)
    app.state.database_engine = engine

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Validation errors must never echo submitted passwords or reset tokens.
        return JSONResponse({"detail": "Check the entered values and try again."}, status_code=422)

    def session():
        with sessions() as db:
            yield db

    current_user = install_accounts(app, session)

    def get_project(db: Session, project_id: str, user_id: str) -> Project:
        p = db.scalar(select(Project).where(Project.id == project_id, Project.user_id == user_id))
        if p is None:
            raise HTTPException(404, "Project not found.")
        return p

    def graph(tasks):
        return [Task(t.id, t.duration, tuple(t.predecessors)) for t in tasks]

    def validate(tasks):
        try:
            return analyze(graph(tasks))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    def log(db, project_id, message, task_id=None):
        db.add(Notification(project_id=project_id, task_id=task_id, message=message))

    def serialize(p):
        schedule = validate(p.tasks)
        blocked = sum(
            t.status == "Blocked" or (
                t.status == "Pending" and any(
                    next(x for x in p.tasks if x.id == pred).status != "Completed"
                    for pred in t.predecessors
                )
            ) for t in p.tasks
        )
        days = (p.deadline - p.start).days
        penalty = 30 if schedule.duration > days else 15 if schedule.duration > days * .85 else 0
        score = max(0, 100 - min(40, blocked * 8) - penalty)
        return {
            "id": p.id, "name": p.name, "description": p.description,
            "start": p.start, "deadline": p.deadline, "priority": p.priority,
            "category": p.category, "archived": p.archived,
            "tasks": [
                {"id": t.id, "name": t.name, "duration": t.duration,
                 "predecessors": t.predecessors, "status": t.status, "owner": t.owner}
                for t in p.tasks
            ],
            "schedule": {
                "duration": schedule.duration, "order": schedule.order,
                "critical_edges": schedule.critical_edges,
                "timings": {
                    k: {"start": v.start, "finish": v.finish, "slack": v.slack, "critical": v.critical}
                    for k, v in schedule.timings.items()
                },
            },
            "health": {"score": score, "blocked": blocked, "schedule_penalty": penalty},
        }

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/projects")
    def list_projects(db: Session = Depends(session), user=Depends(current_user)):
        return [serialize(p) for p in db.scalars(select(Project).where(Project.user_id == user.id).order_by(Project.name))]

    @app.post("/api/projects", status_code=201)
    def create_project(data: ProjectInput, db: Session = Depends(session), user=Depends(current_user)):
        if data.deadline < data.start:
            raise HTTPException(422, "Deadline must follow the start date.")
        validate(data.tasks)
        # Task identifiers must be globally unique across projects.
        if any(db.get(TaskRow, t.id) is not None for t in data.tasks):
            raise HTTPException(409, "A task ID already exists.")
        p = Project(**data.model_dump(exclude={"tasks"}), user_id=user.id)
        p.tasks = [TaskRow(**t.model_dump()) for t in data.tasks]
        db.add(p)
        db.flush()
        log(db, p.id, "Project created · " + p.name)
        db.commit()
        return serialize(p)

    @app.get("/api/projects/{project_id}")
    def read_project(project_id: str, db: Session = Depends(session), user=Depends(current_user)):
        return serialize(get_project(db, project_id, user.id))

    @app.put("/api/projects/{project_id}")
    def edit_project(project_id: str, data: ProjectEdit, db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        if data.deadline < data.start:
            raise HTTPException(422, "Deadline must follow the start date.")
        for key, value in data.model_dump().items():
            setattr(p, key, value)
        log(db, p.id, "Project updated · " + p.name)
        db.commit()
        return serialize(p)

    @app.delete("/api/projects/{project_id}", status_code=204)
    def delete_project(project_id: str, db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        for n in db.scalars(select(Notification).where(Notification.project_id == p.id)):
            db.delete(n)
        db.delete(p)
        db.commit()

    @app.put("/api/projects/{project_id}/tasks/{task_id}")
    def save_task(project_id: str, task_id: str, data: TaskInput, db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        if task_id != data.id:
            raise HTTPException(422, "Task ID does not match.")
        existing = next((t for t in p.tasks if t.id == task_id), None)
        other = db.get(TaskRow, task_id)
        if other and other.project_id != p.id:
            raise HTTPException(409, "Task belongs to another project.")
        validate([t for t in p.tasks if t.id != task_id] + [data])
        if existing is None:
            p.tasks.append(TaskRow(**data.model_dump()))
        else:
            for key, value in data.model_dump(exclude={"id"}).items():
                setattr(existing, key, value)
        log(db, p.id, "Task updated · " + data.name, task_id)
        db.commit()
        return serialize(p)

    @app.post("/api/projects/{project_id}/tasks/bulk")
    def bulk_tasks(project_id: str, data: list[TaskInput], db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        if any(db.get(TaskRow, t.id) is not None for t in data):
            raise HTTPException(409, "A task ID already exists.")
        validate(list(p.tasks) + data)
        p.tasks.extend(TaskRow(**t.model_dump()) for t in data)
        log(db, p.id, f"Imported {len(data)} tasks")
        db.commit()
        return serialize(p)

    @app.delete("/api/projects/{project_id}/tasks/{task_id}")
    def delete_task(project_id: str, task_id: str, db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        t = next((t for t in p.tasks if t.id == task_id), None)
        if t is None:
            raise HTTPException(404, "Task not found.")
        if any(task_id in x.predecessors for x in p.tasks):
            raise HTTPException(409, "Remove dependent links before deleting this task.")
        p.tasks.remove(t)
        log(db, p.id, "Task removed · " + t.name)
        db.commit()
        return serialize(p)

    @app.post("/api/projects/{project_id}/simulate")
    def simulate(project_id: str, data: DelayInput, db: Session = Depends(session), user=Depends(current_user)):
        p = get_project(db, project_id, user.id)
        try:
            result = simulate_delay(graph(p.tasks), data.task_id, data.extra_days)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        return {
            "baseline_duration": result["baseline"].duration,
            "scenario_duration": result["scenario"].duration,
            "project_delay": result["project_delay"],
            "affected_tasks": result["affected_tasks"],
            "critical_tasks": [k for k, v in result["scenario"].timings.items() if v.critical],
            "timings": {k: {"start": v.start, "finish": v.finish, "slack": v.slack}
                        for k, v in result["scenario"].timings.items()},
        }

    @app.get("/api/notifications")
    def notifications(db: Session = Depends(session), user=Depends(current_user)):
        return [{"id": n.id, "project_id": n.project_id, "task_id": n.task_id,
                 "message": n.message, "created_at": n.created_at, "read": n.read}
                for n in db.scalars(select(Notification).join(Project).where(Project.user_id == user.id).order_by(Notification.created_at.desc()))]

    @app.post("/api/notifications/{notification_id}/read")
    def read_notification(notification_id: str, db: Session = Depends(session), user=Depends(current_user)):
        n = db.scalar(select(Notification).join(Project).where(Notification.id == notification_id, Project.user_id == user.id))
        if n is None:
            raise HTTPException(404, "Notification not found.")
        n.read = True
        db.commit()
        return {"read": True}

    return app


app = create_app()
atexit.register(app.state.database_engine.dispose)

# An optional built frontend can be served by the API for a local preview.
if os.environ.get("WEB_DIST"):
    app.mount("/", StaticFiles(directory=os.environ["WEB_DIST"], html=True), name="web")
