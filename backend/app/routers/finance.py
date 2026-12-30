from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    AuditLog,
    Customer,
    Department,
    Employee,
    Expense,
    Product,
    PurchaseOrder,
    SalesOrder,
    SalesOrderItem,
    StockAdjustment,
    StockMovement,
    Supplier,
    User,
    Warehouse,
    WarehouseStock,
)
from app.schemas import AuditLogOut, ExpenseCreate, ExpenseOut, ExpenseUpdate
from app.security import get_current_user, require_roles
from app.services import log_audit, get_company_currency, next_sequence_code

router = APIRouter(prefix="/api", tags=["Expenses, Financials, Reports & Audit"])


def _serialize_expense(exp: Expense) -> ExpenseOut:
    out = ExpenseOut.model_validate(exp)
    out.department_name = exp.department.name if exp.department else None
    out.warehouse_name = exp.warehouse.name if exp.warehouse else None
    return out


@router.get("/expenses", response_model=list[ExpenseOut])
def list_expenses(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    rows = list(
        db.scalars(
            select(Expense)
            .options(joinedload(Expense.department), joinedload(Expense.warehouse))
            .order_by(Expense.expense_date.desc(), Expense.id.desc())
        )
    )
    return [_serialize_expense(r) for r in rows]


@router.post("/expenses", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    exp_num = next_sequence_code(db, Expense, "expense_number", "EXP")
    exp = Expense(
        expense_number=exp_num,
        category=payload.category,
        vendor_or_payee=payload.vendor_or_payee.strip(),
        department_id=payload.department_id,
        warehouse_id=payload.warehouse_id,
        amount=payload.amount,
        expense_date=payload.expense_date,
        payment_method=payload.payment_method,
        status=payload.status,
        reference_no=payload.reference_no.strip(),
        description=payload.description.strip(),
        created_by_user_id=current_user.id,
    )
    db.add(exp)
    db.flush()
    cur = get_company_currency(db)
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="expense",
        entity_id=exp.id,
        summary=f"Recorded expense {exp.expense_number} ({exp.category}: {cur} {exp.amount})",
    )
    db.commit()
    exp = db.scalar(
        select(Expense)
        .options(joinedload(Expense.department), joinedload(Expense.warehouse))
        .where(Expense.id == exp.id)
    )
    return _serialize_expense(exp)


@router.patch("/expenses/{expense_id}", response_model=ExpenseOut)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    exp = db.scalar(
        select(Expense)
        .options(joinedload(Expense.department), joinedload(Expense.warehouse))
        .where(Expense.id == expense_id)
    )
    if exp is None:
        raise HTTPException(status_code=404, detail="Expense not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(exp, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="expense",
        entity_id=exp.id,
        summary=f"Updated expense {exp.expense_number} (status={exp.status})",
    )
    db.commit()
    db.refresh(exp)
    return _serialize_expense(exp)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    exp = db.get(Expense, expense_id)
    if exp is None:
        raise HTTPException(status_code=404, detail="Expense not found")
    cur = get_company_currency(db)
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="expense",
        entity_id=exp.id,
        summary=f"Deleted expense {exp.expense_number} ({cur} {exp.amount})",
    )
    db.delete(exp)
    db.commit()


