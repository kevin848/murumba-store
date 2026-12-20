from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Customer,
    PosTransaction,
    Product,
    SalesOrder,
    SalesOrderItem,
    User,
    Warehouse,
    WarehouseStock,
)
from app.routers.inventory import _serialize_product
from app.routers.sales import _serialize_so
from app.schemas import (
    PosCheckoutRequest,
    PosReceiptOut,
    PosSummaryOut,
    ProductOut,
)
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code, record_stock_movement

router = APIRouter(prefix="/api", tags=["Point of Sale"])

WALK_IN_CODE = "WALK-IN"
CENT = Decimal("0.01")


def _get_walk_in_customer(db: Session) -> Customer:
    cust = db.scalar(select(Customer).where(Customer.code == WALK_IN_CODE))
    if cust is None:
        cust = Customer(
            code=WALK_IN_CODE,
            company_name="Walk-in Customer",
            customer_tier="retail_partner",
            payment_terms="Cash",
            credit_limit=Decimal("0.00"),
            notes="Default customer for point-of-sale counter sales",
        )
        db.add(cust)
        db.flush()
    return cust


def _load_receipt(db: Session, txn_id: int) -> PosTransaction:
    return db.scalar(
        select(PosTransaction)
        .options(
            joinedload(PosTransaction.warehouse),
            joinedload(PosTransaction.cashier),
            joinedload(PosTransaction.sales_order).joinedload(SalesOrder.customer),
            joinedload(PosTransaction.sales_order).joinedload(SalesOrder.items).joinedload(SalesOrderItem.product),
        )
        .where(PosTransaction.id == txn_id)
    )


def _serialize_receipt(txn: PosTransaction) -> PosReceiptOut:
    so = txn.sales_order
    so_out = _serialize_so(so)
    return PosReceiptOut(
        id=txn.id,
        receipt_number=txn.receipt_number,
        sales_order_id=so.id,
        order_number=so.order_number,
        invoice_number=so.invoice_number,
        customer_name=so_out.customer_name,
        warehouse_id=txn.warehouse_id,
        warehouse_name=txn.warehouse.name if txn.warehouse else "",
        payment_method=txn.payment_method,
        payment_reference=txn.payment_reference,
        subtotal=so.subtotal,
        discount_amount=so.discount_amount,
        tax_amount=so.tax_amount,
        total_amount=txn.total_amount,
        amount_tendered=txn.amount_tendered,
        change_due=txn.change_due,
        cashier=txn.cashier.full_name if txn.cashier else "",
        created_at=txn.created_at,
        items=so_out.items,
    )


@router.get("/products/lookup", response_model=ProductOut)
def lookup_product(
    code: str = Query(min_length=1),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    needle = code.strip()
    prod = db.scalar(
        select(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.warehouse),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.bin),
        )
        .where(or_(Product.barcode == needle, Product.sku == needle.upper()))
        .limit(1)
    )
    if prod is None:
        raise HTTPException(status_code=404, detail=f"No product matches barcode or SKU '{needle}'")
    return _serialize_product(prod)


