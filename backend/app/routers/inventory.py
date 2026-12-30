from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Category,
    Product,
    PurchaseOrder,
    PurchaseOrderItem,
    SalesOrder,
    SalesOrderItem,
    StockAdjustment,
    StockMovement,
    StockReturn,
    StorageBin,
    User,
    Warehouse,
    WarehouseStock,
    WarehouseTransfer,
    WarehouseTransferItem,
)
from app.schemas import (
    CategoryCreate,
    CategoryOut,
    ProductCreate,
    ProductOut,
    ProductUpdate,
    StockAdjustmentOut,
    StockAdjustmentRequest,
    StockAdjustmentReviewRequest,
    StockByWarehouseOut,
    StockMovementOut,
    StockOutRequest,
    StockReturnCreate,
    StockReturnOut,
    StorageBinCreate,
    StorageBinOut,
    TransferItemOut,
    WarehouseCreate,
    WarehouseOut,
    WarehouseTransferCreate,
    WarehouseTransferOut,
    WarehouseUpdate,
)
from app.security import get_current_user, require_roles
from app.services import log_audit, next_sequence_code, record_stock_movement

router = APIRouter(prefix="/api", tags=["Inventory, Products & Warehouses"])


def _serialize_product(prod: Product) -> ProductOut:
    breakdown: list[StockByWarehouseOut] = []
    total_on_hand = 0
    total_reserved = 0
    for entry in prod.stock_entries:
        if entry.warehouse is None:
            continue
        avail = entry.quantity_on_hand - entry.quantity_reserved
        total_on_hand += entry.quantity_on_hand
        total_reserved += entry.quantity_reserved
        breakdown.append(
            StockByWarehouseOut(
                warehouse_id=entry.warehouse_id,
                warehouse_code=entry.warehouse.code,
                warehouse_name=entry.warehouse.name,
                bin_id=entry.bin_id,
                bin_code=entry.bin.bin_code if entry.bin else None,
                quantity_on_hand=entry.quantity_on_hand,
                quantity_reserved=entry.quantity_reserved,
                available_quantity=avail,
            )
        )
    total_available = total_on_hand - total_reserved
    if total_available <= 0:
        stock_status = "out_of_stock"
    elif total_available <= prod.reorder_level:
        stock_status = "low_stock"
    else:
        stock_status = "in_stock"
    out = ProductOut.model_validate(prod)
    out.category_name = prod.category.name if prod.category else None
    out.total_on_hand = total_on_hand
    out.total_reserved = total_reserved
    out.total_available = total_available
    out.low_stock = total_available <= prod.reorder_level
    out.stock_status = stock_status
    out.warehouse_breakdown = breakdown
    return out


# --- Categories ---
@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return list(db.scalars(select(Category).order_by(Category.name)))


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    if db.scalar(select(Category).where(Category.code == payload.code.upper())):
        raise HTTPException(status_code=400, detail="Category code already exists")
    cat = Category(
        code=payload.code.upper().strip(),
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(cat)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="category",
        entity_id=cat.id,
        summary=f"Created product category {cat.code} - {cat.name}",
    )
    db.commit()
    db.refresh(cat)
    return cat


# --- Warehouses & Storage Bins ---
def _serialize_warehouse(wh: Warehouse) -> WarehouseOut:
    total_units = 0
    stock_val = Decimal("0.00")
    for entry in wh.stock_entries:
        total_units += entry.quantity_on_hand
        if entry.product:
            stock_val += Decimal(entry.quantity_on_hand) * entry.product.cost_price
    out = WarehouseOut.model_validate(wh)
    out.total_units_stored = total_units
    out.stock_value = stock_val.quantize(Decimal("0.01"))
    out.bins = [StorageBinOut.model_validate(b) for b in wh.bins]
    return out


