# DependencyRadar

[**Open the live app**](https://dependencyradar.vercel.app)

DependencyRadar is a full-stack project planning workspace that maps task dependencies, identifies critical work and simulates how delays affect a schedule. Each account has its own projects and notifications.

[![Verify DependencyRadar](https://github.com/saivigneshgn-dot/depedency-radar/actions/workflows/verify.yml/badge.svg)](https://github.com/saivigneshgn-dot/depedency-radar/actions/workflows/verify.yml)

## Features

- Create and manage projects, tasks, prerequisites and task owners.
- Explore an interactive dependency graph with critical tasks and float.
- Simulate a task delay and inspect the projected finish and downstream effects.
- Review task tables, Kanban boards, health scores and notifications.
- Import tasks from CSV and start from project templates.
- Register, sign in, sign out and reset a password.
- Switch between light and dark themes.

## Screenshots

### Home
![DependencyRadar home page](docs/screenshots/home.jpg)

### Project dashboard
![Project dashboard with sample data](docs/screenshots/dashboard.jpg)

### Dependency map
![Interactive dependency map for the sample project](docs/screenshots/dependency-map.jpg)

### Delay simulator
![Delay simulation for the sample project](docs/screenshots/simulator.jpg)

### Sign in
![DependencyRadar sign-in page](docs/screenshots/sign-in.jpg)

Screenshots use a synthetic e-commerce project.

## Live deployment

The hosted app runs on Vercel with a FastAPI function and Neon PostgreSQL. Open the live app above and sign up to create a private workspace.

For a separate Vercel deployment, import this repository with the FastAPI preset, connect a PostgreSQL database through the Vercel Marketplace, and set `DATABASE_URL` in the production environment. The included `vercel.json` builds the React interface. Set `APP_ORIGIN` to your public HTTPS origin if using a custom domain.

Password recovery email requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, and, if required by your provider, `SMTP_USER` and `SMTP_PASSWORD`. The live app reports recovery as unavailable until email delivery is configured. Keep credentials in Vercel environment variables.

## Technology

| Area | Technologies |
| --- | --- |
| Interface | React, JavaScript, CSS, Vite |
| API | Python, FastAPI, Pydantic |
| Data | PostgreSQL, SQLAlchemy, Alembic |
| Accounts | Argon2 password hashing, server-side sessions, optional SMTP recovery |
| Delivery | Docker Compose, GitHub Actions |
| Tests | Python unittest, FastAPI TestClient |

## Local quick start with Docker

Install Docker Desktop or Docker Engine with Compose. From the repository root run

```sh
docker compose up --build
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173), select **Sign up**, and create an account with a password of at least 8 characters. Create a project from a template or start with a blank project.

To stop the services, run `docker compose down`. The named database volume retains your projects.

On Windows, run the full verification script from PowerShell

```powershell
./verify-docker.ps1
```

The script builds and starts the services, checks the API and website, and runs the tests against PostgreSQL.

## Local development

Requirements are Python 3.13+ and Node.js 24. From the repository root, create a virtual environment and install the backend dependencies.

```powershell
python -m venv .venv
./.venv/Scripts/python -m pip install -r backend/requirements.txt
cd backend
../.venv/Scripts/python -m uvicorn api:app --reload
```

In a second terminal, from the repository root run

```sh
cd frontend
npm install
npm run dev
```

Open the Vite address printed in the terminal. The development server forwards API requests to port 8000. The API defaults to a local SQLite database. Set `DATABASE_URL` to a `postgresql+psycopg://` SQLAlchemy URL to use PostgreSQL.

## How scheduling works

Tasks have whole-day durations and finish-to-start prerequisites. The Python engine validates the dependency graph, calculates earliest and latest times, and identifies zero-float critical tasks. Multiple critical branches and zero-duration milestones are supported. A delay scenario leaves the saved project unchanged until the user applies it.

Health scores are rule-based indicators. They start at 100 and deduct points for blocked work and schedule pressure. Resource capacity and working-day calendars are outside the current model.

## CSV import

Use the columns `name,duration,depends_on`. Separate multiple prerequisite names with `|`. Names must be unique within the import. See [the example CSV](examples/ecommerce-tasks.csv).

## Architecture

```mermaid
flowchart LR
    Browser[React interface] --> API[FastAPI]
    API --> Scheduler[Python scheduling engine]
    API --> ORM[SQLAlchemy]
    ORM --> DB[(PostgreSQL or SQLite)]
    Migrations[Alembic migrations] --> DB
```

```text
backend/          API, scheduling engine, models, migrations and tests
frontend/         React interface and production build
examples/         Sample CSV import
docs/screenshots/ Project screenshots using synthetic data
.github/workflows/ Automated verification
compose.yaml      Local database, API and web services
```

## Accounts and recovery

Each account can access only its own projects and notifications. Password reset links expire after 30 minutes, are single-use, and invalidate existing sessions when used.

Local Docker development displays a reset link on the forgot-password page. For email delivery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, and optionally `SMTP_USER` and `SMTP_PASSWORD`. Set `APP_ORIGIN` to the browser-facing origin and `DEV_SHOW_RESET_LINK=false`. SMTP uses STARTTLS by default. Use `COOKIE_SECURE=true` with HTTPS.

The default Compose settings are for local development. Before public deployment, configure HTTPS, secret management, shared rate limiting and operational monitoring, and arrange an independent security review.

### Existing projects

The account migration preserves older projects without assigning them to an account. Back up the database, create the destination account, and then run the following command from the repository root. It assigns **all** unowned legacy projects to that account.

```sh
docker compose exec api python claim_legacy.py --email your-email@example.com --confirm
```

Alembic migrations run at API startup. The baseline checks required columns when adopting an older workspace. Back up existing data before upgrading.

## Testing

```sh
cd backend
python -m unittest discover -v
```

Set `TEST_DATABASE_URL` to a disposable PostgreSQL database URL to include the integration test. The remaining API tests use isolated SQLite databases.

```sh
cd frontend
npm run build
```

The latest Docker Desktop verification passed **25 tests**, including the PostgreSQL integration and password-length tests. See [VERIFICATION.md](VERIFICATION.md) for details.
