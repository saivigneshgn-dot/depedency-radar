import os
import time
import unittest
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from accounts import digest
from api import create_app
from models import PasswordReset


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app("sqlite://"))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.credentials = {"email": "alice@example.com", "password": "a long password 123"}

    def register(self):
        response = self.client.post("/api/auth/register", json={"name": "Alice", **self.credentials})
        self.assertEqual(response.status_code, 201, response.text)
        return response

    def test_registration_login_logout_and_duplicate(self):
        self.assertEqual(self.client.get("/api/projects").status_code, 401)
        response = self.register()
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        self.assertNotIn("password", response.json())
        self.assertEqual(self.client.post("/api/auth/register", json={"name": "Alice", **self.credentials}).status_code, 409)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={**self.credentials, "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json=self.credentials).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").json()["email"], "alice@example.com")

    def test_workspace_isolation(self):
        self.register()
        project = self.client.post("/api/projects", json={"name": "Private", "start": "2026-01-01", "deadline": "2026-01-20"}).json()
        notification = self.client.get("/api/notifications").json()[0]
        self.client.post("/api/auth/logout")
        self.client.post("/api/auth/register", json={"name": "Bob", "email": "bob@example.com", "password": "another long password"})
        self.assertEqual(self.client.get("/api/projects").json(), [])
        self.assertEqual(self.client.get("/api/notifications").json(), [])
        self.assertEqual(self.client.get("/api/projects/" + project["id"]).status_code, 404)
        self.assertEqual(self.client.delete("/api/projects/" + project["id"]).status_code, 404)
        self.assertEqual(self.client.post("/api/notifications/" + notification["id"] + "/read").status_code, 404)

    @patch.dict(os.environ, {"DEV_SHOW_RESET_LINK": "true", "SMTP_HOST": ""})
    def test_reset_is_single_use_and_revokes_sessions(self):
        self.register()
        response = self.client.post("/api/auth/forgot-password", json={"email": self.credentials["email"]})
        fragment = urlparse(response.json()["development_reset_link"]).fragment
        token = parse_qs(fragment.partition("?")[2])["token"][0]
        reset = {"token": token, "password": "a new long password 456"}
        self.assertEqual(self.client.post("/api/auth/reset-password", json=reset).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.post("/api/auth/reset-password", json=reset).status_code, 400)
        self.assertEqual(self.client.post("/api/auth/login", json=self.credentials).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={**self.credentials, "password": reset["password"]}).status_code, 200)

    def test_cross_origin_mutation_rejected(self):
        response = self.client.post("/api/auth/logout", headers={"Origin": "https://untrusted.example"})
        self.assertEqual(response.status_code, 403)

    def test_password_minimum_is_eight_characters(self):
        data = {"name": "Alice", "email": "alice@example.com", "password": "1234567"}
        self.assertEqual(self.client.post("/api/auth/register", json=data).status_code, 422)
        data["password"] = "12345678"
        self.assertEqual(self.client.post("/api/auth/register", json=data).status_code, 201)
        self.assertEqual(self.client.post("/api/auth/login", json={
            "email": data["email"], "password": data["password"]
        }).status_code, 200)

    @patch.dict(os.environ, {"DEV_SHOW_RESET_LINK": "false", "SMTP_HOST": ""})
    def test_recovery_without_email_configuration_is_unavailable(self):
        response = self.client.post("/api/auth/forgot-password", json={"email": "unknown@example.com"})
        self.assertEqual(response.status_code, 503)

    @patch.dict(os.environ, {"DEV_SHOW_RESET_LINK": "false", "SMTP_HOST": "mail.example.com",
                             "SMTP_FROM": "noreply@example.com", "SMTP_USER": "", "SMTP_STARTTLS": "true"})
    @patch("accounts.smtplib.SMTP")
    def test_recovery_sends_email_without_returning_token(self, smtp):
        self.register()
        known = self.client.post("/api/auth/forgot-password", json={"email": self.credentials["email"]})
        unknown = self.client.post("/api/auth/forgot-password", json={"email": "unknown@example.com"})
        self.assertEqual(known.json(), unknown.json())
        mail = smtp.return_value.__enter__.return_value
        mail.send_message.assert_called_once()
        self.assertIn("#reset-password?token=", mail.send_message.call_args.args[0].get_content())

    @patch.dict(os.environ, {"DEV_SHOW_RESET_LINK": "true", "SMTP_HOST": ""})
    def test_expired_reset_is_rejected(self):
        self.register()
        result = self.client.post("/api/auth/forgot-password", json={"email": self.credentials["email"]})
        fragment = urlparse(result.json()["development_reset_link"]).fragment
        token = parse_qs(fragment.partition("?")[2])["token"][0]
        with Session(self.client.app.state.database_engine) as db:
            db.execute(update(PasswordReset).where(PasswordReset.token_hash == digest(token))
                       .values(expires_at=int(time.time()) - 1))
            db.commit()
        response = self.client.post("/api/auth/reset-password", json={"token": token, "password": "another long password"})
        self.assertEqual(response.status_code, 400)
