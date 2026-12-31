import unittest

from fastapi.testclient import TestClient

from api import create_app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app("sqlite://"))
        self.client.__enter__()
        response = self.client.post("/api/auth/register", json={
            "name": "Test User", "email": "test@example.com", "password": "test password 123"
        })
        self.assertEqual(response.status_code, 201, response.text)
        self.project = {
            "name": "Example", "description": "Test project",
            "start": "2026-01-01", "deadline": "2026-01-20",
            "tasks": [
                {"id": "a", "name": "Design", "duration": 2},
                {"id": "b", "name": "Build", "duration": 4, "predecessors": ["a"]},
                {"id": "c", "name": "Test", "duration": 2, "predecessors": ["b"]},
            ],
        }

    def tearDown(self):
        self.client.__exit__(None, None, None)

    def create(self):
        response = self.client.post("/api/projects", json=self.project)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_create_and_schedule(self):
        p = self.create()
        self.assertEqual(p["schedule"]["duration"], 8)
        self.assertTrue(p["schedule"]["timings"]["b"]["critical"])
        self.assertEqual(len(self.client.get("/api/projects").json()), 1)

    def test_simulation_does_not_change_project(self):
        p = self.create()
        result = self.client.post(f"/api/projects/{p['id']}/simulate", json={"task_id": "b", "extra_days": 3})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["project_delay"], 3)
        self.assertEqual(result.json()["affected_tasks"], ["c"])
        self.assertEqual(self.client.get(f"/api/projects/{p['id']}").json()["schedule"]["duration"], 8)

    def test_reject_cycle_without_changing_data(self):
        p = self.create()
        result = self.client.put(f"/api/projects/{p['id']}/tasks/a", json={
            "id": "a", "name": "Design", "duration": 2, "predecessors": ["c"],
        })
        self.assertEqual(result.status_code, 422)
        self.assertEqual(self.client.get(f"/api/projects/{p['id']}").json()["schedule"]["duration"], 8)

    def test_task_updates_and_notifications(self):
        p = self.create()
        result = self.client.put(f"/api/projects/{p['id']}/tasks/b", json={
            "id": "b", "name": "Build", "duration": 5, "predecessors": ["a"],
        })
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["schedule"]["duration"], 9)
        notifications = self.client.get("/api/notifications").json()
        self.assertEqual(len(notifications), 2)
        item = next(n for n in notifications if n["task_id"] == "b")
        self.assertEqual(self.client.post(f"/api/notifications/{item['id']}/read").status_code, 200)

    def test_delete_requires_unlinking(self):
        p = self.create()
        self.assertEqual(self.client.delete(f"/api/projects/{p['id']}/tasks/a").status_code, 409)
        self.assertEqual(self.client.delete(f"/api/projects/{p['id']}").status_code, 204)
        self.assertEqual(self.client.get("/api/projects").json(), [])

    def test_bulk_import_and_invalid_dates(self):
        p = self.create()
        result = self.client.post(f"/api/projects/{p['id']}/tasks/bulk", json=[
            {"id": "d", "name": "Docs", "duration": 1, "predecessors": ["a"]},
        ])
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(result.json()["tasks"]), 4)
        self.project["deadline"] = "2025-01-01"
        self.assertEqual(self.client.post("/api/projects", json=self.project).status_code, 422)


if __name__ == "__main__":
    unittest.main()