# --- Dashboard Overview ---
@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    products = list(
        db.scalars(
            select(Product).options(joinedload(Product.stock_entries), joinedload(Product.category))
        ).unique()
    )
    warehouses = list(db.scalars(select(Warehouse).where(Warehouse.is_active.is_(True))))

    total_skus = len(products)
    total_units = 0
    in_stock_count = 0
    out_of_stock_count = 0
    inventory_cost_value = Decimal("0.00")
    inventory_wholesale_value = Decimal("0.00")
    low_stock_items = []
    category_stock: dict[str, dict] = defaultdict(lambda: {"category": "", "units": 0, "value": 0.0})

    for p in products:
        on_hand = sum(s.quantity_on_hand for s in p.stock_entries)
        reserved = sum(s.quantity_reserved for s in p.stock_entries)
        avail = on_hand - reserved
        total_units += on_hand
        cost_val = Decimal(on_hand) * p.cost_price
        wholesale_val = Decimal(on_hand) * p.wholesale_price
        inventory_cost_value += cost_val
        inventory_wholesale_value += wholesale_val

        cat_name = p.category.name if p.category else "Uncategorized"
        category_stock[cat_name]["category"] = cat_name
        category_stock[cat_name]["units"] += on_hand
        category_stock[cat_name]["value"] = round(category_stock[cat_name]["value"] + float(cost_val), 2)

        if avail <= 0:
            out_of_stock_count += 1
            low_stock_items.append(
                {
                    "id": p.id,
                    "sku": p.sku,
                    "name": p.name,
                    "image_url": p.image_url,
                    "unit_of_measure": p.unit_of_measure,
                    "available": avail,
                    "reorder_level": p.reorder_level,
                    "reorder_quantity": p.reorder_quantity,
                    "stock_status": "out_of_stock",
                }
            )
        elif avail <= p.reorder_level:
            low_stock_items.append(
                {
                    "id": p.id,
                    "sku": p.sku,
                    "name": p.name,
                    "image_url": p.image_url,
                    "unit_of_measure": p.unit_of_measure,
                    "available": avail,
                    "reorder_level": p.reorder_level,
                    "reorder_quantity": p.reorder_quantity,
                    "stock_status": "low_stock",
                }
            )
        else:
            in_stock_count += 1

    # Sort out-of-stock items first so urgent items appear at the top
    low_stock_items.sort(key=lambda item: (0 if item["stock_status"] == "out_of_stock" else 1, item["available"]))

    active_pos = db.scalar(
        select(func.count(PurchaseOrder.id)).where(PurchaseOrder.status.in_(["ordered", "partial"]))
    ) or 0
    open_sos = db.scalar(
        select(func.count(SalesOrder.id)).where(SalesOrder.status.in_(["confirmed", "packed", "shipped"]))
    ) or 0

    recent_movements = list(
        db.scalars(
            select(StockMovement)
            .options(joinedload(StockMovement.product), joinedload(StockMovement.warehouse))
            .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
            .limit(8)
        )
    )

    sales_orders = list(
        db.scalars(
            select(SalesOrder)
            .options(joinedload(SalesOrder.items).joinedload(SalesOrderItem.product).joinedload(Product.category))
            .where(SalesOrder.status != "cancelled")
        ).unique()
    )
    total_revenue = sum((so.total_amount for so in sales_orders), Decimal("0.00"))
    accounts_receivable = sum(
        (max(Decimal("0.00"), so.total_amount - so.amount_paid) for so in sales_orders),
        Decimal("0.00"),
    )
    total_expenses = db.scalar(select(func.coalesce(func.sum(Expense.amount), 0))) or Decimal("0.00")

    is_privileged = current_user.role in ("admin", "manager")

    # Build 15-day distribution of Sales, Stock In, and Stock Out
    today = date.today()
    window_days = [today - timedelta(days=offset) for offset in range(14, -1, -1)]
    daily_map: dict[str, dict] = {
        d.isoformat(): {
            "date": d.isoformat(),
            "label": d.strftime("%b %d"),
            "sales_amount": 0.0 if is_privileged else None,
            "sales_units": 0,
            "stock_in": 0,
            "stock_out": 0,
        }
        for d in window_days
    }

    sales_by_cat: dict[str, dict] = defaultdict(lambda: {"category": "", "units": 0, "amount": 0.0})
    product_sales: dict[int, dict] = defaultdict(lambda: {"units_sold": 0, "revenue": 0.0})
    sales_units_total = 0
    for so in sales_orders:
        so_units = sum(it.quantity for it in so.items)
        sales_units_total += so_units
        day_key = so.order_date.isoformat()
        if day_key in daily_map:
            daily_map[day_key]["sales_units"] += so_units
            if is_privileged:
                daily_map[day_key]["sales_amount"] = round(
                    (daily_map[day_key]["sales_amount"] or 0.0) + float(so.total_amount), 2
                )
        for it in so.items:
            cat_name = it.product.category.name if (it.product and it.product.category) else "Uncategorized"
            sales_by_cat[cat_name]["category"] = cat_name
            sales_by_cat[cat_name]["units"] += it.quantity
            product_sales[it.product_id]["units_sold"] += it.quantity
            if is_privileged:
                sales_by_cat[cat_name]["amount"] = round(
                    sales_by_cat[cat_name]["amount"] + float(it.line_total), 2
                )
                product_sales[it.product_id]["revenue"] = round(
                    product_sales[it.product_id]["revenue"] + float(it.line_total), 2
                )

    product_perf = []
    for p in products:
        on_hand = sum(s.quantity_on_hand for s in p.stock_entries)
        stats = product_sales.get(p.id, {"units_sold": 0, "revenue": 0.0})
        product_perf.append(
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "image_url": p.image_url,
                "unit_of_measure": p.unit_of_measure,
                "on_hand": on_hand,
                "units_sold": stats["units_sold"],
                "revenue": stats["revenue"] if is_privileged else None,
                "stock_value": round(float(Decimal(on_hand) * p.cost_price), 2) if is_privileged else None,
            }
        )

    top_selling_products = [
        item for item in sorted(product_perf, key=lambda x: x["units_sold"], reverse=True) if item["units_sold"] > 0
    ][:6]
    slow_moving_products = [
        item for item in sorted(product_perf, key=lambda x: (x["units_sold"], -x["on_hand"])) if item["on_hand"] > 0
    ][:6]

    pending_adj_stmt = (
        select(StockAdjustment)
        .options(
            joinedload(StockAdjustment.product),
            joinedload(StockAdjustment.warehouse),
            joinedload(StockAdjustment.requested_by),
        )
        .where(StockAdjustment.status == "pending")
        .order_by(StockAdjustment.created_at.desc(), StockAdjustment.id.desc())
    )
    if not is_privileged:
        pending_adj_stmt = pending_adj_stmt.where(StockAdjustment.requested_by_user_id == current_user.id)
    pending_adj_rows = list(db.scalars(pending_adj_stmt))

    damaged_units_logged = db.scalar(select(func.coalesce(func.sum(StockMovement.damaged_quantity), 0))) or 0

    all_movements = list(db.scalars(select(StockMovement)))
    stock_in_total = 0
    stock_out_total = 0
    stock_in_by_type: dict[str, int] = defaultdict(int)
    stock_out_by_type: dict[str, int] = defaultdict(int)

    for mov in all_movements:
        qty = mov.quantity_change
        if qty == 0:
            continue
        mov_day = mov.created_at.date().isoformat() if mov.created_at else today.isoformat()
        if qty > 0:
            stock_in_total += qty
            stock_in_by_type[mov.movement_type] += qty
            if mov_day in daily_map:
                daily_map[mov_day]["stock_in"] += qty
        else:
            out_qty = abs(qty)
            stock_out_total += out_qty
            stock_out_by_type[mov.movement_type] += out_qty
            if mov_day in daily_map:
                daily_map[mov_day]["stock_out"] += out_qty

    # Warehouse stock breakdown
    wh_stocks = list(
        db.scalars(
            select(WarehouseStock).options(joinedload(WarehouseStock.warehouse), joinedload(WarehouseStock.product))
        )
    )
    wh_summary: dict[int, dict] = {
        w.id: {
            "id": w.id,
            "code": w.code,
            "name": w.name,
            "capacity_units": w.capacity_units,
            "units_stored": 0,
            "stock_value": 0.0,
        }
        for w in warehouses
    }
    for ws in wh_stocks:
        if ws.warehouse_id in wh_summary:
            wh_summary[ws.warehouse_id]["units_stored"] += ws.quantity_on_hand
            if ws.product:
                wh_summary[ws.warehouse_id]["stock_value"] = round(
                    wh_summary[ws.warehouse_id]["stock_value"] + float(Decimal(ws.quantity_on_hand) * ws.product.cost_price),
                    2,
                )

    return {
        "kpis": {
            "total_skus": total_skus,
            "total_units": total_units,
            "active_warehouses": len(warehouses),
            "in_stock_count": in_stock_count,
            "low_stock_count": len(low_stock_items),
            "out_of_stock_count": out_of_stock_count,
            "pending_adjustments_count": len(pending_adj_rows),
            "damaged_units_logged": int(damaged_units_logged),
            "pending_purchase_orders": active_pos,
            "open_sales_orders": open_sos,
            "total_suppliers": db.scalar(select(func.count(Supplier.id))) or 0,
            "total_customers": db.scalar(select(func.count(Customer.id))) or 0,
            "total_employees": db.scalar(select(func.count(Employee.id)).where(Employee.status == "active")) or 0,
            "inventory_cost_value": float(inventory_cost_value.quantize(Decimal("0.01"))) if is_privileged else None,
            "inventory_wholesale_value": float(inventory_wholesale_value.quantize(Decimal("0.01"))) if is_privileged else None,
            "total_revenue": float(total_revenue.quantize(Decimal("0.01"))) if is_privileged else None,
            "accounts_receivable": float(accounts_receivable.quantize(Decimal("0.01"))) if is_privileged else None,
            "total_expenses": float(Decimal(total_expenses).quantize(Decimal("0.01"))) if is_privileged else None,
        },
        "low_stock_items": low_stock_items[:8],
        "top_selling_products": top_selling_products,
        "slow_moving_products": slow_moving_products,
        "pending_adjustments": [
            {
                "id": a.id,
                "adjustment_number": a.adjustment_number,
                "product_sku": a.product.sku if a.product else "",
                "product_name": a.product.name if a.product else "",
                "warehouse_name": a.warehouse.name if a.warehouse else "",
                "expected_qty": a.expected_qty,
                "counted_qty": a.counted_qty,
                "quantity_change": a.quantity_change,
                "reason": a.reason,
                "requested_by": a.requested_by.username if a.requested_by else "system",
                "created_at": a.created_at,
            }
            for a in pending_adj_rows[:5]
        ],
        "category_breakdown": list(category_stock.values()),
        "warehouse_utilization": list(wh_summary.values()),
        "daily_flow": list(daily_map.values()),
        "flow_distribution": {
            "stock_in_total": stock_in_total,
            "stock_out_total": stock_out_total,
            "sales_units_total": sales_units_total,
            "sales_amount_total": float(total_revenue.quantize(Decimal("0.01"))) if is_privileged else None,
            "stock_in_by_type": [{"type": k, "units": v} for k, v in sorted(stock_in_by_type.items(), key=lambda x: x[1], reverse=True)],
            "stock_out_by_type": [{"type": k, "units": v} for k, v in sorted(stock_out_by_type.items(), key=lambda x: x[1], reverse=True)],
            "sales_by_category": [
                {
                    "category": v["category"],
                    "units": v["units"],
                    "amount": v["amount"] if is_privileged else None,
                }
                for v in sorted(sales_by_cat.values(), key=lambda x: x["units"], reverse=True)
            ],
        },
        "recent_movements": [
            {
                "id": m.id,
                "movement_type": m.movement_type,
                "product_sku": m.product.sku if m.product else "",
                "product_name": m.product.name if m.product else "",
                "warehouse_name": m.warehouse.name if m.warehouse else "",
                "quantity_change": m.quantity_change,
                "damaged_quantity": m.damaged_quantity,
                "balance_after": m.balance_after,
                "reason": m.reason,
                "created_at": m.created_at,
            }
            for m in recent_movements
        ],
    }