@router.post("/pos/checkout", response_model=PosReceiptOut, status_code=status.HTTP_201_CREATED)
def pos_checkout(
    payload: PosCheckoutRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    wh = db.get(Warehouse, payload.warehouse_id)
    if wh is None or not wh.is_active:
        raise HTTPException(status_code=404, detail="Active warehouse not found")
    if payload.customer_id:
        cust = db.get(Customer, payload.customer_id)
        if cust is None:
            raise HTTPException(status_code=404, detail="Customer not found")
    else:
        cust = _get_walk_in_customer(db)

    requested: dict[int, int] = defaultdict(int)
    for line in payload.items:
        requested[line.product_id] += line.quantity

    products: dict[int, Product] = {}
    for product_id, qty in requested.items():
        prod = db.get(Product, product_id)
        if prod is None or not prod.is_active:
            raise HTTPException(status_code=404, detail=f"Product #{product_id} not found or inactive")
        stock = db.scalar(
            select(WarehouseStock).where(
                WarehouseStock.warehouse_id == wh.id,
                WarehouseStock.product_id == product_id,
            )
        )
        available = (stock.quantity_on_hand - stock.quantity_reserved) if stock else 0
        if available < qty:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {prod.sku} at {wh.code} (available={available}, needed={qty})",
            )
        products[product_id] = prod

    subtotal = Decimal("0.00")
    total_discount = Decimal("0.00")
    tax_amount = Decimal("0.00")
    so_items: list[SalesOrderItem] = []
    for line in payload.items:
        prod = products[line.product_id]
        unit_price = line.unit_price if line.unit_price is not None else prod.retail_price
        gross = Decimal(line.quantity) * unit_price
        disc = (gross * (line.discount_pct / Decimal("100"))).quantize(CENT)
        net_line = (gross - disc).quantize(CENT)
        subtotal += net_line
        total_discount += disc
        tax_amount += (net_line * (prod.tax_rate / Decimal("100"))).quantize(CENT)
        so_items.append(
            SalesOrderItem(
                product_id=prod.id,
                quantity=line.quantity,
                unit_price=unit_price,
                unit_cost_snapshot=prod.cost_price,
                discount_pct=line.discount_pct,
                line_total=net_line,
            )
        )
    total_amount = (subtotal + tax_amount).quantize(CENT)

    if payload.payment_method == "cash":
        tendered = payload.amount_tendered if payload.amount_tendered is not None else total_amount
        if tendered < total_amount:
            raise HTTPException(status_code=400, detail="Cash tendered is less than the sale total")
        change_due = (tendered - total_amount).quantize(CENT)
    else:
        tendered = total_amount
        change_due = Decimal("0.00")

    receipt_number = next_sequence_code(db, PosTransaction, "receipt_number", "RCPT")
    so = SalesOrder(
        order_number=next_sequence_code(db, SalesOrder, "order_number", "SO"),
        invoice_number=next_sequence_code(db, SalesOrder, "invoice_number", "INV"),
        customer_id=cust.id,
        warehouse_id=wh.id,
        status="delivered",
        payment_status="paid",
        order_date=date.today(),
        due_date=date.today(),
        subtotal=subtotal,
        discount_amount=total_discount,
        tax_amount=tax_amount,
        shipping_fee=Decimal("0.00"),
        total_amount=total_amount,
        amount_paid=total_amount,
        notes=f"POS sale {receipt_number} ({payload.payment_method.replace('_', ' ')}). {payload.notes.strip()}".strip(),
        created_by_user_id=current_user.id,
        items=so_items,
    )
    db.add(so)
    db.flush()

    for item in so.items:
        try:
            record_stock_movement(
                db,
                movement_type="dispatch",
                product_id=item.product_id,
                warehouse_id=wh.id,
                quantity_change=-item.quantity,
                unit_cost=item.unit_cost_snapshot,
                reference_type="pos_sale",
                reference_id=so.id,
                notes=f"Counter sale {receipt_number}",
                user=current_user,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    txn = PosTransaction(
        receipt_number=receipt_number,
        sales_order_id=so.id,
        warehouse_id=wh.id,
        payment_method=payload.payment_method,
        payment_reference=payload.payment_reference.strip(),
        total_amount=total_amount,
        amount_tendered=tendered,
        change_due=change_due,
        cashier_user_id=current_user.id,
    )
    db.add(txn)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="POS_SALE",
        entity_type="pos_transaction",
        entity_id=txn.id,
        summary=f"POS sale {receipt_number} at {wh.code}: {total_amount} via {payload.payment_method}",
    )
    db.commit()
    return _serialize_receipt(_load_receipt(db, txn.id))


@router.get("/pos/receipts", response_model=list[PosReceiptOut])
def list_pos_receipts(
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    ids = list(
        db.scalars(
            select(PosTransaction.id)
            .order_by(PosTransaction.created_at.desc(), PosTransaction.id.desc())
            .limit(limit)
        )
    )
    return [_serialize_receipt(_load_receipt(db, i)) for i in ids]


@router.get("/pos/summary", response_model=PosSummaryOut)
def pos_daily_summary(
    day: date | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    target = day or date.today()
    start = datetime.combine(target, time.min, tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    txns = list(
        db.scalars(
            select(PosTransaction)
            .options(joinedload(PosTransaction.cashier))
            .where(PosTransaction.created_at >= start, PosTransaction.created_at < end)
        )
    )
    by_method: dict[str, dict] = defaultdict(lambda: {"method": "", "count": 0, "amount": Decimal("0.00")})
    by_cashier: dict[str, dict] = defaultdict(lambda: {"cashier": "", "count": 0, "amount": Decimal("0.00")})
    total = Decimal("0.00")
    for t in txns:
        total += t.total_amount
        m = by_method[t.payment_method]
        m["method"] = t.payment_method
        m["count"] += 1
        m["amount"] += t.total_amount
        name = t.cashier.full_name if t.cashier else "Unknown"
        c = by_cashier[name]
        c["cashier"] = name
        c["count"] += 1
        c["amount"] += t.total_amount
    return PosSummaryOut(
        date=target,
        transactions=len(txns),
        total_sales=total,
        by_method=[{**v, "amount": float(v["amount"])} for v in by_method.values()],
        by_cashier=[{**v, "amount": float(v["amount"])} for v in by_cashier.values()],
    )