@router.get("/warehouses", response_model=list[WarehouseOut])
def list_warehouses(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    warehouses = list(
        db.scalars(
            select(Warehouse)
            .options(
                joinedload(Warehouse.bins),
                joinedload(Warehouse.stock_entries).joinedload(WarehouseStock.product),
            )
            .order_by(Warehouse.id)
        ).unique()
    )
    return [_serialize_warehouse(w) for w in warehouses]


@router.post("/warehouses", response_model=WarehouseOut, status_code=status.HTTP_201_CREATED)
def create_warehouse(
    payload: WarehouseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    if db.scalar(select(Warehouse).where(Warehouse.code == payload.code.upper())):
        raise HTTPException(status_code=400, detail="Warehouse code already exists")
    wh = Warehouse(
        code=payload.code.upper().strip(),
        name=payload.name.strip(),
        location=payload.location.strip(),
        address=payload.address.strip(),
        manager_name=payload.manager_name.strip(),
        phone=payload.phone.strip(),
        capacity_units=payload.capacity_units,
        is_active=payload.is_active,
    )
    db.add(wh)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="warehouse",
        entity_id=wh.id,
        summary=f"Created warehouse {wh.code} - {wh.name}",
    )
    db.commit()
    wh = db.scalar(
        select(Warehouse)
        .options(joinedload(Warehouse.bins), joinedload(Warehouse.stock_entries))
        .where(Warehouse.id == wh.id)
    )
    return _serialize_warehouse(wh)


@router.patch("/warehouses/{wh_id}", response_model=WarehouseOut)
def update_warehouse(
    wh_id: int,
    payload: WarehouseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    wh = db.get(Warehouse, wh_id)
    if wh is None:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(wh, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="warehouse",
        entity_id=wh.id,
        summary=f"Updated warehouse {wh.code} - {wh.name}",
    )
    db.commit()
    wh = db.scalar(
        select(Warehouse)
        .options(
            joinedload(Warehouse.bins),
            joinedload(Warehouse.stock_entries).joinedload(WarehouseStock.product),
        )
        .where(Warehouse.id == wh_id)
    )
    return _serialize_warehouse(wh)


@router.delete("/warehouses/{wh_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_warehouse(
    wh_id: int,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    wh = db.get(Warehouse, wh_id)
    if wh is None:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    referenced = (
        db.scalar(select(PurchaseOrder.id).where(PurchaseOrder.warehouse_id == wh_id).limit(1)) is not None
        or db.scalar(select(SalesOrder.id).where(SalesOrder.warehouse_id == wh_id).limit(1)) is not None
        or db.scalar(
            select(WarehouseTransfer.id)
            .where((WarehouseTransfer.from_warehouse_id == wh_id) | (WarehouseTransfer.to_warehouse_id == wh_id))
            .limit(1)
        )
        is not None
        or db.scalar(
            select(WarehouseStock.id)
            .where(
                WarehouseStock.warehouse_id == wh_id,
                (WarehouseStock.quantity_on_hand > 0) | (WarehouseStock.quantity_reserved > 0),
            )
            .limit(1)
        )
        is not None
    )
    if referenced and not force:
        raise HTTPException(
            status_code=400,
            detail="Warehouse is referenced by orders, transfers, or active stock; mark it inactive instead of deleting.",
        )
    if referenced and force:
        po_ids = select(PurchaseOrder.id).where(PurchaseOrder.warehouse_id == wh_id)
        so_ids = select(SalesOrder.id).where(SalesOrder.warehouse_id == wh_id)
        tr_ids = select(WarehouseTransfer.id).where(
            (WarehouseTransfer.from_warehouse_id == wh_id) | (WarehouseTransfer.to_warehouse_id == wh_id)
        )
        db.execute(delete(PurchaseOrderItem).where(PurchaseOrderItem.purchase_order_id.in_(po_ids)))
        db.execute(delete(PurchaseOrder).where(PurchaseOrder.warehouse_id == wh_id))
        db.execute(delete(SalesOrderItem).where(SalesOrderItem.sales_order_id.in_(so_ids)))
        db.execute(delete(SalesOrder).where(SalesOrder.warehouse_id == wh_id))
        db.execute(delete(WarehouseTransferItem).where(WarehouseTransferItem.transfer_id.in_(tr_ids)))
        db.execute(
            delete(WarehouseTransfer).where(
                (WarehouseTransfer.from_warehouse_id == wh_id) | (WarehouseTransfer.to_warehouse_id == wh_id)
            )
        )
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="warehouse",
        entity_id=wh.id,
        summary=f"Deleted warehouse {wh.code} - {wh.name}" + (" (forced permanent delete)" if referenced else ""),
    )
    db.delete(wh)
    db.commit()


@router.post("/warehouses/{wh_id}/bins", response_model=StorageBinOut, status_code=status.HTTP_201_CREATED)
def add_storage_bin(
    wh_id: int,
    payload: StorageBinCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    wh = db.get(Warehouse, wh_id)
    if wh is None:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    exists = db.scalar(
        select(StorageBin).where(
            StorageBin.warehouse_id == wh_id,
            StorageBin.bin_code == payload.bin_code.upper().strip(),
        )
    )
    if exists:
        raise HTTPException(status_code=400, detail="Bin code already exists in this warehouse")
    bin_obj = StorageBin(
        warehouse_id=wh_id,
        bin_code=payload.bin_code.upper().strip(),
        zone=payload.zone.strip(),
        aisle=payload.aisle.strip(),
        rack=payload.rack.strip(),
        shelf=payload.shelf.strip(),
        description=payload.description.strip(),
    )
    db.add(bin_obj)
    db.flush()
    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="storage_bin",
        entity_id=bin_obj.id,
        summary=f"Added storage bin {bin_obj.bin_code} to warehouse {wh.code}",
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj


@router.delete("/warehouses/{wh_id}/bins/{bin_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_storage_bin(
    wh_id: int,
    bin_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    bin_obj = db.scalar(select(StorageBin).where(StorageBin.id == bin_id, StorageBin.warehouse_id == wh_id))
    if bin_obj is None:
        raise HTTPException(status_code=404, detail="Storage bin not found")
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="storage_bin",
        entity_id=bin_obj.id,
        summary=f"Deleted storage bin {bin_obj.bin_code}",
    )
    db.delete(bin_obj)
    db.commit()


# --- Products ---
@router.get("/products", response_model=list[ProductOut])
def list_products(
    search: str | None = Query(default=None),
    category_id: int | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    stock_status: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = (
        select(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.warehouse),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.bin),
        )
        .order_by(Product.id)
    )
    if category_id is not None:
        stmt = stmt.where(Product.category_id == category_id)
    products = list(db.scalars(stmt).unique())

    serialized = [_serialize_product(p) for p in products]
    if search:
        q = search.strip().lower()
        serialized = [
            p for p in serialized
            if q in p.sku.lower() or q in p.name.lower() or q in p.barcode.lower()
        ]
    if low_stock_only:
        serialized = [p for p in serialized if p.low_stock]
    if stock_status in ("in_stock", "low_stock", "out_of_stock"):
        serialized = [p for p in serialized if p.stock_status == stock_status]
    return serialized


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    from uuid import uuid4

    sku = (payload.sku or "").strip().upper() or f"SKU-{uuid4().hex.upper()}"
    if db.scalar(select(Product).where(Product.sku == sku)):
        raise HTTPException(status_code=400, detail="SKU already exists")

    prod = Product(
        sku=sku,
        barcode=payload.barcode.strip(),
        name=payload.name.strip(),
        description=payload.description.strip(),
        category_id=payload.category_id,
        unit_of_measure=payload.unit_of_measure.strip(),
        units_per_case=payload.units_per_case,
        cost_price=payload.cost_price,
        wholesale_price=payload.wholesale_price,
        retail_price=payload.retail_price,
        tax_rate=payload.tax_rate,
        reorder_level=payload.reorder_level,
        reorder_quantity=payload.reorder_quantity,
        weight_kg=payload.weight_kg,
        image_url=payload.image_url.strip(),
        is_active=payload.is_active,
    )
    db.add(prod)
    db.flush()

    if payload.initial_warehouse_id and payload.initial_quantity > 0:
        wh = db.get(Warehouse, payload.initial_warehouse_id)
        if wh is None:
            raise HTTPException(status_code=404, detail="Initial warehouse not found")
        record_stock_movement(
            db,
            movement_type="receive",
            product_id=prod.id,
            warehouse_id=wh.id,
            bin_id=payload.initial_bin_id,
            quantity_change=payload.initial_quantity,
            unit_cost=prod.cost_price,
            reference_type="opening_balance",
            notes="Opening stock on SKU creation",
            user=current_user,
            mark_counted=True,
        )

    log_audit(
        db,
        user=current_user,
        action="CREATE",
        entity_type="product",
        entity_id=prod.id,
        summary=f"Created SKU {prod.sku} - {prod.name}",
    )
    db.commit()
    prod = db.scalar(
        select(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.warehouse),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.bin),
        )
        .where(Product.id == prod.id)
    )
    return _serialize_product(prod)


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    prod = db.get(Product, product_id)
    if prod is None:
        raise HTTPException(status_code=404, detail="Product not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(prod, field, value)
    log_audit(
        db,
        user=current_user,
        action="UPDATE",
        entity_type="product",
        entity_id=prod.id,
        summary=f"Updated product {prod.sku} - {prod.name}",
    )
    db.commit()
    prod = db.scalar(
        select(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.warehouse),
            joinedload(Product.stock_entries).joinedload(WarehouseStock.bin),
        )
        .where(Product.id == product_id)
    )
    return _serialize_product(prod)


