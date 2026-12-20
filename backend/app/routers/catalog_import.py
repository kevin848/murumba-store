import re
from uuid import uuid4

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Category, Product, User, Warehouse
from app.schemas import ProductImportRequest, ProductImportResult
from app.security import require_roles
from app.services import log_audit, record_stock_movement

router = APIRouter(prefix="/api", tags=["Product Catalog Import"])

UPDATABLE_FIELDS = (
    "barcode", "unit_of_measure", "units_per_case", "cost_price", "wholesale_price",
    "retail_price", "tax_rate", "reorder_level", "reorder_quantity",
)


def _resolve_category(db: Session, label: str, cache: dict[str, Category]) -> Category | None:
    key = label.strip().lower()
    if not key:
        return None
    if key in cache:
        return cache[key]
    cat = db.scalar(select(Category).where(or_lower(Category.name, key) | or_lower(Category.code, key)))
    if cat is None:
        base = re.sub(r"[^A-Z0-9]", "", label.upper())[:12] or "CAT"
        code, n = base, 1
        while db.scalar(select(Category.id).where(Category.code == code)):
            n += 1
            code = f"{base[:10]}{n}"
        cat = Category(code=code, name=label.strip()[:120], description="Created by product import")
        db.add(cat)
        db.flush()
    cache[key] = cat
    return cat


def or_lower(column, value: str):
    return func.lower(column) == value


@router.post("/products/import", response_model=ProductImportResult)
def import_products(
    payload: ProductImportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "manager")),
):
    created = updated = skipped = 0
    errors: list[dict] = []
    cat_cache: dict[str, Category] = {}
    warehouses = {w.code.upper(): w for w in db.scalars(select(Warehouse))}
    seen: set[str] = set()

    for idx, row in enumerate(payload.rows, start=1):
        sku = row.sku.strip().upper()
        if sku and sku in seen:
            errors.append({"row": idx, "sku": sku, "error": "Duplicate SKU in file"})
            continue
        if sku:
            seen.add(sku)
        wh = None
        if row.opening_quantity:
            wh = warehouses.get(row.warehouse_code.strip().upper())
            if wh is None:
                errors.append({"row": idx, "sku": sku, "error": f"Unknown warehouse code '{row.warehouse_code}' for opening stock"})
                continue

        existing = db.scalar(select(Product).where(Product.sku == sku)) if sku else None
        if existing is not None:
            if not payload.update_existing:
                skipped += 1
                continue
            if row.name.strip():
                existing.name = row.name.strip()[:200]
            for field in UPDATABLE_FIELDS:
                value = getattr(row, field)
                if value is None or (isinstance(value, str) and not value.strip()):
                    continue
                setattr(existing, field, value.strip() if isinstance(value, str) else value)
            if row.category.strip():
                existing.category_id = _resolve_category(db, row.category, cat_cache).id
            updated += 1
            continue

        if not row.name.strip():
            errors.append({"row": idx, "sku": sku, "error": "Product name is required for new products"})
            continue
        cat = _resolve_category(db, row.category, cat_cache)
        prod = Product(
            sku=sku or f"SKU-{uuid4().hex[:10].upper()}",
            barcode=row.barcode.strip(),
            name=row.name.strip()[:200],
            category_id=cat.id if cat else None,
            unit_of_measure=row.unit_of_measure.strip() or "pcs",
            units_per_case=row.units_per_case or 1,
            cost_price=row.cost_price or 0,
            wholesale_price=row.wholesale_price or 0,
            retail_price=row.retail_price or 0,
            tax_rate=row.tax_rate or 0,
            reorder_level=row.reorder_level if row.reorder_level is not None else 10,
            reorder_quantity=row.reorder_quantity if row.reorder_quantity is not None else 50,
        )
        db.add(prod)
        db.flush()
        if wh is not None and row.opening_quantity:
            record_stock_movement(
                db,
                movement_type="adjustment",
                product_id=prod.id,
                warehouse_id=wh.id,
                quantity_change=row.opening_quantity,
                unit_cost=prod.cost_price,
                reference_type="product_import",
                notes="Opening stock from product import",
                user=current_user,
            )
        created += 1

    log_audit(
        db,
        user=current_user,
        action="IMPORT",
        entity_type="product",
        summary=f"Product import: {created} created, {updated} updated, {skipped} skipped, {len(errors)} errors",
    )
    db.commit()
    return ProductImportResult(created=created, updated=updated, skipped=skipped, errors=errors)
