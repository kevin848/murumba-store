import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Customer,
    Product,
    PurchaseOrder,
    PurchaseOrderItem,
    SalesOrder,
    SalesOrderItem,
    SalesReturn,
    SalesReturnItem,
    StockMovement,
    StockTake,
    Supplier,
    User,
    Warehouse,
    WarehouseStock,
    WarehouseTransfer,
)
from app.schemas import ReorderCreatePOs
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code

router = APIRouter(prefix="/api", tags=["Insights, Reorder Planning & Alerts"])

CENT = Decimal("0.01")
OPEN_PO_STATUSES = ("draft", "ordered", "partial")


def _money(value: Decimal) -> float:
    return float(Decimal(value).quantize(CENT))


def _units_sold(db: Session, since: datetime, warehouse_id: int | None) -> dict[int, int]:
    stmt = (
        select(StockMovement.product_id, func.coalesce(func.sum(StockMovement.quantity_change), 0))
        .where(StockMovement.movement_type == "dispatch", StockMovement.created_at >= since)
        .group_by(StockMovement.product_id)
    )
    if warehouse_id:
        stmt = stmt.where(StockMovement.warehouse_id == warehouse_id)
    sold = {pid: -int(q) for pid, q in db.execute(stmt).all()}
    ret_stmt = (
        select(StockMovement.product_id, func.coalesce(func.sum(StockMovement.quantity_change), 0))
        .where(StockMovement.movement_type == "return", StockMovement.created_at >= since)
        .group_by(StockMovement.product_id)
    )
    if warehouse_id:
        ret_stmt = ret_stmt.where(StockMovement.warehouse_id == warehouse_id)
    for pid, q in db.execute(ret_stmt).all():
        sold[pid] = max(0, sold.get(pid, 0) - int(q))
    return sold


def _preferred_suppliers(db: Session) -> dict[int, Supplier]:
    rows = db.execute(
        select(PurchaseOrderItem.product_id, PurchaseOrder.supplier_id, PurchaseOrder.order_date)
        .join(PurchaseOrder, PurchaseOrder.id == PurchaseOrderItem.purchase_order_id)
        .where(PurchaseOrder.status != "cancelled")
        .order_by(PurchaseOrder.order_date.asc(), PurchaseOrder.id.asc())
    ).all()
    latest: dict[int, int] = {}
    for pid, sid, _ in rows:
        latest[pid] = sid
    suppliers = {s.id: s for s in db.scalars(select(Supplier))}
    return {pid: suppliers[sid] for pid, sid in latest.items() if sid in suppliers}