@router.delete("/products/{product_id}")
def delete_product(
    product_id: int,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    prod = db.get(Product, product_id)
    if prod is None:
        raise HTTPException(status_code=404, detail="Product not found")
    referenced = (
        db.scalar(select(PurchaseOrderItem.id).where(PurchaseOrderItem.product_id == product_id).limit(1)) is not None
        or db.scalar(select(SalesOrderItem.id).where(SalesOrderItem.product_id == product_id).limit(1)) is not None
        or db.scalar(select(WarehouseTransferItem.id).where(WarehouseTransferItem.product_id == product_id).limit(1)) is not None
    )
    if referenced and not force:
        if prod.is_active:
            prod.is_active = False
            log_audit(
                db,
                user=current_user,
                action="UPDATE",
                entity_type="product",
                entity_id=prod.id,
                summary=f"Deactivated product {prod.sku} - {prod.name} (referenced by orders or transfers)",
            )
            db.commit()
        return {"status": "deactivated", "id": prod.id, "sku": prod.sku, "name": prod.name}
    if referenced and force:
        db.execute(delete(PurchaseOrderItem).where(PurchaseOrderItem.product_id == product_id))
        db.execute(delete(SalesOrderItem).where(SalesOrderItem.product_id == product_id))
        db.execute(delete(WarehouseTransferItem).where(WarehouseTransferItem.product_id == product_id))
    log_audit(
        db,
        user=current_user,
        action="DELETE",
        entity_type="product",
        entity_id=prod.id,
        summary=f"Deleted SKU {prod.sku} - {prod.name}" + (" (forced permanent delete)" if referenced else ""),
    )
    db.delete(prod)
    db.commit()
    return {"status": "deleted", "id": prod.id, "sku": prod.sku, "name": prod.name}


# --- Stock Adjustments (Physical Counts with Manager Approval), Stock Out & Returns ---
def _serialize_adjustment(adj: StockAdjustment) -> StockAdjustmentOut:
    return StockAdjustmentOut(
        id=adj.id,
        adjustment_number=adj.adjustment_number,
        product_id=adj.product_id,
        product_sku=adj.product.sku if adj.product else "",
        product_name=adj.product.name if adj.product else "",
        warehouse_id=adj.warehouse_id,
        warehouse_name=adj.warehouse.name if adj.warehouse else "",
        bin_id=adj.bin_id,
        expected_qty=adj.expected_qty,
        counted_qty=adj.counted_qty,
        quantity_change=adj.quantity_change,
        reason=adj.reason,
        notes=adj.notes,
        status=adj.status,
        requested_by_username=adj.requested_by.username if adj.requested_by else "system",
        reviewed_by_username=adj.reviewed_by.username if adj.reviewed_by else None,
        review_notes=adj.review_notes,
        reviewed_at=adj.reviewed_at,
        created_at=adj.created_at,
    )


def _serialize_return(ret: StockReturn) -> StockReturnOut:
    return StockReturnOut(
        id=ret.id,
        return_number=ret.return_number,
        sales_order_id=ret.sales_order_id,
        sales_order_number=ret.sales_order.order_number if ret.sales_order else None,
        product_id=ret.product_id,
        product_sku=ret.product.sku if ret.product else "",
        product_name=ret.product.name if ret.product else "",
        warehouse_id=ret.warehouse_id,
        warehouse_name=ret.warehouse.name if ret.warehouse else "",
        quantity_resellable=ret.quantity_resellable,
        quantity_damaged=ret.quantity_damaged,
        reason=ret.reason,
        notes=ret.notes,
        username=ret.created_by.username if ret.created_by else "system",
        created_at=ret.created_at,
    )


@router.get("/inventory/adjustments", response_model=list[StockAdjustmentOut])
def list_stock_adjustments(
    adj_status: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(StockAdjustment)
        .options(
            joinedload(StockAdjustment.product),
            joinedload(StockAdjustment.warehouse),
            joinedload(StockAdjustment.requested_by),
            joinedload(StockAdjustment.reviewed_by),
        )
        .order_by(StockAdjustment.created_at.desc(), StockAdjustment.id.desc())
    )
    if adj_status in ("pending", "approved", "rejected"):
        stmt = stmt.where(StockAdjustment.status == adj_status)
    if current_user.role == "staff":
        stmt = stmt.where(StockAdjustment.requested_by_user_id == current_user.id)
    rows = list(db.scalars(stmt))
    return [_serialize_adjustment(r) for r in rows]


@router.post("/inventory/adjust", status_code=status.HTTP_200_OK)
def adjust_stock(
    payload: StockAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    prod = db.get(Product, payload.product_id)
    wh = db.get(Warehouse, payload.warehouse_id)
    if prod is None or wh is None:
        raise HTTPException(status_code=404, detail="Product or warehouse not found")

    existing_stock = db.scalar(
        select(WarehouseStock).where(
            WarehouseStock.warehouse_id == wh.id,
            WarehouseStock.product_id == prod.id,
        )
    )
    expected_qty = existing_stock.quantity_on_hand if existing_stock else 0

    if payload.counted_qty is not None:
        counted_qty = payload.counted_qty
        qty_change = counted_qty - expected_qty
    elif payload.quantity_change is not None:
        qty_change = payload.quantity_change
        counted_qty = expected_qty + qty_change
    else:
        raise HTTPException(status_code=400, detail="Provide either counted_qty or quantity_change")

    if qty_change == 0:
        raise HTTPException(status_code=400, detail="No stock difference to record (counted matches system)")
    if counted_qty < 0:
        raise HTTPException(status_code=400, detail="Resulting stock quantity cannot be negative")

    is_manager = current_user.role in ("admin", "manager")
    needs_approval = (not is_manager) or payload.require_approval
    adj_num = next_sequence_code(db, StockAdjustment, "adjustment_number", "ADJ")

    adj = StockAdjustment(
        adjustment_number=adj_num,
        product_id=prod.id,
        warehouse_id=wh.id,
        bin_id=payload.bin_id,
        expected_qty=expected_qty,
        counted_qty=counted_qty,
        quantity_change=qty_change,
        reason=payload.reason,
        notes=payload.notes.strip(),
        status="pending" if needs_approval else "approved",
        requested_by_user_id=current_user.id,
        reviewed_by_user_id=None if needs_approval else current_user.id,
        review_notes="" if needs_approval else "Approved directly on submission",
        reviewed_at=None if needs_approval else datetime.now(timezone.utc),
    )
    db.add(adj)
    db.flush()

    if needs_approval:
        log_audit(
            db,
            user=current_user,
            action="STOCK_ADJUST_REQUEST",
            entity_type="stock_adjustment",
            entity_id=adj.id,
            summary=(
                f"Requested count adjustment {adj_num} for {prod.sku} in {wh.code}: "
                f"{expected_qty} -> {counted_qty} ({qty_change:+d}, reason={payload.reason})"
            ),
        )
        db.commit()
        return {
            "adjustment_id": adj.id,
            "adjustment_number": adj.adjustment_number,
            "status": "pending",
            "product_id": prod.id,
            "warehouse_id": wh.id,
            "expected_qty": expected_qty,
            "counted_qty": counted_qty,
            "quantity_change": qty_change,
            "quantity_on_hand": expected_qty,
            "message": "Submitted for manager approval before stock updates.",
        }

    try:
        stock = record_stock_movement(
            db,
            movement_type=payload.movement_type,
            product_id=prod.id,
            warehouse_id=wh.id,
            bin_id=payload.bin_id,
            quantity_change=qty_change,
            unit_cost=prod.cost_price,
            reference_type="stock_adjustment",
            reference_id=adj.id,
            reason=payload.reason,
            notes=payload.notes.strip() or f"Count adjustment {adj_num} ({payload.reason.replace('_', ' ')})",
            user=current_user,
            mark_counted=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if stock.quantity_on_hand < stock.quantity_reserved:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot reduce on-hand below reserved quantity ({stock.quantity_reserved})",
        )

    log_audit(
        db,
        user=current_user,
        action="STOCK_ADJUST",
        entity_type="warehouse_stock",
        entity_id=f"{wh.code}:{prod.sku}",
        summary=(
            f"Adjusted {prod.sku} in {wh.code} by {qty_change:+d} "
            f"(new balance: {stock.quantity_on_hand}, reason={payload.reason})"
        ),
    )
    db.commit()
    return {
        "adjustment_id": adj.id,
        "adjustment_number": adj.adjustment_number,
        "status": "approved",
        "product_id": prod.id,
        "warehouse_id": wh.id,
        "expected_qty": expected_qty,
        "counted_qty": counted_qty,
        "quantity_change": qty_change,
        "quantity_on_hand": stock.quantity_on_hand,
        "quantity_reserved": stock.quantity_reserved,
        "message": "Stock count adjustment approved and applied.",
    }


@router.post("/inventory/adjustments/{adj_id}/review", response_model=StockAdjustmentOut)
def review_stock_adjustment(
    adj_id: int,
    payload: StockAdjustmentReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    adj = db.scalar(
        select(StockAdjustment)
        .options(
            joinedload(StockAdjustment.product),
            joinedload(StockAdjustment.warehouse),
            joinedload(StockAdjustment.requested_by),
            joinedload(StockAdjustment.reviewed_by),
        )
        .where(StockAdjustment.id == adj_id)
    )
    if adj is None:
        raise HTTPException(status_code=404, detail="Adjustment request not found")
    if adj.status != "pending":
        raise HTTPException(status_code=400, detail=f"Adjustment request is already {adj.status}")

    now = datetime.now(timezone.utc)
    if payload.decision == "reject":
        adj.status = "rejected"
        adj.reviewed_by_user_id = current_user.id
        adj.review_notes = payload.review_notes.strip()
        adj.reviewed_at = now
        log_audit(
            db,
            user=current_user,
            action="STOCK_ADJUST_REJECT",
            entity_type="stock_adjustment",
            entity_id=adj.id,
            summary=f"Rejected adjustment {adj.adjustment_number} for {adj.product.sku}",
        )
        db.commit()
        db.refresh(adj)
        return _serialize_adjustment(adj)

    # Approve and apply the difference atomically
    stock = db.scalar(
        select(WarehouseStock).where(
            WarehouseStock.warehouse_id == adj.warehouse_id,
            WarehouseStock.product_id == adj.product_id,
        )
    )
    current_on_hand = stock.quantity_on_hand if stock else 0
    delta = adj.counted_qty - current_on_hand
    if delta == 0:
        adj.status = "approved"
        adj.reviewed_by_user_id = current_user.id
        adj.review_notes = payload.review_notes.strip() or "No change needed; stock already matched count"
        adj.reviewed_at = now
        db.commit()
        db.refresh(adj)
        return _serialize_adjustment(adj)

    try:
        updated_stock = record_stock_movement(
            db,
            movement_type="adjustment",
            product_id=adj.product_id,
            warehouse_id=adj.warehouse_id,
            bin_id=adj.bin_id,
            quantity_change=delta,
            unit_cost=adj.product.cost_price if adj.product else Decimal("0.00"),
            reference_type="stock_adjustment",
            reference_id=adj.id,
            reason=adj.reason,
            notes=adj.notes or f"Approved count {adj.adjustment_number} ({adj.reason.replace('_', ' ')})",
            user=current_user,
            mark_counted=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if updated_stock.quantity_on_hand < updated_stock.quantity_reserved:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot reduce on-hand below reserved quantity ({updated_stock.quantity_reserved})",
        )

    adj.status = "approved"
    adj.quantity_change = delta
    adj.reviewed_by_user_id = current_user.id
    adj.review_notes = payload.review_notes.strip()
    adj.reviewed_at = now
    log_audit(
        db,
        user=current_user,
        action="STOCK_ADJUST_APPROVE",
        entity_type="stock_adjustment",
        entity_id=adj.id,
        summary=(
            f"Approved adjustment {adj.adjustment_number} for {adj.product.sku} in "
            f"{adj.warehouse.code}: {current_on_hand} -> {updated_stock.quantity_on_hand} ({delta:+d})"
        ),
    )
    db.commit()
    db.refresh(adj)
    return _serialize_adjustment(adj)


@router.post("/inventory/stock-out", status_code=status.HTTP_200_OK)
def record_stock_out(
    payload: StockOutRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    prod = db.get(Product, payload.product_id)
    wh = db.get(Warehouse, payload.warehouse_id)
    if prod is None or wh is None:
        raise HTTPException(status_code=404, detail="Product or warehouse not found")

    stock = db.scalar(
        select(WarehouseStock).where(
            WarehouseStock.warehouse_id == wh.id,
            WarehouseStock.product_id == prod.id,
        )
    )
    avail = (stock.quantity_on_hand - stock.quantity_reserved) if stock else 0
    if avail < payload.quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient available stock for {prod.sku} in {wh.code} (available={avail}, requested={payload.quantity})",
        )

    movement_type = "internal_use" if payload.movement_type == "internal_use" else "dispatch"
    if payload.movement_type == "damaged":
        movement_type = "adjustment"

    updated_stock = record_stock_movement(
        db,
        movement_type=movement_type,
        product_id=prod.id,
        warehouse_id=wh.id,
        quantity_change=-payload.quantity,
        damaged_quantity=payload.quantity if payload.movement_type == "damaged" else 0,
        unit_cost=prod.cost_price,
        reference_type=payload.movement_type,
        reason=payload.reason or payload.movement_type,
        notes=payload.notes.strip() or f"{payload.movement_type.replace('_', ' ').title()} ({payload.quantity} units)",
        user=current_user,
    )
    log_audit(
        db,
        user=current_user,
        action="STOCK_OUT",
        entity_type="warehouse_stock",
        entity_id=f"{wh.code}:{prod.sku}",
        summary=f"Recorded {payload.movement_type} of {payload.quantity} units for {prod.sku} from {wh.code}",
    )
    db.commit()
    return {
        "product_id": prod.id,
        "warehouse_id": wh.id,
        "quantity_on_hand": updated_stock.quantity_on_hand,
        "quantity_reserved": updated_stock.quantity_reserved,
    }


@router.get("/inventory/returns", response_model=list[StockReturnOut])
def list_stock_returns(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    rows = list(
        db.scalars(
            select(StockReturn)
            .options(
                joinedload(StockReturn.sales_order),
                joinedload(StockReturn.product),
                joinedload(StockReturn.warehouse),
                joinedload(StockReturn.created_by),
            )
            .order_by(StockReturn.created_at.desc(), StockReturn.id.desc())
        )
    )
    return [_serialize_return(r) for r in rows]


@router.post("/inventory/returns", response_model=StockReturnOut, status_code=status.HTTP_201_CREATED)
def record_stock_return(
    payload: StockReturnCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.quantity_resellable == 0 and payload.quantity_damaged == 0:
        raise HTTPException(
            status_code=400,
            detail="Enter at least 1 resellable or damaged returned unit",
        )
    prod = db.get(Product, payload.product_id)
    wh = db.get(Warehouse, payload.warehouse_id)
    if prod is None or wh is None:
        raise HTTPException(status_code=404, detail="Product or warehouse not found")
    so = db.get(SalesOrder, payload.sales_order_id) if payload.sales_order_id else None
    if payload.sales_order_id and so is None:
        raise HTTPException(status_code=404, detail="Sales order not found")

    ret_num = next_sequence_code(db, StockReturn, "return_number", "RET")
    ret = StockReturn(
        return_number=ret_num,
        sales_order_id=so.id if so else None,
        product_id=prod.id,
        warehouse_id=wh.id,
        quantity_resellable=payload.quantity_resellable,
        quantity_damaged=payload.quantity_damaged,
        reason=payload.reason.strip() or "customer_return",
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
    )
    db.add(ret)
    db.flush()

    so_label = f" ({so.order_number})" if so else ""
    if payload.quantity_resellable > 0:
        record_stock_movement(
            db,
            movement_type="return",
            product_id=prod.id,
            warehouse_id=wh.id,
            quantity_change=payload.quantity_resellable,
            unit_cost=prod.cost_price,
            reference_type="stock_return",
            reference_id=ret.id,
            reason="customer_return_resell",
            notes=payload.notes.strip() or f"Return {ret_num}{so_label} — good to resell",
            user=current_user,
        )

    if payload.quantity_damaged > 0:
        stock = db.scalar(
            select(WarehouseStock).where(
                WarehouseStock.warehouse_id == wh.id,
                WarehouseStock.product_id == prod.id,
            )
        )
        balance_now = stock.quantity_on_hand if stock else 0
        db.add(
            StockMovement(
                movement_type="return_discard",
                product_id=prod.id,
                warehouse_id=wh.id,
                reference_type="stock_return",
                reference_id=ret.id,
                quantity_change=0,
                damaged_quantity=payload.quantity_damaged,
                balance_after=balance_now,
                unit_cost=prod.cost_price,
                reason="customer_return_damaged",
                notes=payload.notes.strip() or f"Return {ret_num}{so_label} — damaged / discarded (not restocked)",
                created_by_user_id=current_user.id,
            )
        )

    log_audit(
        db,
        user=current_user,
        action="STOCK_RETURN",
        entity_type="stock_return",
        entity_id=ret.id,
        summary=(
            f"Recorded return {ret_num} for {prod.sku} in {wh.code}: "
            f"{payload.quantity_resellable} resellable, {payload.quantity_damaged} damaged/discarded"
        ),
    )
    db.commit()
    ret = db.scalar(
        select(StockReturn)
        .options(
            joinedload(StockReturn.sales_order),
            joinedload(StockReturn.product),
            joinedload(StockReturn.warehouse),
            joinedload(StockReturn.created_by),
        )
        .where(StockReturn.id == ret.id)
    )
    return _serialize_return(ret)


@router.get("/stock-movements", response_model=list[StockMovementOut])
def list_stock_movements(
    product_id: int | None = Query(default=None),
    warehouse_id: int | None = Query(default=None),
    limit: int = Query(default=100, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = (
        select(StockMovement)
        .options(
            joinedload(StockMovement.product),
            joinedload(StockMovement.warehouse),
            joinedload(StockMovement.created_by),
        )
        .order_by(StockMovement.created_at.desc(), StockMovement.id.desc())
        .limit(limit)
    )
    if product_id is not None:
        stmt = stmt.where(StockMovement.product_id == product_id)
    if warehouse_id is not None:
        stmt = stmt.where(StockMovement.warehouse_id == warehouse_id)

    rows = list(db.scalars(stmt))
    return [
        StockMovementOut(
            id=r.id,
            movement_type=r.movement_type,
            product_id=r.product_id,
            product_sku=r.product.sku if r.product else "",
            product_name=r.product.name if r.product else "",
            warehouse_id=r.warehouse_id,
            warehouse_name=r.warehouse.name if r.warehouse else "",
            reference_type=r.reference_type,
            reference_id=r.reference_id,
            quantity_change=r.quantity_change,
            damaged_quantity=r.damaged_quantity,
            balance_after=r.balance_after,
            unit_cost=r.unit_cost,
            reason=r.reason,
            notes=r.notes,
            username=r.created_by.username if r.created_by else "system",
            created_at=r.created_at,
        )
        for r in rows
    ]


# --- Warehouse Transfers ---
def _serialize_transfer(tr: WarehouseTransfer) -> WarehouseTransferOut:
    return WarehouseTransferOut(
        id=tr.id,
        transfer_number=tr.transfer_number,
        from_warehouse_id=tr.from_warehouse_id,
        from_warehouse_name=tr.from_warehouse.name if tr.from_warehouse else "",
        to_warehouse_id=tr.to_warehouse_id,
        to_warehouse_name=tr.to_warehouse.name if tr.to_warehouse else "",
        status=tr.status,
        notes=tr.notes,
        completed_at=tr.completed_at,
        created_at=tr.created_at,
        items=[
            TransferItemOut(
                id=i.id,
                product_id=i.product_id,
                product_sku=i.product.sku if i.product else "",
                product_name=i.product.name if i.product else "",
                quantity=i.quantity,
            )
            for i in tr.items
        ],
    )


@router.get("/transfers", response_model=list[WarehouseTransferOut])
def list_transfers(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    rows = list(
        db.scalars(
            select(WarehouseTransfer)
            .options(
                joinedload(WarehouseTransfer.from_warehouse),
                joinedload(WarehouseTransfer.to_warehouse),
                joinedload(WarehouseTransfer.items).joinedload(WarehouseTransferItem.product),
            )
            .order_by(WarehouseTransfer.created_at.desc(), WarehouseTransfer.id.desc())
        ).unique()
    )
    return [_serialize_transfer(r) for r in rows]


@router.post("/transfers", response_model=WarehouseTransferOut, status_code=status.HTTP_201_CREATED)
def create_transfer(
    payload: WarehouseTransferCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.from_warehouse_id == payload.to_warehouse_id:
        raise HTTPException(status_code=400, detail="Source and destination warehouses must differ")
    from_wh = db.get(Warehouse, payload.from_warehouse_id)
    to_wh = db.get(Warehouse, payload.to_warehouse_id)
    if from_wh is None or to_wh is None:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    tr_num = next_sequence_code(db, WarehouseTransfer, "transfer_number", "TRF")
    tr = WarehouseTransfer(
        transfer_number=tr_num,
        from_warehouse_id=from_wh.id,
        to_warehouse_id=to_wh.id,
        status="completed" if payload.complete_immediately else "in_transit",
        notes=payload.notes.strip(),
        created_by_user_id=current_user.id,
        completed_at=datetime.now(timezone.utc) if payload.complete_immediately else None,
    )
    db.add(tr)
    db.flush()

    for item in payload.items:
        prod = db.get(Product, item.product_id)
        if prod is None:
            raise HTTPException(status_code=404, detail=f"Product #{item.product_id} not found")
        src_stock = db.scalar(
            select(WarehouseStock).where(
                WarehouseStock.warehouse_id == from_wh.id,
                WarehouseStock.product_id == prod.id,
            )
        )
        avail = (src_stock.quantity_on_hand - src_stock.quantity_reserved) if src_stock else 0
        if avail < item.quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient available stock for {prod.sku} in {from_wh.code}: available {avail}, requested {item.quantity}",
            )
        db.add(WarehouseTransferItem(transfer_id=tr.id, product_id=prod.id, quantity=item.quantity))

        # Deduct from source warehouse immediately when dispatched
        record_stock_movement(
            db,
            movement_type="transfer_out",
            product_id=prod.id,
            warehouse_id=from_wh.id,
            quantity_change=-item.quantity,
            unit_cost=prod.cost_price,
            reference_type="transfer",
            reference_id=tr.id,
            notes=f"Transfer {tr_num} out to {to_wh.code}",
            user=current_user,
        )
        if payload.complete_immediately:
            record_stock_movement(
                db,
                movement_type="transfer_in",
                product_id=prod.id,
                warehouse_id=to_wh.id,
                quantity_change=item.quantity,
                unit_cost=prod.cost_price,
                reference_type="transfer",
                reference_id=tr.id,
                notes=f"Transfer {tr_num} received from {from_wh.code}",
                user=current_user,
            )

    log_audit(
        db,
        user=current_user,
        action="TRANSFER",
        entity_type="warehouse_transfer",
        entity_id=tr.id,
        summary=f"Created transfer {tr_num} from {from_wh.code} to {to_wh.code} ({tr.status})",
    )
    db.commit()
    tr = db.scalar(
        select(WarehouseTransfer)
        .options(
            joinedload(WarehouseTransfer.from_warehouse),
            joinedload(WarehouseTransfer.to_warehouse),
            joinedload(WarehouseTransfer.items).joinedload(WarehouseTransferItem.product),
        )
        .where(WarehouseTransfer.id == tr.id)
    )
    return _serialize_transfer(tr)


@router.post("/transfers/{transfer_id}/complete", response_model=WarehouseTransferOut)
def complete_transfer(
    transfer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tr = db.scalar(
        select(WarehouseTransfer)
        .options(
            joinedload(WarehouseTransfer.from_warehouse),
            joinedload(WarehouseTransfer.to_warehouse),
            joinedload(WarehouseTransfer.items).joinedload(WarehouseTransferItem.product),
        )
        .where(WarehouseTransfer.id == transfer_id)
    )
    if tr is None:
        raise HTTPException(status_code=404, detail="Transfer not found")
    if tr.status != "in_transit":
        raise HTTPException(status_code=400, detail=f"Transfer is already {tr.status}")

    for item in tr.items:
        record_stock_movement(
            db,
            movement_type="transfer_in",
            product_id=item.product_id,
            warehouse_id=tr.to_warehouse_id,
            quantity_change=item.quantity,
            unit_cost=item.product.cost_price if item.product else Decimal("0.00"),
            reference_type="transfer",
            reference_id=tr.id,
            notes=f"Transfer {tr.transfer_number} received at {tr.to_warehouse.code}",
            user=current_user,
        )
    tr.status = "completed"
    tr.completed_at = datetime.now(timezone.utc)

    log_audit(
        db,
        user=current_user,
        action="TRANSFER",
        entity_type="warehouse_transfer",
        entity_id=tr.id,
        summary=f"Completed receipt of transfer {tr.transfer_number} at {tr.to_warehouse.code}",
    )
    db.commit()
    db.refresh(tr)
    return _serialize_transfer(tr)
