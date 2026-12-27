"""Bootstrap PostgreSQL database and create clean schema tables without demo data.

Usage:
  python init_db.py                # Ensure DB & tables exist (clean real-data mode)
  python init_db.py --reset-clean  # Wipe all rows and reset IDs for a fresh real database
  python init_db.py --seed-demo    # Optionally populate demo data for testing
"""
import argparse

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.config import get_settings
from app.database import Base, SessionLocal, engine, ensure_schema_upgrades
from app.seed import seed_database


def ensure_postgres_database() -> None:
    settings = get_settings()
    url = make_url(settings.sqlalchemy_database_url)
    if not url.drivername.startswith("postgresql"):
        return

    target_db = url.database
    if target_db == "postgres":
        return
    admin_url = url.set(database="postgres")
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        with admin_engine.connect() as conn:
            exists = conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :db"),
                {"db": target_db},
            ).scalar()
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{target_db}"'))
                print(f"Created PostgreSQL database '{target_db}'.")
            else:
                print(f"PostgreSQL database '{target_db}' already exists.")
    finally:
        admin_engine.dispose()


def reset_clean_database() -> None:
    table_names = [table.name for table in reversed(Base.metadata.sorted_tables)]
    if not table_names:
        return
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            joined = ", ".join(f'"{name}"' for name in table_names)
            conn.execute(text(f"TRUNCATE TABLE {joined} RESTART IDENTITY CASCADE"))
        else:
            for name in table_names:
                conn.execute(text(f'DELETE FROM "{name}"'))
    print("Cleared all tables to a clean real-data state.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize Murumba ERP PostgreSQL schema")
    parser.add_argument("--reset-clean", action="store_true", help="Truncate all tables to start clean")
    parser.add_argument("--seed-demo", action="store_true", help="Seed sample wholesale demo data")
    args = parser.parse_args()

    ensure_postgres_database()
    Base.metadata.create_all(bind=engine)
    ensure_schema_upgrades(engine)
    print("Database schema verified.")

    if args.reset_clean:
        reset_clean_database()

    if args.seed_demo:
        with SessionLocal() as db:
            seeded = seed_database(db)
            if seeded:
                print("Seeded sample demo data.")
            else:
                print("Database already contains users; skipping demo seed.")


if __name__ == "__main__":
    main()