@router.get("/insights/reorder")
def reorder_recommendations(
    window_days: int = Query(default=30, ge=7, le=365),
    cover_days: int = Query(default=30, ge=1, le=180),
    warehouse_id: int | None = Query(default=None),
    include_all: bool = Query(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    since = datetime.now(timezone.utc) - timedelta(days=window_days)
    sold = _units_sold(db, since, warehouse_id)
    preferred = _preferred_suppliers(db)
    fallback_supplier = db.scalar(select(Supplier).where(Supplier.status == "active").order_by(Supplier.id))

    on_order: dict[int, int] = defaultdict(int)
    po_stmt = (
        select(PurchaseOrderItem.product_id, PurchaseOrderItem.quantity_ordered, PurchaseOrderItem.quantity_received)
        .join(PurchaseOrder, PurchaseOrder.id == PurchaseOrderItem.purchase_order_id)
        .where(PurchaseOrder.status.in_(OPEN_PO_STATUSES))
    )
    if warehouse_id:
        po_stmt = po_stmt.where(PurchaseOrder.warehouse_id == warehouse_id)
    for pid, ordered, received in db.execute(po_stmt).all():
        on_order[pid] += max(0, ordered - received)

    products = list(
        db.scalars(
            select(Product)
            .options(joinedload(Product.stock_entries), joinedload(Product.category))
            .where(Product.is_active.is_(True))
        ).unique()
    )
    results = []
    for p in products:
        entries = [s for s in p.stock_entries if not warehouse_id or s.warehouse_id == warehouse_id]
        on_hand = sum(s.quantity_on_hand for s in entries)
        reserved = sum(s.quantity_reserved for s in entries)
        available = on_hand - reserved
        units = sold.get(p.id, 0)
        velocity = units / window_days
        supplier = preferred.get(p.id) or fallback_supplier
        lead_time = supplier.lead_time_days if supplier else 7
        reorder_point = max(p.reorder_level, math.ceil(velocity * lead_time))
        incoming = on_order.get(p.id, 0)
        projected = available + incoming
        needs = projected <= reorder_point
        suggested = 0
        if needs:
            target = math.ceil(velocity * (lead_time + cover_days)) + p.reorder_level
            suggested = max(p.reorder_quantity, target - projected)
            if p.units_per_case > 1 and p.unit_of_measure != "case":
                suggested = math.ceil(suggested / p.units_per_case) * p.units_per_case
        days_of_cover = round(available / velocity, 1) if velocity > 0 else None
        if available <= 0:
            urgency = "critical"
        elif needs and days_of_cover is not None and days_of_cover <= lead_time:
            urgency = "critical"
        elif needs:
            urgency = "high"
        elif days_of_cover is not None and days_of_cover <= lead_time + 7:
            urgency = "watch"
        else:
            urgency = "ok"
        if not include_all and urgency in ("ok", "watch") and not needs:
            continue
        stockout = (date.today() + timedelta(days=int(days_of_cover))).isoformat() if days_of_cover is not None else None
        results.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "category_name": p.category.name if p.category else None,
                "unit_of_measure": p.unit_of_measure,
                "on_hand": on_hand,
                "available": available,
                "on_order": incoming,
                "units_sold": units,
                "daily_velocity": round(velocity, 2),
                "days_of_cover": days_of_cover,
                "projected_stockout_date": stockout,
                "reorder_level": p.reorder_level,
                "reorder_point": reorder_point,
                "suggested_quantity": suggested,
                "unit_cost": _money(p.cost_price),
                "estimated_cost": _money(Decimal(suggested) * p.cost_price),
                "supplier_id": supplier.id if supplier else None,
                "supplier_name": supplier.company_name if supplier else None,
                "lead_time_days": lead_time,
                "urgency": urgency,
            }
        )
    rank = {"critical": 0, "high": 1, "watch": 2, "ok": 3}
    results.sort(key=lambda r: (rank[r["urgency"]], r["days_of_cover"] if r["days_of_cover"] is not None else 1e9))
    return {
        "window_days": window_days,
        "cover_days": cover_days,
        "warehouse_id": warehouse_id,
        "items": results,
        "total_estimated_cost": round(sum(r["estimated_cost"] for r in results if r["suggested_quantity"] > 0), 2),
    }


