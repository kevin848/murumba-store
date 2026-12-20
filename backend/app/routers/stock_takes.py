from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Product, StockTake, StockTakeLine, User, Warehouse, WarehouseStock
from app.schemas import StockTakeCountUpdate, StockTakeCreate, StockTakeLineOut, StockTakeOut
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code, record_stock_movement

router = APIRouter(prefix="/api", tags=["Stock Takes & Cycle Counts"])


def _load_take(db: Session, take_id: int) -> StockTake | None:
    return db.scalar(
        select(StockTake)
        .options(
            joinedload(StockTake.warehouse),
            joinedload(StockTake.lines).joinedload(StockTakeLine.product),
        )
        .where(StockTake.id == take_id)
    )


def _serialize_take(take: StockTake, include_lines: bool = True) -> StockTakeOut:
    lines: list[StockTakeLineOut] = []
    counted = 0
    variance_units = 0
    variance_value = Decimal("0.00")
    for ln in sorted(take.lines, key=lambda x: x.product.name if x.product else ""):
        variance = None
        value = None
        if ln.counted_quantity is not None:
            counted += 1
            variance = ln.counted_quantity - ln.expected_quantity
            value = (Decimal(variance) * ln.unit_cost).quantize(Decimal("0.01"))
            variance_units += variance
            variance_value += value
        lines.append(
            StockTakeLineOut(
                id=ln.id,
                product_id=ln.product_id,
                product_sku=ln.product.sku if ln.product else "",
                product_barcode=ln.product.barcode if ln.product else "",
                product_name=ln.product.name if ln.product else "",
                expected_quantity=ln.expected_quantity,
                counted_quantity=ln.counted_quantity,
                variance=variance,
                variance_value=value,
                unit_cost=ln.unit_cost,
            )
        )
    return StockTakeOut(
        id=take.id,
        take_number=take.take_number,
        warehouse_id=take.warehouse_id,
        warehouse_name=take.warehouse.name if take.warehouse else "",
        status=take.status,
        notes=take.notes,
        created_at=take.created_at,
        completed_at=take.completed_at,
        total_lines=len(take.lines),
        counted_lines=counted,
        variance_units=variance_units,
        variance_value=variance_value,
        lines=lines if include_lines else [],
    )


def _get_open_take(db: Session, take_id: int) -> StockTake:
    take = _load_take(db, take_id)
    if take is None:
        raise HTTPException(status_code=404, detail="Stock take not found")
    if take.status != "in_progress":
        raise HTTPException(status_code=400, detail=f"Stock take is already {take.status}")
    return take


@router.get("/stock-takes", response_model=list[StockTakeOut])
def list_stock_takes(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    ids = list(db.scalars(select(StockTake.id).order_by(StockTake.created_at.desc(), StockTake.id.desc())))
    return [_serialize_take(_load_take(db, i), include_lines=False) for i in ids]


@router.get("/stock-takes/{take_id}", response_model=StockTakeOut)
def get_stock_take(take_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    take = _load_take(db, take_id)
    if take is None:
        raise HTTPException(status_code=404, detail="Stock take not found")
    return _serialize_take(take)


@router.post("/stock-takes", response_model=StockTakeOut, status_code=status.HTTP_201_CREATED)
def create_stock_take(
    payload: StockTakeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    wh = db.get(Warehouse, payload.warehouse_id)
    if wh is None or not wh.is_active:
        raise HTTPException(status_code=404, detail="Active warehouse not found")
    open_take = db.scalar(
        select(StockTake.id).where(StockTake.warehouse_id == wh.id, StockTake.status == "in_progress")
    )
    if open_take is not None:
        raise HTTPException(status_code=400, detail=f"Warehouse {wh.code} already has a stock take in progress")

    on_hand: dict[int, int] = {}
    for row in db.scalars(select(WarehouseStock).where(WarehouseStock.warehouse_id == wh.id)):
        on_hand[row.product_id] = on_hand.get(row.product_id, 0) + row.quantity_on_hand

    stmt = select(Product).where(Product.is_active.is_(True))
    if payload.category_id:
        stmt = stmt.where(Product.category_id == payload.category_id)
    products = [
        p for p in db.scalars(stmt.order_by(Product.name))
        if payload.include_zero_stock or on_hand.get(p.id, 0) != 0
    ]
    if not products:
        raise HTTPException(status_code=400, detail="No products match this stock take scope")

    take = StockTake(
        take_number=next_sequence_code(db, StockTake, "take_number", "ST"),
        warehouse_id=wh.id,
        status="in_progress",
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
        lines=[
            StockTakeLine(product_id=p.id, expected_quantity=on_hand.get(p.id, 0), unit_cost=p.cost_price)
            for p in products
        ],
    )
    db.add(take)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="stock_take",
        entity_id=take.id,
        summary=f"Started stock take {take.take_number} at {wh.code} ({len(products)} products)",
    )
    db.commit()
    return _serialize_take(_load_take(db, take.id))


@router.patch("/stock-takes/{take_id}/counts", response_model=StockTakeOut)
def record_counts(
    take_id: int,
    payload: StockTakeCountUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    take = _get_open_take(db, take_id)
    lines = {ln.id: ln for ln in take.lines}
    for upd in payload.lines:
        ln = lines.get(upd.line_id)
        if ln is None:
            raise HTTPException(status_code=400, detail=f"Line #{upd.line_id} is not part of {take.take_number}")
        ln.counted_quantity = upd.counted_quantity
    db.commit()
    return _serialize_take(_load_take(db, take.id))


@router.post("/stock-takes/{take_id}/complete", response_model=StockTakeOut)
def complete_stock_take(
    take_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    take = _get_open_take(db, take_id)
    if not any(ln.counted_quantity is not None for ln in take.lines):
        raise HTTPException(status_code=400, detail="Record at least one count before completing")
    now = datetime.now(timezone.utc)
    adjusted = 0
    for ln in take.lines:
        if ln.counted_quantity is None:
            continue
        delta = ln.counted_quantity - ln.expected_quantity
        try:
            record_stock_movement(
                db,
                movement_type="adjustment",
                product_id=ln.product_id,
                warehouse_id=take.warehouse_id,
                quantity_change=delta,
                unit_cost=ln.unit_cost,
                reference_type="stock_take",
                reference_id=take.id,
                notes=f"Stock take {take.take_number}: expected {ln.expected_quantity}, counted {ln.counted_quantity}",
                user=current_user,
                mark_counted=True,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if delta:
            adjusted += 1
    take.status = "completed"
    take.completed_at = now
    take.completed_by_user_id = current_user.id
    log_audit(
        db,
        user=current_user,
        action="STOCK_TAKE_COMPLETE",
        entity_type="stock_take",
        entity_id=take.id,
        summary=f"Completed stock take {take.take_number}: {adjusted} product(s) adjusted",
    )
    db.commit()
    return _serialize_take(_load_take(db, take.id))


@router.post("/stock-takes/{take_id}/cancel", response_model=StockTakeOut)
def cancel_stock_take(
    take_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    take = _get_open_take(db, take_id)
    take.status = "cancelled"
    take.completed_at = datetime.now(timezone.utc)
    take.completed_by_user_id = current_user.id
    log_audit(
        db,
        user=current_user,
        action="CANCEL",
        entity_type="stock_take",
        entity_id=take.id,
        summary=f"Cancelled stock take {take.take_number}",
    )
    db.commit()
    return _serialize_take(_load_take(db, take.id))
