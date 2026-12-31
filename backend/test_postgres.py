"""Optional integration test against a disposable PostgreSQL database."""

import os
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

from api import create_app
from models import Project, User, UserSession


@unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "PostgreSQL test database not configured")
class PostgresTests(unittest.TestCase):
    def test_persistent_schedule_and_simulation(self):
        url = os.environ["TEST_DATABASE_URL"]
        project_id = None
        design, build = str(uuid4()), str(uuid4())
        email, password = str(uuid4()) + "@example.com", "integration password 123"
        with TestClient(create_app(url)) as client:
            registered = client.post("/api/auth/register", json={"name": "Integration", "email": email, "password": password})
            self.assertEqual(registered.status_code, 201, registered.text)
            def cleanup_account():
                engine = create_engine(url)
                try:
                    with Session(engine) as db:
                        user = db.scalar(select(User).where(User.email == email))
                        if user:
                            for project in db.scalars(select(Project).where(Project.user_id == user.id)):
                                db.delete(project)
                            db.execute(delete(UserSession).where(UserSession.user_id == user.id))
                            db.delete(user)
                            db.commit()
                finally:
                    engine.dispose()
            self.addCleanup(cleanup_account)
            response = client.post("/api/projects", json={
                "name": "Integration test project",
                "start": "2026-01-01",
                "deadline": "2026-01-20",
                "tasks": [
                    {"id": design, "name": "Design", "duration": 2},
                    {"id": build, "name": "Build", "duration": 4,
                     "predecessors": [design]},
                ],
            })
            self.assertEqual(response.status_code, 201, response.text)
            project_id = response.json()["id"]
            try:
                self.assertEqual(response.json()["schedule"]["duration"], 6)
                scenario = client.post(f"/api/projects/{project_id}/simulate", json={
                    "task_id": build, "extra_days": 2,
                })
                self.assertEqual(scenario.status_code, 200)
                self.assertEqual(scenario.json()["scenario_duration"], 8)
                with TestClient(create_app(url)) as second_client:
                    self.assertEqual(second_client.post("/api/auth/login", json={"email": email, "password": password}).status_code, 200)
                    saved = second_client.get(f"/api/projects/{project_id}")
                    self.assertEqual(saved.status_code, 200)
                    self.assertEqual(saved.json()["schedule"]["duration"], 6)
            finally:
                if project_id:
                    client.delete(f"/api/projects/{project_id}")