@router.post("/insights/reorder/purchase-orders")
def create_reorder_purchase_orders(
    payload: ReorderCreatePOs,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    wh = db.get(Warehouse, payload.warehouse_id)
    if wh is None:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    grouped: dict[int, list] = defaultdict(list)
    for line in payload.items:
        grouped[line.supplier_id].append(line)

    created = []
    for supplier_id, lines in grouped.items():
        sup = db.get(Supplier, supplier_id)
        if sup is None:
            raise HTTPException(status_code=404, detail=f"Supplier #{supplier_id} not found")
        subtotal = Decimal("0.00")
        items: list[PurchaseOrderItem] = []
        for line in lines:
            prod = db.get(Product, line.product_id)
            if prod is None:
                raise HTTPException(status_code=404, detail=f"Product #{line.product_id} not found")
            unit_cost = line.unit_cost if line.unit_cost is not None else prod.cost_price
            line_total = (Decimal(line.quantity) * unit_cost).quantize(CENT)
            subtotal += line_total
            items.append(
                PurchaseOrderItem(
                    product_id=prod.id,
                    quantity_ordered=line.quantity,
                    quantity_received=0,
                    unit_cost=unit_cost,
                    line_total=line_total,
                )
            )
        po = PurchaseOrder(
            po_number=next_sequence_code(db, PurchaseOrder, "po_number", "PO"),
            supplier_id=sup.id,
            warehouse_id=wh.id,
            status="draft",
            order_date=date.today(),
            expected_date=date.today() + timedelta(days=sup.lead_time_days),
            subtotal=subtotal,
            tax_amount=Decimal("0.00"),
            shipping_cost=Decimal("0.00"),
            total_amount=subtotal,
            notes="Generated from smart reorder recommendations",
            created_by_user_id=current_user.id,
            items=items,
        )
        db.add(po)
        db.flush()
        log_audit(
            db,
            user=current_user,
            action="CREATE",
            entity_type="purchase_order",
            entity_id=po.id,
            summary=f"Auto-drafted {po.po_number} for {sup.company_name} from reorder plan ({subtotal})",
        )
        created.append({"id": po.id, "po_number": po.po_number, "supplier_name": sup.company_name, "total_amount": _money(subtotal), "lines": len(items)})
    db.commit()
    return {"created": created}


@router.get("/insights/analytics")
def inventory_analytics(
    days: int = Query(default=90, ge=7, le=730),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    since_date = date.today() - timedelta(days=days)
    since_dt = datetime.now(timezone.utc) - timedelta(days=days)
    products = list(
        db.scalars(select(Product).options(joinedload(Product.stock_entries), joinedload(Product.category))).unique()
    )
    stats: dict[int, dict] = {
        p.id: {"units": 0, "revenue": Decimal("0"), "cogs": Decimal("0"), "orders": set()} for p in products
    }
    lines = db.execute(
        select(SalesOrderItem, SalesOrder.id)
        .join(SalesOrder, SalesOrder.id == SalesOrderItem.sales_order_id)
        .where(SalesOrder.status != "cancelled", SalesOrder.order_date >= since_date)
    ).all()
    for item, so_id in lines:
        st = stats.setdefault(item.product_id, {"units": 0, "revenue": Decimal("0"), "cogs": Decimal("0"), "orders": set()})
        st["units"] += item.quantity
        st["revenue"] += item.line_total
        st["cogs"] += Decimal(item.quantity) * item.unit_cost_snapshot
        st["orders"].add(so_id)

    returns = db.execute(
        select(SalesReturnItem, SalesReturn.created_at)
        .join(SalesReturn, SalesReturn.id == SalesReturnItem.sales_return_id)
        .where(SalesReturn.created_at >= since_dt)
    ).all()
    returned_units: dict[int, int] = defaultdict(int)
    returns_value = Decimal("0")
    for ri, _ in returns:
        returned_units[ri.product_id] += ri.quantity
        returns_value += ri.line_total
        st = stats.get(ri.product_id)
        if st:
            st["revenue"] -= ri.line_total
            if ri.condition == "resellable":
                st["cogs"] -= Decimal(ri.quantity) * ri.unit_cost_snapshot

    last_sold = dict(
        db.execute(
            select(StockMovement.product_id, func.max(StockMovement.created_at))
            .where(StockMovement.movement_type == "dispatch")
            .group_by(StockMovement.product_id)
        ).all()
    )

    rows = []
    total_revenue = Decimal("0")
    total_cogs = Decimal("0")
    stock_value = Decimal("0")
    now = datetime.now(timezone.utc)
    for p in products:
        st = stats[p.id]
        on_hand = sum(s.quantity_on_hand for s in p.stock_entries)
        value = Decimal(on_hand) * p.cost_price
        stock_value += value
        total_revenue += st["revenue"]
        total_cogs += st["cogs"]
        profit = st["revenue"] - st["cogs"]
        ls = last_sold.get(p.id)
        if ls is not None and ls.tzinfo is None:
            ls = ls.replace(tzinfo=timezone.utc)
        rows.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "category_name": p.category.name if p.category else "Uncategorized",
                "units_sold": st["units"],
                "units_returned": returned_units.get(p.id, 0),
                "orders": len(st["orders"]),
                "revenue": _money(st["revenue"]),
                "cogs": _money(st["cogs"]),
                "gross_profit": _money(profit),
                "margin_pct": round(float(profit / st["revenue"] * 100), 2) if st["revenue"] > 0 else 0.0,
                "on_hand": on_hand,
                "stock_value": _money(value),
                "last_sold_at": ls.isoformat() if ls else None,
                "days_since_last_sale": (now - ls).days if ls else None,
                "abc_class": "C",
            }
        )

    ranked = sorted([r for r in rows if r["revenue"] > 0], key=lambda r: r["revenue"], reverse=True)
    revenue_sum = sum(r["revenue"] for r in ranked) or 1
    cumulative = 0.0
    for r in ranked:
        share_before = cumulative / revenue_sum
        cumulative += r["revenue"]
        r["abc_class"] = "A" if share_before < 0.8 else "B" if share_before < 0.95 else "C"
    abc_summary = []
    for cls in ("A", "B", "C"):
        members = [r for r in rows if r["abc_class"] == cls]
        abc_summary.append(
            {
                "class": cls,
                "products": len(members),
                "revenue": round(sum(r["revenue"] for r in members), 2),
                "stock_value": round(sum(r["stock_value"] for r in members), 2),
            }
        )

    dead_stock = sorted(
        [r for r in rows if r["on_hand"] > 0 and (r["days_since_last_sale"] is None or r["days_since_last_sale"] >= days)],
        key=lambda r: r["stock_value"],
        reverse=True,
    )
    slow_movers = sorted(
        [
            r for r in rows
            if r["on_hand"] > 0 and r not in dead_stock and r["units_sold"] < max(1, r["on_hand"] * 0.1)
        ],
        key=lambda r: r["stock_value"],
        reverse=True,
    )

    categories: dict[str, dict] = defaultdict(lambda: {"category": "", "revenue": 0.0, "gross_profit": 0.0, "stock_value": 0.0, "units_sold": 0})
    for r in rows:
        c = categories[r["category_name"]]
        c["category"] = r["category_name"]
        c["revenue"] = round(c["revenue"] + r["revenue"], 2)
        c["gross_profit"] = round(c["gross_profit"] + r["gross_profit"], 2)
        c["stock_value"] = round(c["stock_value"] + r["stock_value"], 2)
        c["units_sold"] += r["units_sold"]

    gross_profit = total_revenue - total_cogs
    annual_cogs = total_cogs * Decimal(365) / Decimal(days)
    turnover = float(annual_cogs / stock_value) if stock_value > 0 else 0.0
    gross_sales = total_revenue + returns_value
    return {
        "period_days": days,
        "summary": {
            "revenue": _money(total_revenue),
            "cogs": _money(total_cogs),
            "gross_profit": _money(gross_profit),
            "gross_margin_pct": round(float(gross_profit / total_revenue * 100), 2) if total_revenue > 0 else 0.0,
            "stock_value": _money(stock_value),
            "inventory_turnover": round(turnover, 2),
            "days_inventory_outstanding": round(365 / turnover, 1) if turnover > 0 else None,
            "returns_value": _money(returns_value),
            "return_rate_pct": round(float(returns_value / gross_sales * 100), 2) if gross_sales > 0 else 0.0,
            "dead_stock_value": round(sum(r["stock_value"] for r in dead_stock), 2),
            "dead_stock_products": len(dead_stock),
        },
        "abc_summary": abc_summary,
        "top_sellers": [r for r in ranked[:10]],
        "most_profitable": sorted(rows, key=lambda r: r["gross_profit"], reverse=True)[:10],
        "dead_stock": dead_stock[:25],
        "slow_movers": slow_movers[:25],
        "categories": sorted(categories.values(), key=lambda c: c["revenue"], reverse=True),
        "products": sorted(rows, key=lambda r: r["revenue"], reverse=True),
    }


