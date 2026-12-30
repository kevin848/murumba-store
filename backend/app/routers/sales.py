from datetime import timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Customer,
    Product,
    SalesOrder,
    SalesOrderItem,
    StockMovement,
    StockReturn,
    User,
    Warehouse,
    WarehouseStock,
)
from app.schemas import (
    CustomerCreate,
    CustomerOut,
    CustomerUpdate,
    SalesOrderCreate,
    SalesOrderItemOut,
    SalesOrderOut,
    SalesOrderPaymentUpdate,
    SalesOrderStatusUpdate,
)
from app.security import get_current_user, require_roles
from app.services import (
    get_company_currency,
    get_or_create_stock_row,
    log_audit,
    next_sequence_code,
    record_stock_movement,
)

router = APIRouter(prefix="/api", tags=["Customers, Sales Orders & Invoicing"])


@router.get("/customers", response_model=list[CustomerOut])
def list_customers(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return list(db.scalars(select(Customer).order_by(Customer.id)))


@router.post("/customers", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    code = payload.code.strip().upper() or next_sequence_code(db, Customer, "code", "CUST")
    if db.scalar(select(Customer).where(Customer.code == code)):
        raise HTTPException(status_code=400, detail="Customer code already exists")
    cust = Customer(
        code=code,
        company_name=payload.company_name.strip(),
        contact_person=payload.contact_person.strip(),
        email=payload.email.strip(),
        phone=payload.phone.strip(),
        billing_address=payload.billing_address.strip(),
        shipping_address=payload.shipping_address.strip() or payload.billing_address.strip(),
        tax_id=payload.tax_id.strip(),
        credit_limit=payload.credit_limit,
        payment_terms=payload.payment_terms.strip(),
        customer_tier=payload.customer_tier,
        status=payload.status,
        notes=payload.notes.strip(),
    )
    db.add(cust)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="customer",
        entity_id=cust.id,
        summary=f"Created customer {cust.code} - {cust.company_name}",
    )
    db.commit()
    db.refresh(cust)
    return cust


@router.patch("/customers/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: int,
    payload: CustomerUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    cust = db.get(Customer, customer_id)
    if cust is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(cust, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="customer",
        entity_id=cust.id,
        summary=f"Updated customer {cust.code} - {cust.company_name}",
    )
    db.commit()
    db.refresh(cust)
    return cust


@router.delete("/customers/{customer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_customer(
    customer_id: int,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    cust = db.get(Customer, customer_id)
    if cust is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    has_so = db.scalar(select(SalesOrder.id).where(SalesOrder.customer_id == customer_id).limit(1))
    if has_so is not None and not force:
        raise HTTPException(status_code=400, detail="Cannot delete customer with sales orders; mark inactive instead")
    if has_so is not None and force:
        so_ids = select(SalesOrder.id).where(SalesOrder.customer_id == customer_id)
        db.execute(delete(SalesOrderItem).where(SalesOrderItem.sales_order_id.in_(so_ids)))
        db.execute(delete(SalesOrder).where(SalesOrder.customer_id == customer_id))
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="customer",
        entity_id=cust.id,
        summary=f"Deleted customer {cust.code} - {cust.company_name}" + (" (forced permanent delete)" if has_so is not None else ""),
    )
    db.delete(cust)
    db.commit()


# --- Sales Orders & Invoices ---
def _serialize_so(so: SalesOrder) -> SalesOrderOut:
    return SalesOrderOut(
        id=so.id,
        order_number=so.order_number,
        invoice_number=so.invoice_number,
        customer_id=so.customer_id,
        customer_name=so.customer.company_name if so.customer else "",
        warehouse_id=so.warehouse_id,
        warehouse_name=so.warehouse.name if so.warehouse else "",
        status=so.status,
        payment_status=so.payment_status,
        order_date=so.order_date,
        due_date=so.due_date,
        subtotal=so.subtotal,
        discount_amount=so.discount_amount,
        tax_amount=so.tax_amount,
        shipping_fee=so.shipping_fee,
        total_amount=so.total_amount,
        amount_paid=so.amount_paid,
        notes=so.notes,
        created_at=so.created_at,
        items=[
            SalesOrderItemOut(
                id=i.id,
                product_id=i.product_id,
                product_sku=i.product.sku if i.product else "",
                product_name=i.product.name if i.product else "",
                quantity=i.quantity,
                unit_price=i.unit_price,
                unit_cost_snapshot=i.unit_cost_snapshot,
                discount_pct=i.discount_pct,
                line_total=i.line_total,
            )
            for i in so.items
        ],
    )


def _reserve_stock_for_order(db: Session, so: SalesOrder) -> None:
    for item in so.items:
        stock = db.scalar(
            select(WarehouseStock).where(
                WarehouseStock.warehouse_id == so.warehouse_id,
                WarehouseStock.product_id == item.product_id,
            )
        )
        avail = (stock.quantity_on_hand - stock.quantity_reserved) if stock else 0
        if avail < item.quantity:
            prod = db.get(Product, item.product_id)
            sku = prod.sku if prod else f"#{item.product_id}"
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient available stock for {sku} in selected warehouse (available={avail}, needed={item.quantity})",
            )
    for item in so.items:
        stock = get_or_create_stock_row(db, warehouse_id=so.warehouse_id, product_id=item.product_id)
        stock.quantity_reserved += item.quantity


def _release_reserved_stock(db: Session, so: SalesOrder) -> None:
    for item in so.items:
        stock = get_or_create_stock_row(db, warehouse_id=so.warehouse_id, product_id=item.product_id)
        stock.quantity_reserved = max(0, stock.quantity_reserved - item.quantity)


def _dispatch_stock_for_order(db: Session, so: SalesOrder, user: User, from_reserved: bool) -> None:
    for item in so.items:
        stock = get_or_create_stock_row(db, warehouse_id=so.warehouse_id, product_id=item.product_id)
        if from_reserved:
            stock.quantity_reserved = max(0, stock.quantity_reserved - item.quantity)
        if stock.quantity_on_hand < item.quantity:
            prod = db.get(Product, item.product_id)
            sku = prod.sku if prod else f"#{item.product_id}"
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient on-hand stock to ship {sku} (on_hand={stock.quantity_on_hand}, needed={item.quantity})",
            )
        record_stock_movement(
            db,
            movement_type="dispatch",
            product_id=item.product_id,
            warehouse_id=so.warehouse_id,
            quantity_change=-item.quantity,
            unit_cost=item.unit_cost_snapshot,
            reference_type="sales_order",
            reference_id=so.id,
            notes=f"Dispatched for {so.order_number} / {so.invoice_number}",
            user=user,
        )


