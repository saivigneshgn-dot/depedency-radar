"""Vercel entry point for the same-origin web app and API."""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "backend"))

if os.environ.get("VERCEL"):
    database_url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
    if not database_url or not database_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        raise RuntimeError("Configure a PostgreSQL DATABASE_URL in Vercel.")
    if database_url.startswith("postgres://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgres://"):]
    elif database_url.startswith("postgresql://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgresql://"):]
    os.environ["DATABASE_URL"] = database_url
    os.environ["COOKIE_SECURE"] = "true"
    os.environ["DEV_SHOW_RESET_LINK"] = "false"
    hostname = (os.environ.get("VERCEL_PROJECT_PRODUCTION_URL")
                if os.environ.get("VERCEL_ENV") == "production"
                else os.environ.get("VERCEL_URL"))
    if hostname:
        os.environ.setdefault("APP_ORIGIN", "https://" + hostname)

os.environ["WEB_DIST"] = str(ROOT / "frontend" / "dist")
from api import app
