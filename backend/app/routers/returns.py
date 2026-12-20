from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import SalesOrder, SalesOrderItem, SalesReturn, SalesReturnItem, User
from app.schemas import SalesReturnCreate, SalesReturnItemOut, SalesReturnOut
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code, record_stock_movement

router = APIRouter(prefix="/api", tags=["Customer Returns & Credit Notes"])

CENT = Decimal("0.01")
RETURNABLE_STATUSES = {"shipped", "delivered"}


def _load_return(db: Session, return_id: int) -> SalesReturn | None:
    return db.scalar(
        select(SalesReturn)
        .options(
            joinedload(SalesReturn.sales_order),
            joinedload(SalesReturn.customer),
            joinedload(SalesReturn.warehouse),
            joinedload(SalesReturn.items).joinedload(SalesReturnItem.product),
        )
        .where(SalesReturn.id == return_id)
    )


def _serialize_return(r: SalesReturn) -> SalesReturnOut:
    return SalesReturnOut(
        id=r.id,
        return_number=r.return_number,
        credit_note_number=r.credit_note_number,
        sales_order_id=r.sales_order_id,
        order_number=r.sales_order.order_number if r.sales_order else "",
        invoice_number=r.sales_order.invoice_number if r.sales_order else "",
        customer_id=r.customer_id,
        customer_name=r.customer.company_name if r.customer else "",
        warehouse_id=r.warehouse_id,
        warehouse_name=r.warehouse.name if r.warehouse else "",
        reason=r.reason,
        refund_method=r.refund_method,
        subtotal=r.subtotal,
        tax_amount=r.tax_amount,
        total_amount=r.total_amount,
        notes=r.notes,
        created_at=r.created_at,
        items=[
            SalesReturnItemOut(
                id=i.id,
                sales_order_item_id=i.sales_order_item_id,
                product_id=i.product_id,
                product_sku=i.product.sku if i.product else "",
                product_name=i.product.name if i.product else "",
                quantity=i.quantity,
                condition=i.condition,
                unit_price=i.unit_price,
                line_total=i.line_total,
            )
            for i in r.items
        ],
    )


def returned_quantities(db: Session, sales_order_id: int) -> dict[int, int]:
    rows = db.execute(
        select(SalesReturnItem.sales_order_item_id, func.coalesce(func.sum(SalesReturnItem.quantity), 0))
        .join(SalesReturn, SalesReturn.id == SalesReturnItem.sales_return_id)
        .where(SalesReturn.sales_order_id == sales_order_id)
        .group_by(SalesReturnItem.sales_order_item_id)
    ).all()
    return {item_id: int(qty) for item_id, qty in rows}


@router.get("/sales-returns", response_model=list[SalesReturnOut])
def list_sales_returns(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    ids = list(db.scalars(select(SalesReturn.id).order_by(SalesReturn.created_at.desc(), SalesReturn.id.desc())))
    return [_serialize_return(_load_return(db, i)) for i in ids]


@router.get("/sales-orders/{order_id}/returnable")
def get_returnable_lines(order_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    so = db.scalar(
        select(SalesOrder)
        .options(joinedload(SalesOrder.items).joinedload(SalesOrderItem.product))
        .where(SalesOrder.id == order_id)
    )
    if so is None:
        raise HTTPException(status_code=404, detail="Sales order not found")
    already = returned_quantities(db, so.id)
    return [
        {
            "sales_order_item_id": it.id,
            "product_id": it.product_id,
            "product_sku": it.product.sku if it.product else "",
            "product_name": it.product.name if it.product else "",
            "quantity_sold": it.quantity,
            "quantity_returned": already.get(it.id, 0),
            "quantity_returnable": it.quantity - already.get(it.id, 0),
            "unit_price": float((it.line_total / Decimal(it.quantity)).quantize(CENT)),
        }
        for it in so.items
    ]


@router.post("/sales-returns", response_model=SalesReturnOut, status_code=status.HTTP_201_CREATED)
def create_sales_return(
    payload: SalesReturnCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    so = db.scalar(
        select(SalesOrder).options(joinedload(SalesOrder.items)).where(SalesOrder.id == payload.sales_order_id)
    )
    if so is None:
        raise HTTPException(status_code=404, detail="Sales order not found")
    if so.status not in RETURNABLE_STATUSES:
        raise HTTPException(status_code=400, detail="Only shipped or delivered orders can be returned")

    so_items = {it.id: it for it in so.items}
    already = returned_quantities(db, so.id)
    requested: dict[int, int] = {}
    for line in payload.items:
        requested[line.sales_order_item_id] = requested.get(line.sales_order_item_id, 0) + line.quantity

    for item_id, qty in requested.items():
        soi = so_items.get(item_id)
        if soi is None:
            raise HTTPException(status_code=400, detail=f"Line #{item_id} does not belong to order {so.order_number}")
        remaining = soi.quantity - already.get(item_id, 0)
        if qty > remaining:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot return {qty} of line #{item_id}; only {remaining} remain returnable",
            )

    return_number = next_sequence_code(db, SalesReturn, "return_number", "RMA")
    credit_note_number = next_sequence_code(db, SalesReturn, "credit_note_number", "CN")
    tax_ratio = (so.tax_amount / so.subtotal) if so.subtotal > 0 else Decimal("0")

    subtotal = Decimal("0.00")
    restocked_cost = Decimal("0.00")
    ret_items: list[SalesReturnItem] = []
    for line in payload.items:
        soi = so_items[line.sales_order_item_id]
        unit_net = soi.line_total / Decimal(soi.quantity)
        line_total = (unit_net * Decimal(line.quantity)).quantize(CENT)
        subtotal += line_total
        if line.condition == "resellable":
            restocked_cost += Decimal(line.quantity) * soi.unit_cost_snapshot
        ret_items.append(
            SalesReturnItem(
                sales_order_item_id=soi.id,
                product_id=soi.product_id,
                quantity=line.quantity,
                condition=line.condition,
                unit_price=unit_net.quantize(CENT),
                unit_cost_snapshot=soi.unit_cost_snapshot,
                line_total=line_total,
            )
        )
    tax_amount = (subtotal * tax_ratio).quantize(CENT)
    total_amount = (subtotal + tax_amount).quantize(CENT)

    ret = SalesReturn(
        return_number=return_number,
        credit_note_number=credit_note_number,
        sales_order_id=so.id,
        customer_id=so.customer_id,
        warehouse_id=so.warehouse_id,
        reason=payload.reason,
        refund_method=payload.refund_method,
        subtotal=subtotal,
        tax_amount=tax_amount,
        total_amount=total_amount,
        restocked_cost=restocked_cost.quantize(CENT),
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
        items=ret_items,
    )
    db.add(ret)
    db.flush()

    for item in ret.items:
        if item.condition != "resellable":
            continue
        record_stock_movement(
            db,
            movement_type="return",
            product_id=item.product_id,
            warehouse_id=ret.warehouse_id,
            quantity_change=item.quantity,
            unit_cost=item.unit_cost_snapshot,
            reference_type="sales_return",
            reference_id=ret.id,
            notes=f"Customer return {return_number} ({payload.reason.replace('_', ' ')})",
            user=current_user,
        )

    log_audit(
        db,
        user=current_user,
        action="SALES_RETURN",
        entity_type="sales_return",
        entity_id=ret.id,
        summary=f"Return {return_number} on {so.order_number}: credit {credit_note_number} for {total_amount}",
    )
    db.commit()
    return _serialize_return(_load_return(db, ret.id))
