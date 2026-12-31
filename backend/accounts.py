"""Account endpoints and server-side sessions for the local workspace."""
import hashlib
import logging
import os
import secrets
import smtplib
import time
from collections import deque
from email.message import EmailMessage
from threading import Lock
from urllib.parse import urlencode

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from models import PasswordReset, User, UserSession

hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
SESSION_SECONDS = 7 * 24 * 3600
RESET_SECONDS = 30 * 60
COOKIE = "dr_session"
log = logging.getLogger(__name__)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def verify_password(stored, password):
    try:
        return hasher.verify(stored, password)
    except (VerificationError, InvalidHashError):
        return False


class Registration(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Recovery(BaseModel):
    email: EmailStr


class Reset(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(min_length=8, max_length=128)


def public_user(user):
    return {"id": user.id, "name": user.name, "email": user.email}


def reset_link(token):
    origin = os.environ.get("APP_ORIGIN", "http://127.0.0.1:4173").rstrip("/")
    # Fragments stay in the browser and do not enter HTTP access logs.
    return origin + "/#reset-password?" + urlencode({"token": token})


def deliver_reset(email, link):
    host = os.environ.get("SMTP_HOST")
    if host:
        message = EmailMessage()
        message["From"] = os.environ["SMTP_FROM"]
        message["To"] = email
        message["Subject"] = "Reset your DependencyRadar password"
        message.set_content("Use this link within 30 minutes to reset your password:\n" + link)
        try:
            with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", "587")), timeout=10) as smtp:
                if os.environ.get("SMTP_STARTTLS", "true").lower() == "true":
                    import ssl
                    smtp.starttls(context=ssl.create_default_context())
                if os.environ.get("SMTP_USER"):
                    smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
                smtp.send_message(message)
        except (OSError, smtplib.SMTPException):
            log.error("Password reset email delivery failed")


def install_accounts(app, session):
    attempts = {}
    lock = Lock()
    dummy_hash = hasher.hash(secrets.token_urlsafe(32))

    def throttle(request):
        key = request.client.host if request.client else "unknown"
        now = time.monotonic()
        with lock:
            for k in list(attempts):
                if attempts[k][-1] < now - 300:
                    del attempts[k]
            if key not in attempts and len(attempts) >= 10000:
                raise HTTPException(429, "Try again later.")
            queue = attempts.setdefault(key, deque())
            while queue and queue[0] < now - 300:
                queue.popleft()
            if len(queue) >= 30:
                raise HTTPException(429, "Too many attempts. Try again in five minutes.")
            queue.append(now)

    @app.middleware("http")
    async def browser_origin_check(request, call_next):
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            configured = os.environ.get("APP_ORIGIN", "http://127.0.0.1:4173").rstrip("/")
            allowed = {configured, "http://localhost:4173", "http://127.0.0.1:4173",
                       "http://localhost:5173", "http://127.0.0.1:5173",
                       "http://localhost:8000", "http://127.0.0.1:8000"}
            if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin not in allowed):
                from starlette.responses import JSONResponse
                return JSONResponse({"detail": "Request origin is not allowed."}, status_code=403)
        return await call_next(request)

    def current_user(request: Request, db=Depends(session)):
        token = request.cookies.get(COOKIE, "")
        row = db.get(UserSession, digest(token)) if token else None
        if not row or row.expires_at <= int(time.time()):
            raise HTTPException(401, "Please sign in.")
        user = db.get(User, row.user_id)
        if not user:
            raise HTTPException(401, "Please sign in.")
        return user

    def start_session(db, response, user):
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute(delete(UserSession).where(UserSession.expires_at <= now))
        db.add(UserSession(token_hash=digest(token), user_id=user.id, expires_at=now + SESSION_SECONDS))
        db.commit()
        response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                            secure=os.environ.get("COOKIE_SECURE", "false").lower() == "true",
                            samesite="strict", path="/api")

    @app.post("/api/auth/register", status_code=201)
    def register(data: Registration, request: Request, response: Response, db=Depends(session)):
        throttle(request)
        name, email = data.name.strip(), str(data.email).lower()
        if not name:
            raise HTTPException(422, "Enter a display name.")
        user = User(name=name, email=email, password_hash=hasher.hash(data.password))
        db.add(user)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "An account with this email already exists.")
        start_session(db, response, user)
        return public_user(user)

    @app.post("/api/auth/login")
    def login(data: Login, request: Request, response: Response, db=Depends(session)):
        throttle(request)
        user = db.scalar(select(User).where(User.email == str(data.email).lower()))
        valid = verify_password(user.password_hash if user else dummy_hash, data.password)
        if not user or not valid:
            raise HTTPException(401, "Invalid email or password.")
        start_session(db, response, user)
        return public_user(user)

    @app.get("/api/auth/me")
    def me(user=Depends(current_user)):
        return public_user(user)

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, response: Response, db=Depends(session)):
        token = request.cookies.get(COOKIE)
        if token:
            db.execute(delete(UserSession).where(UserSession.token_hash == digest(token)))
            db.commit()
        response.delete_cookie(COOKIE, path="/api", samesite="strict")

    @app.post("/api/auth/forgot-password")
    def forgot(data: Recovery, request: Request, background: BackgroundTasks, db=Depends(session)):
        throttle(request)
        if not os.environ.get("SMTP_HOST") and os.environ.get("DEV_SHOW_RESET_LINK", "false").lower() != "true":
            raise HTTPException(503, "Password recovery is temporarily unavailable. Please contact the workspace administrator.")
        user = db.scalar(select(User).where(User.email == str(data.email).lower()))
        result = {"message": "If the account exists, a reset link will be sent."}
        if user:
            token = secrets.token_urlsafe(32)
            db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
            db.add(PasswordReset(token_hash=digest(token), user_id=user.id,
                                 expires_at=int(time.time()) + RESET_SECONDS))
            db.commit()
            link = reset_link(token)
            if os.environ.get("SMTP_HOST"):
                background.add_task(deliver_reset, user.email, link)
            if os.environ.get("DEV_SHOW_RESET_LINK", "false").lower() == "true":
                result["development_reset_link"] = link
        return result

    @app.post("/api/auth/reset-password")
    def reset(data: Reset, request: Request, db=Depends(session)):
        throttle(request)
        token_hash = digest(data.token)
        row = db.get(PasswordReset, token_hash)
        if not row or row.expires_at <= int(time.time()):
            raise HTTPException(400, "This reset link is invalid or expired.")
        password_hash = hasher.hash(data.password)
        user_id = row.user_id
        deleted = db.execute(delete(PasswordReset).where(
            PasswordReset.token_hash == token_hash, PasswordReset.expires_at > int(time.time())
        )).rowcount
        if deleted != 1:
            db.rollback()
            raise HTTPException(400, "This reset link is invalid or expired.")
        user = db.get(User, user_id)
        user.password_hash = password_hash
        db.execute(delete(UserSession).where(UserSession.user_id == user_id))
        db.commit()
        return {"message": "Password updated. Please sign in."}

    return current_user