@router.get("/notifications")
def list_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = date.today()
    alerts: list[dict] = []
    products = list(
        db.scalars(select(Product).options(joinedload(Product.stock_entries)).where(Product.is_active.is_(True))).unique()
    )
    for p in products:
        available = sum(s.quantity_on_hand - s.quantity_reserved for s in p.stock_entries)
        if available <= 0:
            alerts.append({"id": f"oos-{p.id}", "severity": "critical", "category": "stock", "title": f"Out of stock: {p.name}", "message": f"{p.sku} has no available units.", "target": "inventory"})
        elif available <= p.reorder_level:
            alerts.append({"id": f"low-{p.id}", "severity": "warning", "category": "stock", "title": f"Low stock: {p.name}", "message": f"{p.sku} has {available} available (reorder level {p.reorder_level}).", "target": "reorder"})

    late_pos = db.scalars(
        select(PurchaseOrder)
        .options(joinedload(PurchaseOrder.supplier))
        .where(PurchaseOrder.status.in_(("ordered", "partial")), PurchaseOrder.expected_date < today)
    )
    for po in late_pos:
        days_late = (today - po.expected_date).days
        alerts.append({"id": f"po-{po.id}", "severity": "warning", "category": "procurement", "title": f"Late delivery: {po.po_number}", "message": f"{po.supplier.company_name if po.supplier else 'Supplier'} is {days_late} day(s) late.", "target": "procurement"})

    stale_transfer = today - timedelta(days=3)
    for tr in db.scalars(select(WarehouseTransfer).where(WarehouseTransfer.status == "in_transit")):
        created = tr.created_at.date() if tr.created_at else today
        if created <= stale_transfer:
            alerts.append({"id": f"tr-{tr.id}", "severity": "info", "category": "warehouse", "title": f"Transfer in transit: {tr.transfer_number}", "message": f"In transit since {created.isoformat()}.", "target": "warehouses"})

    for take in db.scalars(select(StockTake).where(StockTake.status == "in_progress")):
        alerts.append({"id": f"st-{take.id}", "severity": "info", "category": "warehouse", "title": f"Stock take open: {take.take_number}", "message": "Finish counting and post the variances.", "target": "stocktake"})

    if current_user.role in ("admin", "manager"):
        overdue = db.scalars(
            select(SalesOrder)
            .options(joinedload(SalesOrder.customer))
            .where(
                SalesOrder.status != "cancelled",
                SalesOrder.payment_status != "paid",
                SalesOrder.due_date < today,
            )
        )
        for so in overdue:
            balance = so.total_amount - so.amount_paid
            if balance <= 0:
                continue
            alerts.append({"id": f"inv-{so.id}", "severity": "critical", "category": "finance", "title": f"Overdue invoice: {so.invoice_number}", "message": f"{so.customer.company_name if so.customer else 'Customer'} owes {_money(balance):,.2f} ({(today - so.due_date).days} days overdue).", "target": "sales"})

    rank = {"critical": 0, "warning": 1, "info": 2}
    alerts.sort(key=lambda a: rank[a["severity"]])
    counts = defaultdict(int)
    for a in alerts:
        counts[a["severity"]] += 1
    return {"total": len(alerts), "counts": dict(counts), "items": alerts[:100]}


