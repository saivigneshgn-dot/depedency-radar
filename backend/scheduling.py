"""Dependency scheduling for tasks measured in whole calendar days."""

from dataclasses import dataclass, replace
from heapq import heapify, heappop, heappush


@dataclass(frozen=True)
class Task:
    id: str
    duration: int
    predecessors: tuple[str, ...] = ()


@dataclass(frozen=True)
class TaskTiming:
    start: int
    finish: int
    latest_start: int
    slack: int

    @property
    def critical(self) -> bool:
        return self.slack == 0


@dataclass(frozen=True)
class Schedule:
    duration: int
    order: tuple[str, ...]
    timings: dict[str, TaskTiming]
    critical_edges: tuple[tuple[str, str], ...]


def analyze(tasks: list[Task]) -> Schedule:
    """Calculate earliest times and total float for a finish-to-start DAG.

    Time starts at day zero. Resources are assumed available. A zero-duration
    task is a milestone. Critical edges must connect critical tasks without a
    gap in their earliest times.
    """
    by_id: dict[str, Task] = {}
    for task in tasks:
        if not isinstance(task.id, str) or not task.id.strip():
            raise ValueError("Task IDs must be nonempty strings.")
        if task.id in by_id:
            raise ValueError(f"Duplicate task ID: {task.id}")
        if type(task.duration) is not int or task.duration < 0:
            raise ValueError(f"Invalid duration for {task.id}.")
        if len(set(task.predecessors)) != len(task.predecessors):
            raise ValueError(f"Duplicate prerequisite for {task.id}.")
        by_id[task.id] = task

    successors: dict[str, list[str]] = {key: [] for key in by_id}
    indegree = {key: len(task.predecessors) for key, task in by_id.items()}
    for task in tasks:
        for predecessor in task.predecessors:
            if predecessor not in by_id:
                raise ValueError(f"Unknown prerequisite {predecessor} for {task.id}.")
            successors[predecessor].append(task.id)

    ready = [key for key, count in indegree.items() if count == 0]
    heapify(ready)
    order: list[str] = []
    starts: dict[str, int] = {}
    finishes: dict[str, int] = {}
    while ready:
        key = heappop(ready)
        task = by_id[key]
        order.append(key)
        starts[key] = max((finishes[p] for p in task.predecessors), default=0)
        finishes[key] = starts[key] + task.duration
        for child in successors[key]:
            indegree[child] -= 1
            if indegree[child] == 0:
                heappush(ready, child)

    if len(order) != len(tasks):
        raise ValueError("Circular dependency detected.")

    duration = max(finishes.values(), default=0)
    latest: dict[str, int] = {}
    for key in reversed(order):
        latest_finish = min((latest[c] for c in successors[key]), default=duration)
        latest[key] = latest_finish - by_id[key].duration

    timings = {
        key: TaskTiming(starts[key], finishes[key], latest[key], latest[key] - starts[key])
        for key in order
    }
    critical_edges = tuple(
        (parent, child)
        for child in order
        for parent in by_id[child].predecessors
        if timings[parent].critical
        and timings[child].critical
        and finishes[parent] == starts[child]
    )
    return Schedule(duration, tuple(order), timings, critical_edges)


def simulate_delay(tasks: list[Task], task_id: str, extra_days: int) -> dict:
    """Compare a hypothetical duration increase without changing the input."""
    if type(extra_days) is not int or extra_days < 0:
        raise ValueError("Extra days must be a nonnegative integer.")
    if not any(task.id == task_id for task in tasks):
        raise ValueError(f"Unknown task: {task_id}")
    baseline = analyze(tasks)
    changed = [
        replace(task, duration=task.duration + extra_days) if task.id == task_id else task
        for task in tasks
    ]
    scenario = analyze(changed)
    affected = [
        key for key in scenario.order
        if scenario.timings[key].start > baseline.timings[key].start
    ]
    return {
        "baseline": baseline,
        "scenario": scenario,
        "project_delay": scenario.duration - baseline.duration,
        "affected_tasks": affected,
    }
