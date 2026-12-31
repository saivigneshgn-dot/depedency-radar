"""Baseline the project, task and notification tables."""

from alembic import op
import sqlalchemy as sa

revision = "0001_workspace"
down_revision = None
branch_labels = None
depends_on = None


def existing_table(name, required):
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(name):
        return False
    actual = {column["name"] for column in inspector.get_columns(name)}
    if not set(required).issubset(actual):
        raise RuntimeError(f"Existing table {name} does not match the workspace baseline.")
    return True


def upgrade():
    # Earlier local versions created these tables directly. Adopt them without
    # recreating or clearing any existing project data.
    if not existing_table("projects", ["id", "name", "description", "start", "deadline", "priority", "category", "archived"]):
        op.create_table(
            "projects",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("start", sa.Date(), nullable=False),
            sa.Column("deadline", sa.Date(), nullable=False),
            sa.Column("priority", sa.String(20), nullable=False),
            sa.Column("category", sa.String(50), nullable=False),
            sa.Column("archived", sa.Boolean(), nullable=False),
        )
    if not existing_table("tasks", ["id", "project_id", "name", "duration", "predecessors", "status", "owner"]):
        op.create_table(
            "tasks",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id"), nullable=False),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("duration", sa.Integer(), nullable=False),
            sa.Column("predecessors", sa.JSON(), nullable=False),
            sa.Column("status", sa.String(30), nullable=False),
            sa.Column("owner", sa.String(100), nullable=False),
        )
        op.create_index("ix_tasks_project_id", "tasks", ["project_id"])
    if not existing_table("notifications", ["id", "project_id", "task_id", "message", "created_at", "read"]):
        op.create_table(
            "notifications",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
            sa.Column("task_id", sa.String(36), nullable=True),
            sa.Column("message", sa.String(300), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("read", sa.Boolean(), nullable=False),
        )
        op.create_index("ix_notifications_project_id", "notifications", ["project_id"])


def downgrade():
    raise RuntimeError("The workspace baseline cannot be downgraded automatically.")
