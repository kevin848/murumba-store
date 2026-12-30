import json
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AuditLog, CompanyProfile, StockMovement, User, WarehouseStock


def get_company_currency(db: Session) -> str:
    """Return the configured company currency code, defaulting to USD."""
    currency = db.scalar(select(CompanyProfile.currency).limit(1))
    return currency or "USD"


def log_audit(
    db: Session,
    *,
    user: User | None,
    action: str,
    entity_type: str,
    entity_id: int | str = "",
    summary: str,
    details: dict | None = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user.id if user else None,
        username=user.username if user else "system",
        user_role=user.role if user else "system",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id != "" else "",
        summary=summary,
        details_json=json.dumps(details or {}, default=str),
    )
    db.add(entry)
    return entry


def get_or_create_stock_row(
    db: Session,
    *,
    warehouse_id: int,
    product_id: int,
    bin_id: int | None = None,
) -> WarehouseStock:
    stock = db.scalar(
        select(WarehouseStock).where(
            WarehouseStock.warehouse_id == warehouse_id,
            WarehouseStock.product_id == product_id,
        )
    )
    if stock is None:
        stock = WarehouseStock(
            warehouse_id=warehouse_id,
            product_id=product_id,
            bin_id=bin_id,
            quantity_on_hand=0,
            quantity_reserved=0,
        )
        db.add(stock)
        db.flush()
    elif bin_id is not None and stock.bin_id is None:
        stock.bin_id = bin_id
    return stock


def record_stock_movement(
    db: Session,
    *,
    movement_type: str,
    product_id: int,
    warehouse_id: int,
    quantity_change: int,
    damaged_quantity: int = 0,
    unit_cost: Decimal = Decimal("0.00"),
    reference_type: str = "manual",
    reference_id: int | None = None,
    reason: str = "",
    notes: str = "",
    user: User | None = None,
    bin_id: int | None = None,
    mark_counted: bool = False,
    created_at: datetime | None = None,
) -> WarehouseStock:
    stock = get_or_create_stock_row(
        db, warehouse_id=warehouse_id, product_id=product_id, bin_id=bin_id
    )
    new_qty = stock.quantity_on_hand + quantity_change
    if new_qty < 0:
        raise ValueError(
            f"Insufficient stock for product #{product_id} in warehouse #{warehouse_id}: "
            f"on_hand={stock.quantity_on_hand}, change={quantity_change}"
        )
    stock.quantity_on_hand = new_qty
    stock.updated_at = created_at or datetime.now(timezone.utc)
    if mark_counted:
        stock.last_counted_at = created_at or datetime.now(timezone.utc)

    movement = StockMovement(
        movement_type=movement_type,
        product_id=product_id,
        warehouse_id=warehouse_id,
        reference_type=reference_type,
        reference_id=reference_id,
        quantity_change=quantity_change,
        damaged_quantity=damaged_quantity,
        balance_after=new_qty,
        unit_cost=unit_cost,
        reason=reason,
        notes=notes,
        created_by_user_id=user.id if user else None,
        created_at=created_at or datetime.now(timezone.utc),
    )
    db.add(movement)
    return stock


def next_sequence_code(db: Session, model: type, column_name: str, prefix: str) -> str:
    col = getattr(model, column_name)
    count = db.scalar(select(func.count()).select_from(model)) or 0
    candidate_num = count + 1
    while True:
        code = f"{prefix}-{candidate_num:04d}"
        exists = db.scalar(select(model.id).where(col == code))
        if exists is None:
            return code
        candidate_num += 1
