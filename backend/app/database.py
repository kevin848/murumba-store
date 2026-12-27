from collections.abc import Generator
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()

connect_args = {"check_same_thread": False} if settings.sqlalchemy_database_url.startswith("sqlite") else {}

engine = create_engine(
    settings.sqlalchemy_database_url,
    pool_pre_ping=True,
    connect_args=connect_args,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


_COLUMN_UPGRADES: list[tuple[str, str, str]] = [
    ("products", "image_url", "TEXT NOT NULL DEFAULT ''"),
    ("stock_movements", "damaged_quantity", "INTEGER NOT NULL DEFAULT 0"),
    ("stock_movements", "reason", "VARCHAR(40) NOT NULL DEFAULT ''"),
    ("purchase_orders", "delivery_condition", "VARCHAR(20) NOT NULL DEFAULT 'pending'"),
    ("purchase_orders", "receive_notes", "TEXT NOT NULL DEFAULT ''"),
    ("purchase_order_items", "quantity_damaged", "INTEGER NOT NULL DEFAULT 0"),
]


def ensure_schema_upgrades(target_engine: Engine = engine) -> None:
    """Apply idempotent additive column upgrades for existing databases."""
    inspector = inspect(target_engine)
    tables = set(inspector.get_table_names())
    with target_engine.begin() as conn:
        for table_name, col_name, col_sql in _COLUMN_UPGRADES:
            if table_name not in tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table_name)}
            if col_name not in existing_cols:
                conn.execute(text(f'ALTER TABLE "{table_name}" ADD COLUMN "{col_name}" {col_sql}'))
        if target_engine.dialect.name == "postgresql" and "stock_movements" in tables:
            conn.execute(text("ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_movement_type_check"))
            conn.execute(
                text(
                    "ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_movement_type_check "
                    "CHECK (movement_type IN ('receive', 'damaged_receipt', 'dispatch', 'internal_use', "
                    "'transfer_out', 'transfer_in', 'adjustment', 'return', 'return_discard'))"
                )
            )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