@router.get("/search")
def global_search(
    q: str = Query(min_length=1, max_length=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    term = f"%{q.strip()}%"
    results: list[dict] = []
    for p in db.scalars(
        select(Product).where(or_(Product.name.ilike(term), Product.sku.ilike(term), Product.barcode.ilike(term))).limit(8)
    ):
        results.append({"type": "product", "id": p.id, "title": p.name, "subtitle": f"{p.sku} · {p.barcode or 'no barcode'}", "target": "inventory"})
    for c in db.scalars(select(Customer).where(or_(Customer.company_name.ilike(term), Customer.code.ilike(term))).limit(5)):
        results.append({"type": "customer", "id": c.id, "title": c.company_name, "subtitle": c.code, "target": "sales"})
    for s in db.scalars(select(Supplier).where(or_(Supplier.company_name.ilike(term), Supplier.code.ilike(term))).limit(5)):
        results.append({"type": "supplier", "id": s.id, "title": s.company_name, "subtitle": s.code, "target": "procurement"})
    for so in db.scalars(
        select(SalesOrder).where(or_(SalesOrder.order_number.ilike(term), SalesOrder.invoice_number.ilike(term))).limit(5)
    ):
        results.append({"type": "sales_order", "id": so.id, "title": so.order_number, "subtitle": f"Invoice {so.invoice_number} · {so.status}", "target": "sales"})
    if current_user.role in ("admin", "manager"):
        for po in db.scalars(select(PurchaseOrder).where(PurchaseOrder.po_number.ilike(term)).limit(5)):
            results.append({"type": "purchase_order", "id": po.id, "title": po.po_number, "subtitle": po.status, "target": "procurement"})
    for w in db.scalars(select(Warehouse).where(or_(Warehouse.name.ilike(term), Warehouse.code.ilike(term))).limit(5)):
        results.append({"type": "warehouse", "id": w.id, "title": w.name, "subtitle": w.code, "target": "warehouses"})
    return results