@router.get("/sales-orders", response_model=list[SalesOrderOut])
def list_sales_orders(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    rows = list(
        db.scalars(
            select(SalesOrder)
            .options(
                joinedload(SalesOrder.customer),
                joinedload(SalesOrder.warehouse),
                joinedload(SalesOrder.items).joinedload(SalesOrderItem.product),
            )
            .order_by(SalesOrder.created_at.desc(), SalesOrder.id.desc())
        ).unique()
    )
    return [_serialize_so(r) for r in rows]


@router.post("/sales-orders", response_model=SalesOrderOut, status_code=status.HTTP_201_CREATED)
def create_sales_order(
    payload: SalesOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cust = db.get(Customer, payload.customer_id)
    wh = db.get(Warehouse, payload.warehouse_id)
    if cust is None or wh is None:
        raise HTTPException(status_code=404, detail="Customer or warehouse not found")

    so_num = next_sequence_code(db, SalesOrder, "order_number", "SO")
    inv_num = next_sequence_code(db, SalesOrder, "invoice_number", "INV")

    subtotal = Decimal("0.00")
    total_discount = Decimal("0.00")
    so_items: list[SalesOrderItem] = []

    for line in payload.items:
        prod = db.get(Product, line.product_id)
        if prod is None:
            raise HTTPException(status_code=404, detail=f"Product #{line.product_id} not found")
        gross = Decimal(line.quantity) * line.unit_price
        disc = (gross * (line.discount_pct / Decimal("100"))).quantize(Decimal("0.01"))
        net_line = (gross - disc).quantize(Decimal("0.01"))
        subtotal += net_line
        total_discount += disc
        so_items.append(
            SalesOrderItem(
                product_id=prod.id,
                quantity=line.quantity,
                unit_price=line.unit_price,
                unit_cost_snapshot=prod.cost_price,
                discount_pct=line.discount_pct,
                line_total=net_line,
            )
        )

    tax_amount = (subtotal * (payload.tax_rate / Decimal("100"))).quantize(Decimal("0.01"))
    total_amount = (subtotal + tax_amount + payload.shipping_fee).quantize(Decimal("0.01"))
    due_date = payload.due_date or (payload.order_date + timedelta(days=30))

    so = SalesOrder(
        order_number=so_num,
        invoice_number=inv_num,
        customer_id=cust.id,
        warehouse_id=wh.id,
        status=payload.status,
        payment_status="unpaid",
        order_date=payload.order_date,
        due_date=due_date,
        subtotal=subtotal,
        discount_amount=total_discount,
        tax_amount=tax_amount,
        shipping_fee=payload.shipping_fee,
        total_amount=total_amount,
        amount_paid=Decimal("0.00"),
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
        items=so_items,
    )
    db.add(so)
    db.flush()

    if so.status == "confirmed":
        _reserve_stock_for_order(db, so)

    cur = get_company_currency(db)
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="sales_order",
        entity_id=so.id,
        summary=f"Created {so.order_number} ({so.invoice_number}) for {cust.company_name} ({cur} {total_amount})",
    )
    db.commit()

    so = db.scalar(
        select(SalesOrder)
        .options(
            joinedload(SalesOrder.customer),
            joinedload(SalesOrder.warehouse),
            joinedload(SalesOrder.items).joinedload(SalesOrderItem.product),
        )
        .where(SalesOrder.id == so.id)
    )
    return _serialize_so(so)


@router.post("/sales-orders/{so_id}/status", response_model=SalesOrderOut)
def update_sales_order_status(
    so_id: int,
    payload: SalesOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    so = db.scalar(
        select(SalesOrder)
        .options(
            joinedload(SalesOrder.customer),
            joinedload(SalesOrder.warehouse),
            joinedload(SalesOrder.items).joinedload(SalesOrderItem.product),
        )
        .where(SalesOrder.id == so_id)
    )
    if so is None:
        raise HTTPException(status_code=404, detail="Sales order not found")

    old_status = so.status
    new_status = payload.status
    if old_status == new_status:
        return _serialize_so(so)
    if old_status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot change status of a cancelled order")

    reserved_states = {"confirmed", "packed"}
    dispatched_states = {"shipped", "delivered"}

    if new_status in reserved_states and old_status == "draft":
        _reserve_stock_for_order(db, so)
    elif new_status in dispatched_states and old_status not in dispatched_states:
        _dispatch_stock_for_order(db, so, current_user, from_reserved=(old_status in reserved_states))
    elif new_status == "cancelled":
        if old_status in reserved_states:
            _release_reserved_stock(db, so)
        elif old_status in dispatched_states:
            is_damaged = payload.restock_condition == "damaged_discard"
            for item in so.items:
                ret_num = next_sequence_code(db, StockReturn, "return_number", "RET")
                ret = StockReturn(
                    return_number=ret_num,
                    sales_order_id=so.id,
                    product_id=item.product_id,
                    warehouse_id=so.warehouse_id,
                    quantity_resellable=0 if is_damaged else item.quantity,
                    quantity_damaged=item.quantity if is_damaged else 0,
                    reason="order_cancelled",
                    notes=payload.notes.strip() or f"Cancelled {so.order_number}",
                    created_by_user_id=current_user.id,
                )
                db.add(ret)
                db.flush()
                if is_damaged:
                    stock_row = db.scalar(
                        select(WarehouseStock).where(
                            WarehouseStock.warehouse_id == so.warehouse_id,
                            WarehouseStock.product_id == item.product_id,
                        )
                    )
                    balance_now = stock_row.quantity_on_hand if stock_row else 0
                    db.add(
                        StockMovement(
                            movement_type="return_discard",
                            product_id=item.product_id,
                            warehouse_id=so.warehouse_id,
                            reference_type="sales_order_cancel",
                            reference_id=so.id,
                            quantity_change=0,
                            damaged_quantity=item.quantity,
                            balance_after=balance_now,
                            unit_cost=item.unit_cost_snapshot,
                            reason="customer_return_damaged",
                            notes=payload.notes.strip() or f"Cancelled {so.order_number} — damaged / discarded",
                            created_by_user_id=current_user.id,
                        )
                    )
                else:
                    record_stock_movement(
                        db,
                        movement_type="return",
                        product_id=item.product_id,
                        warehouse_id=so.warehouse_id,
                        quantity_change=item.quantity,
                        unit_cost=item.unit_cost_snapshot,
                        reference_type="sales_order_cancel",
                        reference_id=so.id,
                        reason="customer_return_resell",
                        notes=payload.notes.strip() or f"Restored sellable stock from cancelled {so.order_number}",
                        user=current_user,
                    )

    so.status = new_status
    action_code = "SO_SHIP" if new_status in dispatched_states else "UPDATE"
    log_audit(
        db,
        user=current_user,
        action=action_code,
        entity_type="sales_order",
        entity_id=so.id,
        summary=f"Updated {so.order_number} status: {old_status} -> {new_status}",
    )
    db.commit()
    db.refresh(so)
    return _serialize_so(so)


@router.post("/sales-orders/{so_id}/payment", response_model=SalesOrderOut)
def record_sales_order_payment(
    so_id: int,
    payload: SalesOrderPaymentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    so = db.scalar(
        select(SalesOrder)
        .options(
            joinedload(SalesOrder.customer),
            joinedload(SalesOrder.warehouse),
            joinedload(SalesOrder.items).joinedload(SalesOrderItem.product),
        )
        .where(SalesOrder.id == so_id)
    )
    if so is None:
        raise HTTPException(status_code=404, detail="Sales order not found")

    so.amount_paid = payload.amount_paid.quantize(Decimal("0.01"))
    if so.amount_paid <= Decimal("0.00"):
        so.payment_status = "unpaid"
    elif so.amount_paid < so.total_amount:
        so.payment_status = "partial"
    else:
        so.payment_status = "paid"

    cur = get_company_currency(db)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="invoice_payment",
        entity_id=so.id,
        summary=f"Recorded payment on {so.invoice_number or so.order_number}: {cur} {so.amount_paid} ({so.payment_status})",
    )
    db.commit()
    db.refresh(so)
    return _serialize_so(so)
