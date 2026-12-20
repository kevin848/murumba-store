from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Expense,
    Product,
    PurchaseOrder,
    PurchaseOrderItem,
    Supplier,
    User,
    Warehouse,
)
from app.schemas import (
    PurchaseOrderCreate,
    PurchaseOrderItemOut,
    PurchaseOrderOut,
    PurchaseOrderReceiveRequest,
    SupplierCreate,
    SupplierOut,
    SupplierUpdate,
)
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code, record_stock_movement

router = APIRouter(prefix="/api", tags=["Suppliers & Purchase Orders"])


@router.get("/suppliers", response_model=list[SupplierOut])
def list_suppliers(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return list(db.scalars(select(Supplier).order_by(Supplier.id)))


@router.post("/suppliers", response_model=SupplierOut, status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    code = payload.code.strip().upper() or next_sequence_code(db, Supplier, "code", "SUP")
    if db.scalar(select(Supplier).where(Supplier.code == code)):
        raise HTTPException(status_code=400, detail="Supplier code already exists")
    sup = Supplier(
        code=code,
        company_name=payload.company_name.strip(),
        contact_person=payload.contact_person.strip(),
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        address=payload.address.strip(),
        tax_id=payload.tax_id.strip(),
        payment_terms=payload.payment_terms.strip(),
        lead_time_days=payload.lead_time_days,
        rating=payload.rating,
        status=payload.status,
        notes=payload.notes.strip(),
    )
    db.add(sup)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="supplier",
        entity_id=sup.id,
        summary=f"Created supplier {sup.code} - {sup.company_name}",
    )
    db.commit()
    db.refresh(sup)
    return sup


@router.patch("/suppliers/{supplier_id}", response_model=SupplierOut)
def update_supplier(
    supplier_id: int,
    payload: SupplierUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    sup = db.get(Supplier, supplier_id)
    if sup is None:
        raise HTTPException(status_code=404, detail="Supplier not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(sup, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="supplier",
        entity_id=sup.id,
        summary=f"Updated supplier {sup.code} - {sup.company_name}",
    )
    db.commit()
    db.refresh(sup)
    return sup


@router.delete("/suppliers/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_supplier(
    supplier_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    sup = db.get(Supplier, supplier_id)
    if sup is None:
        raise HTTPException(status_code=404, detail="Supplier not found")
    has_po = db.scalar(select(PurchaseOrder.id).where(PurchaseOrder.supplier_id == supplier_id).limit(1))
    if has_po is not None:
        raise HTTPException(status_code=400, detail="Cannot delete supplier with purchase orders; mark inactive instead")
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="supplier",
        entity_id=sup.id,
        summary=f"Deleted supplier {sup.code} - {sup.company_name}",
    )
    db.delete(sup)
    db.commit()


# --- Purchase Orders ---
def _serialize_po(po: PurchaseOrder) -> PurchaseOrderOut:
    return PurchaseOrderOut(
        id=po.id,
        po_number=po.po_number,
        supplier_id=po.supplier_id,
        supplier_name=po.supplier.company_name if po.supplier else "",
        warehouse_id=po.warehouse_id,
        warehouse_name=po.warehouse.name if po.warehouse else "",
        status=po.status,
        order_date=po.order_date,
        expected_date=po.expected_date,
        received_date=po.received_date,
        subtotal=po.subtotal,
        tax_amount=po.tax_amount,
        shipping_cost=po.shipping_cost,
        total_amount=po.total_amount,
        notes=po.notes,
        created_at=po.created_at,
        items=[
            PurchaseOrderItemOut(
                id=item.id,
                product_id=item.product_id,
                product_sku=item.product.sku if item.product else "",
                product_name=item.product.name if item.product else "",
                quantity_ordered=item.quantity_ordered,
                quantity_received=item.quantity_received,
                unit_cost=item.unit_cost,
                line_total=item.line_total,
            )
            for item in po.items
        ],
    )


@router.get("/purchase-orders", response_model=list[PurchaseOrderOut])
def list_purchase_orders(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    rows = list(
        db.scalars(
            select(PurchaseOrder)
            .options(
                joinedload(PurchaseOrder.supplier),
                joinedload(PurchaseOrder.warehouse),
                joinedload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product),
            )
            .order_by(PurchaseOrder.created_at.desc(), PurchaseOrder.id.desc())
        ).unique()
    )
    return [_serialize_po(r) for r in rows]


@router.post("/purchase-orders", response_model=PurchaseOrderOut, status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    payload: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    sup = db.get(Supplier, payload.supplier_id)
    wh = db.get(Warehouse, payload.warehouse_id)
    if sup is None or wh is None:
        raise HTTPException(status_code=404, detail="Supplier or warehouse not found")

    po_number = next_sequence_code(db, PurchaseOrder, "po_number", "PO")
    subtotal = Decimal("0.00")
    po_items: list[PurchaseOrderItem] = []

    for line in payload.items:
        prod = db.get(Product, line.product_id)
        if prod is None:
            raise HTTPException(status_code=404, detail=f"Product #{line.product_id} not found")
        line_total = (Decimal(line.quantity_ordered) * line.unit_cost).quantize(Decimal("0.01"))
        subtotal += line_total
        po_items.append(
            PurchaseOrderItem(
                product_id=prod.id,
                quantity_ordered=line.quantity_ordered,
                quantity_received=0,
                unit_cost=line.unit_cost,
                line_total=line_total,
            )
        )

    tax_amount = (subtotal * (payload.tax_rate / Decimal("100"))).quantize(Decimal("0.01"))
    total_amount = (subtotal + tax_amount + payload.shipping_cost).quantize(Decimal("0.01"))

    po = PurchaseOrder(
        po_number=po_number,
        supplier_id=sup.id,
        warehouse_id=wh.id,
        status=payload.status,
        order_date=payload.order_date,
        expected_date=payload.expected_date,
        subtotal=subtotal,
        tax_amount=tax_amount,
        shipping_cost=payload.shipping_cost,
        total_amount=total_amount,
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
        items=po_items,
    )
    db.add(po)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="purchase_order",
        entity_id=po.id,
        summary=f"Created purchase order {po.po_number} for {sup.company_name} (${total_amount})",
    )
    db.commit()

    po = db.scalar(
        select(PurchaseOrder)
        .options(
            joinedload(PurchaseOrder.supplier),
            joinedload(PurchaseOrder.warehouse),
            joinedload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product),
        )
        .where(PurchaseOrder.id == po.id)
    )
    return _serialize_po(po)


@router.post("/purchase-orders/{po_id}/receive", response_model=PurchaseOrderOut)
def receive_purchase_order(
    po_id: int,
    payload: PurchaseOrderReceiveRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.scalar(
        select(PurchaseOrder)
        .options(
            joinedload(PurchaseOrder.supplier),
            joinedload(PurchaseOrder.warehouse),
            joinedload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product),
        )
        .where(PurchaseOrder.id == po_id)
    )
    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    if po.status in ("received", "cancelled"):
        raise HTTPException(status_code=400, detail=f"Purchase order is already {po.status}")

    req_map: dict[int, int] = {}
    if payload and payload.items:
        req_map = {it.item_id: it.quantity_to_receive for it in payload.items}

    received_any = False
    for item in po.items:
        remaining = item.quantity_ordered - item.quantity_received
        if remaining <= 0:
            continue
        qty_to_receive = req_map.get(item.id, remaining) if req_map else remaining
        if qty_to_receive <= 0:
            continue
        if qty_to_receive > remaining:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot receive {qty_to_receive} units for item #{item.id}; only {remaining} remaining",
            )
        item.quantity_received += qty_to_receive
        received_any = True

        # Update product latest cost price if positive
        if item.product and item.unit_cost > 0:
            item.product.cost_price = item.unit_cost

        record_stock_movement(
            db,
            movement_type="receive",
            product_id=item.product_id,
            warehouse_id=po.warehouse_id,
            quantity_change=qty_to_receive,
            unit_cost=item.unit_cost,
            reference_type="purchase_order",
            reference_id=po.id,
            notes=f"Received {qty_to_receive} units against {po.po_number}",
            user=current_user,
        )

    if not received_any:
        raise HTTPException(status_code=400, detail="No remaining quantities to receive on this purchase order")

    all_received = all(it.quantity_received >= it.quantity_ordered for it in po.items)
    po.status = "received" if all_received else "partial"
    if all_received:
        po.received_date = date.today()

    if payload and payload.record_expense and all_received:
        exp_num = next_sequence_code(db, Expense, "expense_number", "EXP")
        db.add(
            Expense(
                expense_number=exp_num,
                category="procurement",
                vendor_or_payee=po.supplier.company_name if po.supplier else "Supplier",
                warehouse_id=po.warehouse_id,
                amount=po.total_amount,
                expense_date=date.today(),
                payment_method="bank_transfer",
                status="paid",
                reference_no=po.po_number,
                description=f"Auto-logged procurement cost for {po.po_number}",
                created_by_user_id=current_user.id,
            )
        )

    log_audit(
        db,
        user=current_user,
        action="PO_RECEIVE",
        entity_type="purchase_order",
        entity_id=po.id,
        summary=f"Received stock for {po.po_number} (status={po.status})",
    )
    db.commit()
    db.refresh(po)
    return _serialize_po(po)


@router.post("/purchase-orders/{po_id}/cancel", response_model=PurchaseOrderOut)
def cancel_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    po = db.scalar(
        select(PurchaseOrder)
        .options(
            joinedload(PurchaseOrder.supplier),
            joinedload(PurchaseOrder.warehouse),
            joinedload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product),
        )
        .where(PurchaseOrder.id == po_id)
    )
    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    if po.status in ("received", "partial"):
        raise HTTPException(status_code=400, detail="Cannot cancel a PO that has already received stock")
    po.status = "cancelled"
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="purchase_order",
        entity_id=po.id,
        summary=f"Cancelled purchase order {po.po_number}",
    )
    db.commit()
    db.refresh(po)
    return _serialize_po(po)
