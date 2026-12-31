from alembic import context
from sqlalchemy import create_engine

from models import Base, DATABASE_URL

config = context.config


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    context.configure(url=DATABASE_URL, target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    connection = config.attributes.get("connection")
    if connection is not None:
        run(connection)
    else:
        engine = create_engine(DATABASE_URL)
        try:
            with engine.connect() as connection:
                run(connection)
        finally:
            engine.dispose()