# --- Financial & P&L Report ---
@router.get("/reports/financials")
def get_financial_report(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    sales_orders = list(
        db.scalars(
            select(SalesOrder)
            .options(joinedload(SalesOrder.items))
            .where(SalesOrder.status != "cancelled")
        ).unique()
    )
    purchase_orders = list(
        db.scalars(select(PurchaseOrder).where(PurchaseOrder.status != "cancelled"))
    )
    expenses = list(db.scalars(select(Expense)))
    products = list(db.scalars(select(Product).options(joinedload(Product.stock_entries))).unique())

    gross_revenue = sum((so.subtotal for so in sales_orders), Decimal("0.00"))
    tax_collected = sum((so.tax_amount for so in sales_orders), Decimal("0.00"))
    shipping_billed = sum((so.shipping_fee for so in sales_orders), Decimal("0.00"))
    invoiced_total = sum((so.total_amount for so in sales_orders), Decimal("0.00"))
    cash_collected = sum((so.amount_paid for so in sales_orders), Decimal("0.00"))
    accounts_receivable = max(Decimal("0.00"), invoiced_total - cash_collected)

    cogs = Decimal("0.00")
    for so in sales_orders:
        for item in so.items:
            cogs += Decimal(item.quantity) * item.unit_cost_snapshot

    gross_profit = gross_revenue - cogs
    gross_margin_pct = float((gross_profit / gross_revenue) * 100) if gross_revenue > 0 else 0.0

    expense_by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    operating_expenses = Decimal("0.00")
    for exp in expenses:
        expense_by_category[exp.category] += exp.amount
        if exp.category != "procurement":
            operating_expenses += exp.amount

    net_profit = gross_profit - operating_expenses
    net_margin_pct = float((net_profit / gross_revenue) * 100) if gross_revenue > 0 else 0.0

    procurement_total = sum((po.total_amount for po in purchase_orders), Decimal("0.00"))
    inventory_cost_val = Decimal("0.00")
    inventory_wholesale_val = Decimal("0.00")
    for p in products:
        qty = sum(s.quantity_on_hand for s in p.stock_entries)
        inventory_cost_val += Decimal(qty) * p.cost_price
        inventory_wholesale_val += Decimal(qty) * p.wholesale_price

    # Monthly cash flow series (by order_date / expense_date YYYY-MM)
    monthly: dict[str, dict] = defaultdict(lambda: {"month": "", "revenue": 0.0, "expenses": 0.0, "cogs": 0.0})
    for so in sales_orders:
        key = so.order_date.strftime("%Y-%m")
        monthly[key]["month"] = key
        monthly[key]["revenue"] = round(monthly[key]["revenue"] + float(so.subtotal), 2)
        so_cogs = sum(float(Decimal(it.quantity) * it.unit_cost_snapshot) for it in so.items)
        monthly[key]["cogs"] = round(monthly[key]["cogs"] + so_cogs, 2)
    for exp in expenses:
        key = exp.expense_date.strftime("%Y-%m")
        monthly[key]["month"] = key
        monthly[key]["expenses"] = round(monthly[key]["expenses"] + float(exp.amount), 2)

    monthly_series = sorted(monthly.values(), key=lambda x: x["month"])

    return {
        "summary": {
            "gross_revenue": float(gross_revenue.quantize(Decimal("0.01"))),
            "cogs": float(cogs.quantize(Decimal("0.01"))),
            "gross_profit": float(gross_profit.quantize(Decimal("0.01"))),
            "gross_margin_pct": round(gross_margin_pct, 2),
            "operating_expenses": float(operating_expenses.quantize(Decimal("0.01"))),
            "net_profit": float(net_profit.quantize(Decimal("0.01"))),
            "net_margin_pct": round(net_margin_pct, 2),
            "invoiced_total": float(invoiced_total.quantize(Decimal("0.01"))),
            "tax_collected": float(tax_collected.quantize(Decimal("0.01"))),
            "shipping_billed": float(shipping_billed.quantize(Decimal("0.01"))),
            "cash_collected": float(cash_collected.quantize(Decimal("0.01"))),
            "accounts_receivable": float(accounts_receivable.quantize(Decimal("0.01"))),
            "procurement_total": float(procurement_total.quantize(Decimal("0.01"))),
            "inventory_cost_value": float(inventory_cost_val.quantize(Decimal("0.01"))),
            "inventory_wholesale_value": float(inventory_wholesale_val.quantize(Decimal("0.01"))),
            "potential_gross_upside": float((inventory_wholesale_val - inventory_cost_val).quantize(Decimal("0.01"))),
        },
        "expenses_by_category": [
            {"category": cat, "amount": float(amt.quantize(Decimal("0.01")))}
            for cat, amt in sorted(expense_by_category.items(), key=lambda x: x[1], reverse=True)
        ],
        "monthly_cashflow": monthly_series,
    }


# --- Audit Logs ---
@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = Query(default=100, le=500),
    action: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "manager")),
):
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    return list(db.scalars(stmt))
