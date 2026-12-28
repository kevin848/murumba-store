from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Category,
    CompanyProfile,
    Customer,
    Department,
    Employee,
    Expense,
    Product,
    PurchaseOrder,
    PurchaseOrderItem,
    SalesOrder,
    SalesOrderItem,
    StorageBin,
    Supplier,
    User,
    Warehouse,
    WarehouseTransfer,
    WarehouseTransferItem,
)
from app.security import hash_password
from app.services import log_audit, record_stock_movement


def seed_database(db: Session) -> bool:
    """Populate initial wholesale/distribution data if users table is empty. Returns True if seeded."""
    existing_user = db.scalar(select(User.id).limit(1))
    if existing_user is not None:
        return False

    # 1. Company Profile
    company = CompanyProfile(
        id=1,
        name="Murumba's Company Ltd",
        legal_name="Murumba's Company Limited",
        tax_id="TIN-904821-WH",
        email="operations@murumbawholesale.com",
        phone="+1 (555) 234-8900",
        address="450 Distribution Parkway, Suite 200, Commerce City, TX 75201",
        currency="USD",
        fiscal_year_start="January",
        default_tax_rate=Decimal("8.00"),
    )
    db.add(company)

    # 2. Departments
    dept_ops = Department(code="OPS", name="Operations & Logistics", description="Fleet, dispatch, and fulfillment coordination", budget=Decimal("45000.00"))
    dept_wh = Department(code="WH", name="Warehouse & Inventory", description="Receiving, storage, cycle counts, and picking", budget=Decimal("62000.00"))
    dept_sales = Department(code="SALES", name="Wholesale Sales", description="B2B distributor accounts and bulk orders", budget=Decimal("38000.00"))
    dept_fin = Department(code="FIN", name="Finance & Procurement", description="Vendor payables, invoicing, and expense control", budget=Decimal("30000.00"))
    db.add_all([dept_ops, dept_wh, dept_sales, dept_fin])
    db.flush()

    # 3. Employees
    today = date.today()
    emp1 = Employee(
        employee_code="EMP-0001",
        full_name="Grace Murumba",
        email="grace.murumba@murumbawholesale.com",
        phone="+1 (555) 234-8901",
        department_id=dept_ops.id,
        job_title="Operations Director",
        hire_date=today - timedelta(days=900),
        salary=Decimal("8500.00"),
        status="active",
        address="120 Oakridge Ave, Commerce City",
        emergency_contact="Daniel Murumba (+1 555-801-1102)",
    )
    emp2 = Employee(
        employee_code="EMP-0002",
        full_name="Marcus Vance",
        email="marcus.vance@murumbawholesale.com",
        phone="+1 (555) 234-8902",
        department_id=dept_wh.id,
        job_title="Inventory & Supply Chain Manager",
        hire_date=today - timedelta(days=620),
        salary=Decimal("6400.00"),
        status="active",
        address="88 Riverbend Rd, Commerce City",
        emergency_contact="Elena Vance (+1 555-801-2244)",
    )
    emp3 = Employee(
        employee_code="EMP-0003",
        full_name="Lydia Chen",
        email="lydia.chen@murumbawholesale.com",
        phone="+1 (555) 234-8903",
        department_id=dept_wh.id,
        job_title="Senior Warehouse Associate",
        hire_date=today - timedelta(days=340),
        salary=Decimal("4100.00"),
        status="active",
        address="310 Pine St, Commerce City",
        emergency_contact="Kevin Chen (+1 555-801-3398)",
    )
    emp4 = Employee(
        employee_code="EMP-0004",
        full_name="Samuel Okafor",
        email="samuel.okafor@murumbawholesale.com",
        phone="+1 (555) 234-8904",
        department_id=dept_sales.id,
        job_title="Key Accounts Executive",
        hire_date=today - timedelta(days=410),
        salary=Decimal("5200.00"),
        status="active",
        address="42 Market Blvd, Commerce City",
        emergency_contact="Nadia Okafor (+1 555-801-4451)",
    )
    emp5 = Employee(
        employee_code="EMP-0005",
        full_name="Hannah Brooks",
        email="hannah.brooks@murumbawholesale.com",
        phone="+1 (555) 234-8905",
        department_id=dept_fin.id,
        job_title="Accounts & Procurement Officer",
        hire_date=today - timedelta(days=500),
        salary=Decimal("5600.00"),
        status="active",
        address="77 Cedar Ct, Commerce City",
        emergency_contact="Paul Brooks (+1 555-801-7760)",
    )
    db.add_all([emp1, emp2, emp3, emp4, emp5])
    db.flush()

    # 4. System Users (Admin, Manager, Staff)
    admin_user = User(
        employee_id=emp1.id,
        username="admin",
        email="admin@murumbawholesale.com",
        full_name="Grace Murumba",
        password_hash=hash_password("admin123"),
        role="admin",
        is_active=True,
    )
    manager_user = User(
        employee_id=emp2.id,
        username="manager",
        email="manager@murumbawholesale.com",
        full_name="Marcus Vance",
        password_hash=hash_password("manager123"),
        role="manager",
        is_active=True,
    )
    staff_user = User(
        employee_id=emp3.id,
        username="staff",
        email="staff@murumbawholesale.com",
        full_name="Lydia Chen",
        password_hash=hash_password("staff123"),
        role="staff",
        is_active=True,
    )
    db.add_all([admin_user, manager_user, staff_user])
    db.flush()

    # 5. Warehouses & Bins
    wh_central = Warehouse(
        code="WH-CEN",
        name="Central Hub Warehouse",
        location="Commerce City, TX",
        address="450 Distribution Parkway, Commerce City, TX 75201",
        manager_name="Marcus Vance",
        phone="+1 (555) 234-8910",
        capacity_units=25000,
        is_active=True,
    )
    wh_north = Warehouse(
        code="WH-NTH",
        name="North Regional Depot",
        location="Denver, CO",
        address="1900 Freight Corridor, Denver, CO 80216",
        manager_name="Devon Patel",
        phone="+1 (555) 390-4411",
        capacity_units=15000,
        is_active=True,
    )
    wh_south = Warehouse(
        code="WH-STH",
        name="South Port Fulfillment",
        location="Houston, TX",
        address="820 Harbor Logistics Blvd, Houston, TX 77012",
        manager_name="Carlos Mendez",
        phone="+1 (555) 482-7720",
        capacity_units=18000,
        is_active=True,
    )
    db.add_all([wh_central, wh_north, wh_south])
    db.flush()

    bins_data = [
        StorageBin(warehouse_id=wh_central.id, bin_code="A-01-01", zone="Bulk Pallet", aisle="A1", rack="R01", shelf="S1", description="Beverage & heavy pallet zone"),
        StorageBin(warehouse_id=wh_central.id, bin_code="A-02-03", zone="Bulk Pallet", aisle="A2", rack="R02", shelf="S3", description="Dry goods & packaged staples"),
        StorageBin(warehouse_id=wh_central.id, bin_code="B-01-02", zone="Fast Pick", aisle="B1", rack="R01", shelf="S2", description="Cleaning & janitorial supplies"),
        StorageBin(warehouse_id=wh_central.id, bin_code="C-01-01", zone="Secure Cage", aisle="C1", rack="R01", shelf="S1", description="Commercial electronics & hardware"),
        StorageBin(warehouse_id=wh_north.id, bin_code="N-01-01", zone="Main Rack", aisle="N1", rack="R01", shelf="S1", description="Northern regional fast movers"),
        StorageBin(warehouse_id=wh_south.id, bin_code="S-01-01", zone="Port Staging", aisle="S1", rack="R01", shelf="S1", description="Import staging & bulk cases"),
    ]
    db.add_all(bins_data)
    db.flush()

    # 6. Categories & Wholesale Products
    cat_bev = Category(code="BEV", name="Beverages & Bottled Water", description="Cases and pallets of wholesale beverages")
    cat_dry = Category(code="DRY", name="Dry Goods & Pantry", description="Bulk grains, oils, and shelf-stable foods")
    cat_pkg = Category(code="PKG", name="Packaging & Disposables", description="Shipping cartons, wrap, and foodservice containers")
    cat_cln = Category(code="CLN", name="Industrial Cleaning", description="Commercial detergents, sanitizers, and paper goods")
    cat_elec = Category(code="ELEC", name="Commercial Equipment", description="POS scanners, thermal printers, and warehouse gear")
    db.add_all([cat_bev, cat_dry, cat_pkg, cat_cln, cat_elec])
    db.flush()

    products = [
        Product(sku="BEV-1001", barcode="890100100001", name="Spring Mineral Water (24x500ml Case)", description="Natural spring water wholesale shrink-wrapped case", category_id=cat_bev.id, unit_of_measure="case", units_per_case=24, cost_price=Decimal("6.20"), wholesale_price=Decimal("9.50"), retail_price=Decimal("14.00"), tax_rate=Decimal("8.00"), reorder_level=120, reorder_quantity=300, weight_kg=Decimal("12.400")),
        Product(sku="BEV-1002", barcode="890100100002", name="Cold-Brew Arabica Coffee (12x330ml Case)", description="Ready-to-drink unsweetened cold brew wholesale case", category_id=cat_bev.id, unit_of_measure="case", units_per_case=12, cost_price=Decimal("18.50"), wholesale_price=Decimal("26.00"), retail_price=Decimal("34.99"), tax_rate=Decimal("8.00"), reorder_level=60, reorder_quantity=150, weight_kg=Decimal("4.800")),
        Product(sku="DRY-2001", barcode="890200100001", name="Extra Virgin Olive Oil (4x5L Tin)", description="Mediterranean cold-pressed olive oil bulk carton", category_id=cat_dry.id, unit_of_measure="carton", units_per_case=4, cost_price=Decimal("84.00"), wholesale_price=Decimal("112.00"), retail_price=Decimal("138.00"), tax_rate=Decimal("0.00"), reorder_level=45, reorder_quantity=100, weight_kg=Decimal("20.500")),
        Product(sku="DRY-2002", barcode="890200100002", name="Long-Grain Basmati Rice (25kg Sack)", description="Aged premium basmati rice wholesale sack", category_id=cat_dry.id, unit_of_measure="sack", units_per_case=1, cost_price=Decimal("28.00"), wholesale_price=Decimal("37.50"), retail_price=Decimal("48.00"), tax_rate=Decimal("0.00"), reorder_level=90, reorder_quantity=250, weight_kg=Decimal("25.000")),
        Product(sku="PKG-3001", barcode="890300100001", name="Heavy-Duty Corrugated Boxes 18x14x12 (25/Bale)", description="Double-wall shipping cartons for distribution", category_id=cat_pkg.id, unit_of_measure="bale", units_per_case=25, cost_price=Decimal("24.00"), wholesale_price=Decimal("34.00"), retail_price=Decimal("45.00"), tax_rate=Decimal("8.00"), reorder_level=80, reorder_quantity=200, weight_kg=Decimal("15.000")),
        Product(sku="PKG-3002", barcode="890300100002", name="Industrial Pallet Stretch Film (4 Rolls/Case)", description="80-gauge clear cast stretch wrap 18-inch x 1500ft", category_id=cat_pkg.id, unit_of_measure="case", units_per_case=4, cost_price=Decimal("42.00"), wholesale_price=Decimal("58.00"), retail_price=Decimal("74.00"), tax_rate=Decimal("8.00"), reorder_level=50, reorder_quantity=120, weight_kg=Decimal("13.200")),
        Product(sku="CLN-4001", barcode="890400100001", name="Quaternary Commercial Sanitizer (4x1 Gal)", description="Food-safe surface sanitizer concentrate", category_id=cat_cln.id, unit_of_measure="case", units_per_case=4, cost_price=Decimal("31.00"), wholesale_price=Decimal("44.00"), retail_price=Decimal("59.00"), tax_rate=Decimal("8.00"), reorder_level=50, reorder_quantity=100, weight_kg=Decimal("16.100")),
        Product(sku="CLN-4002", barcode="890400100002", name="2-Ply Centerpull Paper Towels (6 Rolls/Case)", description="High-capacity commercial dispenser rolls", category_id=cat_cln.id, unit_of_measure="case", units_per_case=6, cost_price=Decimal("21.50"), wholesale_price=Decimal("30.00"), retail_price=Decimal("39.50"), tax_rate=Decimal("8.00"), reorder_level=70, reorder_quantity=150, weight_kg=Decimal("8.400")),
        Product(sku="ELEC-5001", barcode="890500100001", name="Wireless 2D Warehouse Barcode Scanner", description="Rugged IP65 Bluetooth/USB cradle scanner", category_id=cat_elec.id, unit_of_measure="unit", units_per_case=1, cost_price=Decimal("68.00"), wholesale_price=Decimal("98.00"), retail_price=Decimal("129.00"), tax_rate=Decimal("8.00"), reorder_level=20, reorder_quantity=40, weight_kg=Decimal("0.450")),
        Product(sku="ELEC-5002", barcode="890500100002", name="4x6 Direct Thermal Shipping Label Printer", description="High-speed USB/Ethernet shipping label printer", category_id=cat_elec.id, unit_of_measure="unit", units_per_case=1, cost_price=Decimal("118.00"), wholesale_price=Decimal("165.00"), retail_price=Decimal("210.00"), tax_rate=Decimal("8.00"), reorder_level=15, reorder_quantity=30, weight_kg=Decimal("2.100")),
    ]
    db.add_all(products)
    db.flush()

    # Initial stock across warehouses (make BEV-1002 and ELEC-5001 intentionally low-stock to showcase alerts)
    stock_matrix = [
        (products[0], wh_central.id, bins_data[0].id, 340),
        (products[0], wh_north.id, bins_data[4].id, 180),
        (products[0], wh_south.id, bins_data[5].id, 210),
        (products[1], wh_central.id, bins_data[0].id, 28),
        (products[1], wh_north.id, bins_data[4].id, 16),  # total 44 < reorder 60 -> Low Stock
        (products[2], wh_central.id, bins_data[1].id, 85),
        (products[2], wh_south.id, bins_data[5].id, 60),
        (products[3], wh_central.id, bins_data[1].id, 220),
        (products[3], wh_north.id, bins_data[4].id, 110),
        (products[3], wh_south.id, bins_data[5].id, 140),
        (products[4], wh_central.id, bins_data[1].id, 190),
        (products[4], wh_south.id, bins_data[5].id, 95),
        (products[5], wh_central.id, bins_data[1].id, 120),
        (products[6], wh_central.id, bins_data[2].id, 92),
        (products[6], wh_north.id, bins_data[4].id, 48),
        (products[7], wh_central.id, bins_data[2].id, 145),
        (products[8], wh_central.id, bins_data[3].id, 12),  # total 12 < reorder 20 -> Low Stock
        (products[9], wh_central.id, bins_data[3].id, 24),
        (products[9], wh_south.id, bins_data[5].id, 10),
    ]
    now_utc = datetime.now(timezone.utc)
    for prod, wh_id, bin_id, qty in stock_matrix:
        record_stock_movement(
            db,
            movement_type="receive",
            product_id=prod.id,
            warehouse_id=wh_id,
            bin_id=bin_id,
            quantity_change=qty,
            unit_cost=prod.cost_price,
            reference_type="opening_balance",
            notes="Initial opening stock balance",
            user=admin_user,
            mark_counted=True,
            created_at=now_utc - timedelta(days=14),
        )

    # 7. Suppliers
    sup1 = Supplier(code="SUP-0001", company_name="Cascade Beverage Co.", contact_person="Rachel Foster", email="orders@cascadebev.com", phone="+1 (555) 610-2200", address="700 Bottling Way, Portland, OR", tax_id="SUP-TAX-1120", payment_terms="Net 30", lead_time_days=5, rating=Decimal("4.8"), notes="Primary bottled beverage supplier")
    sup2 = Supplier(code="SUP-0002", company_name="Harvest Global Foods", contact_person="Tariq Al-Mansoor", email="supply@harvestglobal.com", phone="+1 (555) 720-4410", address="920 Grain Terminal Rd, Houston, TX", tax_id="SUP-TAX-2231", payment_terms="Net 45", lead_time_days=10, rating=Decimal("4.6"), notes="Bulk grains and Mediterranean oils")
    sup3 = Supplier(code="SUP-0003", company_name="Apex Packaging & Chem", contact_person="Monica Reyes", email="b2b@apexpackchem.com", phone="+1 (555) 830-5590", address="1400 Industrial Loop, Dallas, TX", tax_id="SUP-TAX-3342", payment_terms="Net 30", lead_time_days=4, rating=Decimal("4.7"), notes="Corrugated cartons, wrap, and janitorial chemicals")
    sup4 = Supplier(code="SUP-0004", company_name="LogiTech AutoID Systems", contact_person="Victor Novak", email="channel@logitechautoid.com", phone="+1 (555) 940-8830", address="310 Tech Park Dr, Austin, TX", tax_id="SUP-TAX-4453", payment_terms="Net 15", lead_time_days=6, rating=Decimal("4.9"), notes="Scanners and thermal label printers")
    db.add_all([sup1, sup2, sup3, sup4])
    db.flush()

    # 8. Purchase Orders
    po1 = PurchaseOrder(
        po_number="PO-0001",
        supplier_id=sup1.id,
        warehouse_id=wh_central.id,
        status="received",
        order_date=today - timedelta(days=18),
        expected_date=today - timedelta(days=13),
        received_date=today - timedelta(days=12),
        subtotal=Decimal("2590.00"),
        tax_amount=Decimal("207.20"),
        shipping_cost=Decimal("120.00"),
        total_amount=Decimal("2917.20"),
        notes="Monthly beverage replenishment - received in full",
        created_by_user_id=manager_user.id,
    )
    po1.items = [
        PurchaseOrderItem(product_id=products[0].id, quantity_ordered=200, quantity_received=200, unit_cost=Decimal("6.20"), line_total=Decimal("1240.00")),
        PurchaseOrderItem(product_id=products[1].id, quantity_ordered=73, quantity_received=73, unit_cost=Decimal("18.50"), line_total=Decimal("1350.50")),
    ]
    po2 = PurchaseOrder(
        po_number="PO-0002",
        supplier_id=sup4.id,
        warehouse_id=wh_central.id,
        status="ordered",
        order_date=today - timedelta(days=2),
        expected_date=today + timedelta(days=4),
        subtotal=Decimal("3100.00"),
        tax_amount=Decimal("248.00"),
        shipping_cost=Decimal("45.00"),
        total_amount=Decimal("3393.00"),
        notes="Restock low-inventory barcode scanners & thermal printers",
        created_by_user_id=manager_user.id,
    )
    po2.items = [
        PurchaseOrderItem(product_id=products[8].id, quantity_ordered=25, quantity_received=0, unit_cost=Decimal("68.00"), line_total=Decimal("1700.00")),
        PurchaseOrderItem(product_id=products[9].id, quantity_ordered=12, quantity_received=0, unit_cost=Decimal("118.00"), line_total=Decimal("1416.00")),
    ]
    db.add_all([po1, po2])
    db.flush()

    # 9. Customers
    cust1 = Customer(code="CUST-0001", company_name="MetroMart Superstores", contact_person="Angela Wu", email="purchasing@metromart.com", phone="+1 (555) 311-9001", billing_address="500 Commerce Sq, Dallas, TX", shipping_address="502 Receiving Dock B, Dallas, TX", tax_id="CUST-TX-881", credit_limit=Decimal("75000.00"), payment_terms="Net 30", customer_tier="distributor", notes="High-volume regional grocery chain")
    cust2 = Customer(code="CUST-0002", company_name="Summit Hospitality Group", contact_person="Liam Gallagher", email="procurement@summithosp.com", phone="+1 (555) 311-9002", billing_address="210 Resort Blvd, Denver, CO", shipping_address="210 Resort Blvd, Denver, CO", tax_id="CUST-CO-442", credit_limit=Decimal("45000.00"), payment_terms="Net 30", customer_tier="wholesale", notes="Hotels and restaurants supply")
    cust3 = Customer(code="CUST-0003", company_name="Gulf Coast Grocers Co-op", contact_person="Mateo Silva", email="orders@gulfgrocers.com", phone="+1 (555) 311-9003", billing_address="880 Bayview Ave, Houston, TX", shipping_address="880 Bayview Ave, Houston, TX", tax_id="CUST-TX-339", credit_limit=Decimal("60000.00"), payment_terms="Net 15", customer_tier="distributor", notes="Weekly beverage and pantry pallet orders")
    cust4 = Customer(code="CUST-0004", company_name="QuickStop Convenience Partners", contact_person="Nina Brooks", email="ap@quickstop.io", phone="+1 (555) 311-9004", billing_address="15 Highway 9, Austin, TX", shipping_address="15 Highway 9, Austin, TX", tax_id="CUST-TX-774", credit_limit=Decimal("20000.00"), payment_terms="COD", customer_tier="retail_partner", notes="Multi-store convenience network")
    db.add_all([cust1, cust2, cust3, cust4])
    db.flush()

    # 10. Sales Orders (with COGS snapshots for P&L)
    so1 = SalesOrder(
        order_number="SO-0001",
        invoice_number="INV-0001",
        customer_id=cust1.id,
        warehouse_id=wh_central.id,
        status="delivered",
        payment_status="paid",
        order_date=today - timedelta(days=14),
        due_date=today + timedelta(days=16),
        subtotal=Decimal("5830.00"),
        discount_amount=Decimal("0.00"),
        tax_amount=Decimal("466.40"),
        shipping_fee=Decimal("180.00"),
        total_amount=Decimal("6476.40"),
        amount_paid=Decimal("6476.40"),
        notes="Delivered via Carrier Fleet #4",
        created_by_user_id=manager_user.id,
    )
    so1.items = [
        SalesOrderItem(product_id=products[0].id, quantity=120, unit_price=Decimal("9.50"), unit_cost_snapshot=Decimal("6.20"), discount_pct=Decimal("0.00"), line_total=Decimal("1140.00")),
        SalesOrderItem(product_id=products[2].id, quantity=25, unit_price=Decimal("112.00"), unit_cost_snapshot=Decimal("84.00"), discount_pct=Decimal("0.00"), line_total=Decimal("2800.00")),
        SalesOrderItem(product_id=products[4].id, quantity=35, unit_price=Decimal("34.00"), unit_cost_snapshot=Decimal("24.00"), discount_pct=Decimal("0.00"), line_total=Decimal("1190.00")),
        SalesOrderItem(product_id=products[6].id, quantity=16, unit_price=Decimal("44.00"), unit_cost_snapshot=Decimal("31.00"), discount_pct=Decimal("0.00"), line_total=Decimal("704.00")),
    ]

    so2 = SalesOrder(
        order_number="SO-0002",
        invoice_number="INV-0002",
        customer_id=cust3.id,
        warehouse_id=wh_south.id,
        status="shipped",
        payment_status="partial",
        order_date=today - timedelta(days=5),
        due_date=today + timedelta(days=10),
        subtotal=Decimal("4165.00"),
        discount_amount=Decimal("0.00"),
        tax_amount=Decimal("181.20"),
        shipping_fee=Decimal("150.00"),
        total_amount=Decimal("4496.20"),
        amount_paid=Decimal("2000.00"),
        notes="Partial deposit received; balance due Net 15",
        created_by_user_id=manager_user.id,
    )
    so2.items = [
        SalesOrderItem(product_id=products[0].id, quantity=80, unit_price=Decimal("9.50"), unit_cost_snapshot=Decimal("6.20"), discount_pct=Decimal("0.00"), line_total=Decimal("760.00")),
        SalesOrderItem(product_id=products[3].id, quantity=60, unit_price=Decimal("37.50"), unit_cost_snapshot=Decimal("28.00"), discount_pct=Decimal("0.00"), line_total=Decimal("2250.00")),
        SalesOrderItem(product_id=products[9].id, quantity=7, unit_price=Decimal("165.00"), unit_cost_snapshot=Decimal("118.00"), discount_pct=Decimal("0.00"), line_total=Decimal("1155.00")),
    ]

    so3 = SalesOrder(
        order_number="SO-0003",
        invoice_number="INV-0003",
        customer_id=cust2.id,
        warehouse_id=wh_north.id,
        status="confirmed",
        payment_status="unpaid",
        order_date=today - timedelta(days=1),
        due_date=today + timedelta(days=29),
        subtotal=Decimal("1840.00"),
        discount_amount=Decimal("0.00"),
        tax_amount=Decimal("147.20"),
        shipping_fee=Decimal("85.00"),
        total_amount=Decimal("2072.20"),
        amount_paid=Decimal("0.00"),
        notes="Scheduled for morning pallet pick",
        created_by_user_id=staff_user.id,
    )
    so3.items = [
        SalesOrderItem(product_id=products[1].id, quantity=20, unit_price=Decimal("26.00"), unit_cost_snapshot=Decimal("18.50"), discount_pct=Decimal("0.00"), line_total=Decimal("520.00")),
        SalesOrderItem(product_id=products[6].id, quantity=30, unit_price=Decimal("44.00"), unit_cost_snapshot=Decimal("31.00"), discount_pct=Decimal("0.00"), line_total=Decimal("1320.00")),
    ]
    db.add_all([so1, so2, so3])
    db.flush()

    # Reserve stock for confirmed order so3
    for item in so3.items:
        record_stock_movement(
            db,
            movement_type="adjustment",
            product_id=item.product_id,
            warehouse_id=so3.warehouse_id,
            quantity_change=0,
            notes=f"Reserved {item.quantity} units for {so3.order_number}",
            user=staff_user,
        )
        # Update reserved count directly on stock row
        from app.services import get_or_create_stock_row
        st = get_or_create_stock_row(db, warehouse_id=so3.warehouse_id, product_id=item.product_id)
        st.quantity_reserved += item.quantity

    # 11. Completed Transfer Example & Historical Movements for Sales/PO Timeline
    tr1 = WarehouseTransfer(
        transfer_number="TRF-0001",
        from_warehouse_id=wh_central.id,
        to_warehouse_id=wh_north.id,
        status="completed",
        notes="Rebalancing spring water stock to Denver depot",
        created_by_user_id=manager_user.id,
    )
    tr1.items = [WarehouseTransferItem(product_id=products[0].id, quantity=50)]
    db.add(tr1)
    db.flush()

    # Record historical movements so daily distribution charts have multi-day Stock In & Stock Out
    record_stock_movement(
        db,
        movement_type="receive",
        product_id=products[0].id,
        warehouse_id=wh_central.id,
        quantity_change=200,
        unit_cost=products[0].cost_price,
        reference_type="purchase_order",
        reference_id=po1.id,
        notes="Received 200 cases against PO-0001",
        user=manager_user,
        created_at=now_utc - timedelta(days=12),
    )
    record_stock_movement(
        db,
        movement_type="transfer_out",
        product_id=products[0].id,
        warehouse_id=wh_central.id,
        quantity_change=-50,
        unit_cost=products[0].cost_price,
        reference_type="transfer",
        reference_id=tr1.id,
        notes="Transfer TRF-0001 out to WH-NTH",
        user=manager_user,
        created_at=now_utc - timedelta(days=9),
    )
    record_stock_movement(
        db,
        movement_type="transfer_in",
        product_id=products[0].id,
        warehouse_id=wh_north.id,
        quantity_change=50,
        unit_cost=products[0].cost_price,
        reference_type="transfer",
        reference_id=tr1.id,
        notes="Transfer TRF-0001 received from WH-CEN",
        user=manager_user,
        created_at=now_utc - timedelta(days=8),
    )
    for item in so1.items:
        record_stock_movement(
            db,
            movement_type="dispatch",
            product_id=item.product_id,
            warehouse_id=so1.warehouse_id,
            quantity_change=-item.quantity,
            unit_cost=item.unit_cost_snapshot,
            reference_type="sales_order",
            reference_id=so1.id,
            notes=f"Dispatched for {so1.order_number} / {so1.invoice_number}",
            user=manager_user,
            created_at=now_utc - timedelta(days=10),
        )
    for item in so2.items:
        record_stock_movement(
            db,
            movement_type="dispatch",
            product_id=item.product_id,
            warehouse_id=so2.warehouse_id,
            quantity_change=-item.quantity,
            unit_cost=item.unit_cost_snapshot,
            reference_type="sales_order",
            reference_id=so2.id,
            notes=f"Dispatched for {so2.order_number} / {so2.invoice_number}",
            user=manager_user,
            created_at=now_utc - timedelta(days=5),
        )

    # 12. Expenses
    expenses = [
        Expense(expense_number="EXP-0001", category="rent", vendor_or_payee="Commerce Industrial Properties", department_id=dept_wh.id, warehouse_id=wh_central.id, amount=Decimal("4800.00"), expense_date=today - timedelta(days=15), payment_method="bank_transfer", status="paid", reference_no="ACH-90821", description="Monthly Central Hub warehouse lease", created_by_user_id=admin_user.id),
        Expense(expense_number="EXP-0002", category="logistics", vendor_or_payee="LoneStar Freight Carriers", department_id=dept_ops.id, warehouse_id=wh_south.id, amount=Decimal("1420.00"), expense_date=today - timedelta(days=10), payment_method="bank_transfer", status="paid", reference_no="FRT-5510", description="Inter-warehouse pallet linehaul", created_by_user_id=manager_user.id),
        Expense(expense_number="EXP-0003", category="utilities", vendor_or_payee="Metro Grid Electric & Gas", department_id=dept_wh.id, warehouse_id=wh_central.id, amount=Decimal("780.50"), expense_date=today - timedelta(days=7), payment_method="card", status="paid", reference_no="UTL-2201", description="Warehouse lighting, HVAC, and dock power", created_by_user_id=admin_user.id),
        Expense(expense_number="EXP-0004", category="maintenance", vendor_or_payee="LiftPro Forklift Services", department_id=dept_wh.id, warehouse_id=wh_north.id, amount=Decimal("650.00"), expense_date=today - timedelta(days=4), payment_method="check", status="approved", reference_no="MNT-114", description="Quarterly electric reach-truck inspection", created_by_user_id=manager_user.id),
        Expense(expense_number="EXP-0005", category="payroll", vendor_or_payee="Monthly Staff Payroll Run", department_id=dept_fin.id, warehouse_id=None, amount=Decimal("14900.00"), expense_date=today - timedelta(days=2), payment_method="bank_transfer", status="paid", reference_no="PAY-DEC-01", description="Bi-weekly company payroll disbursement", created_by_user_id=admin_user.id),
    ]
    db.add_all(expenses)

    # 13. Audit Log
    log_audit(
        db,
        user=admin_user,
        action="SYSTEM_SEED",
        entity_type="system",
        entity_id="init",
        summary="Initialized Murumba's Company Ltd database with demo operational data",
    )

    db.commit()
    return True
