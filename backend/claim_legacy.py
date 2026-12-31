"""Explicit local administrator operation for projects from pre-account versions."""
import argparse

from sqlalchemy import select, update

from models import DATABASE_URL, Project, User, database


def main():
    parser = argparse.ArgumentParser(description="Assign all unowned legacy projects to an existing account.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--confirm", action="store_true", help="Confirm ownership transfer")
    args = parser.parse_args()
    if not args.confirm:
        parser.error("Back up the database first, then pass --confirm to assign unowned projects.")
    engine, sessions = database(DATABASE_URL)
    try:
        with sessions.begin() as db:
            user = db.scalar(select(User).where(User.email == args.email.strip().lower()))
            if not user:
                parser.error("Create the destination account first.")
            result = db.execute(update(Project).where(Project.user_id.is_(None)).values(user_id=user.id))
            print(f"Assigned {result.rowcount} legacy projects to {user.email}.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
