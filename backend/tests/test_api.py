from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.routers import auth as auth_router
from app.seed import seed_database

@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    with TestingSession() as db:
        seed_database(db)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _login(client: TestClient, username: str, password: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_login_password_only_returns_token(client: TestClient):
    invalid = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "wrongpassword"},
    )
    assert invalid.status_code == 401

    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "admin123"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "access_token" in body
    assert "otp_required" not in body
    assert body["user"]["username"] == "admin"


def test_rbac_and_auth(client: TestClient):
    staff_headers = _login(client, "staff", "staff123")
    admin_headers = _login(client, "admin", "admin123")

    # Staff cannot access financial report or users list
    assert client.get("/api/reports/financials", headers=staff_headers).status_code == 403
    assert client.get("/api/users", headers=staff_headers).status_code == 403

    # Admin can access both
    assert client.get("/api/reports/financials", headers=admin_headers).status_code == 200
    assert client.get("/api/users", headers=admin_headers).status_code == 200

    # Staff salary fields are masked in employee list
    emps = client.get("/api/employees", headers=staff_headers).json()
    assert all(float(e["salary"]) == 0.0 for e in emps)

    # Dashboard includes sales, stock in, and stock out distribution data
    dash = client.get("/api/dashboard", headers=admin_headers).json()
    assert len(dash["daily_flow"]) == 15
    assert dash["flow_distribution"]["stock_in_total"] > 0
    assert dash["flow_distribution"]["stock_out_total"] > 0
    assert dash["flow_distribution"]["sales_units_total"] > 0


def test_forgot_password_resets_password_and_rejects_reuse(client: TestClient, monkeypatch):
    sent_emails: list[tuple[str, str]] = []
    monkeypatch.setattr(auth_router, "email_delivery_configured", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_password_reset_email",
        lambda email, reset_url: sent_emails.append((email, reset_url)),
    )

    response = client.post(
        "/api/auth/password/forgot",
        json={"email": "admin@murumbawholesale.com"},
    )
    assert response.status_code == 202
    assert "If an active account" in response.json()["message"]
    assert sent_emails[0][0] == "admin@murumbawholesale.com"

    unknown_response = client.post(
        "/api/auth/password/forgot",
        json={"email": "missing@murumbawholesale.com"},
    )
    assert unknown_response.status_code == 202
    assert unknown_response.json() == response.json()
    assert len(sent_emails) == 1

    token = parse_qs(urlparse(sent_emails[0][1]).query)["reset_token"][0]
    reset = client.post(
        "/api/auth/password/reset",
        json={"token": token, "new_password": "newadmin123"},
    )
    assert reset.status_code == 200
    login_response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "newadmin123"},
    )
    assert login_response.status_code == 200
    assert "access_token" in login_response.json()
    assert client.post(
        "/api/auth/password/reset",
        json={"token": token, "new_password": "anotherpass123"},
    ).status_code == 400


def test_setup_rejects_tax_rate_outside_percentage_range(client: TestClient):
    response = client.post(
        "/api/auth/setup",
        json={
            "company_name": "Murumba's Company Ltd",
            "admin_full_name": "Setup Admin",
            "admin_username": "setupadmin",
            "admin_email": "setup@example.com",
            "admin_password": "securepass123",
            "default_tax_rate": 80000,
        },
    )

    assert response.status_code == 422
    assert any(error["loc"][-1] == "default_tax_rate" for error in response.json()["detail"])


def test_purchase_order_receive_and_stock_transfer(client: TestClient):
    mgr_headers = _login(client, "manager", "manager123")

    # Check initial PO-0002 (ordered)
    pos = client.get("/api/purchase-orders", headers=mgr_headers).json()
    po2 = next(p for p in pos if p["po_number"] == "PO-0002")
    assert po2["status"] == "ordered"

    # Check ELEC-5001 initial stock in Central Hub (id 1)
    prods = client.get("/api/products", headers=mgr_headers).json()
    scanner = next(p for p in prods if p["sku"] == "ELEC-5001")
    before_qty = scanner["total_on_hand"]

    # Receive PO-0002 in full
    recv = client.post(f"/api/purchase-orders/{po2['id']}/receive", headers=mgr_headers, json={"record_expense": True})
    assert recv.status_code == 200, recv.text
    assert recv.json()["status"] == "received"

    prods_after = client.get("/api/products", headers=mgr_headers).json()
    scanner_after = next(p for p in prods_after if p["sku"] == "ELEC-5001")
    assert scanner_after["total_on_hand"] == before_qty + 25

    # Transfer 5 scanners from Central Hub (1) to North Depot (2)
    tr_resp = client.post(
        "/api/transfers",
        headers=mgr_headers,
        json={
            "from_warehouse_id": 1,
            "to_warehouse_id": 2,
            "notes": "Equip North Depot",
            "complete_immediately": True,
            "items": [{"product_id": scanner["id"], "quantity": 5}],
        },
    )
    assert tr_resp.status_code == 201, tr_resp.text
    assert tr_resp.json()["status"] == "completed"


def test_sales_order_reserve_ship_and_payment(client: TestClient):
    mgr_headers = _login(client, "manager", "manager123")
    prods = client.get("/api/products", headers=mgr_headers).json()
    water = next(p for p in prods if p["sku"] == "BEV-1001")
    wh1_before = next(w for w in water["warehouse_breakdown"] if w["warehouse_id"] == 1)

    # Create confirmed sales order for 10 cases of BEV-1001 from warehouse 1
    so_resp = client.post(
        "/api/sales-orders",
        headers=mgr_headers,
        json={
            "customer_id": 1,
            "warehouse_id": 1,
            "tax_rate": 8,
            "shipping_fee": 25,
            "status": "confirmed",
            "items": [{"product_id": water["id"], "quantity": 10, "unit_price": 9.5, "discount_pct": 0}],
        },
    )
    assert so_resp.status_code == 201, so_resp.text
    so = so_resp.json()
    assert so["status"] == "confirmed"

    # Confirm reservation increased
    prods_mid = client.get("/api/products", headers=mgr_headers).json()
    water_mid = next(p for p in prods_mid if p["sku"] == "BEV-1001")
    wh1_mid = next(w for w in water_mid["warehouse_breakdown"] if w["warehouse_id"] == 1)
    assert wh1_mid["quantity_reserved"] == wh1_before["quantity_reserved"] + 10

    # Ship order -> deducts on_hand and releases reserved
    ship_resp = client.post(
        f"/api/sales-orders/{so['id']}/status",
        headers=mgr_headers,
        json={"status": "shipped"},
    )
    assert ship_resp.status_code == 200, ship_resp.text
    assert ship_resp.json()["status"] == "shipped"

    prods_after = client.get("/api/products", headers=mgr_headers).json()
    water_after = next(p for p in prods_after if p["sku"] == "BEV-1001")
    wh1_after = next(w for w in water_after["warehouse_breakdown"] if w["warehouse_id"] == 1)
    assert wh1_after["quantity_on_hand"] == wh1_before["quantity_on_hand"] - 10
    assert wh1_after["quantity_reserved"] == wh1_before["quantity_reserved"]

    # Record full payment
    pay_resp = client.post(
        f"/api/sales-orders/{so['id']}/payment",
        headers=mgr_headers,
        json={"amount_paid": float(so["total_amount"])},
    )
    assert pay_resp.status_code == 200
    assert pay_resp.json()["payment_status"] == "paid"


def test_clean_initial_company_setup():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as clean_client:
        status_before = clean_client.get("/api/auth/setup-status").json()
        assert status_before["needs_setup"] is True
        assert status_before["counts"]["skus"] == 0

        setup_resp = clean_client.post(
            "/api/auth/setup",
            json={
                "company_name": "Kigali Logistics Ltd",
                "legal_name": "Kigali Logistics Limited",
                "tax_id": "TIN-100293",
                "company_email": "info@kigalilogistics.com",
                "company_phone": "+250788000111",
                "company_address": "KN 5 Rd, Kigali",
                "currency": "USD",
                "default_tax_rate": 18,
                "admin_full_name": "Jean Paul",
                "admin_username": "jeanpaul",
                "admin_email": "jean@kigalilogistics.com",
                "admin_password": "password123",
            },
        )
        assert setup_resp.status_code == 201, setup_resp.text
        token = setup_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Second setup attempt must be rejected
        dup_resp = clean_client.post(
            "/api/auth/setup",
            json={
                "company_name": "Other",
                "admin_full_name": "Other",
                "admin_username": "other",
                "admin_email": "other@example.com",
                "admin_password": "password123",
            },
        )
        assert dup_resp.status_code == 409

        # Insert real warehouse & product and verify persistence
        wh_resp = clean_client.post(
            "/api/warehouses",
            headers=headers,
            json={"code": "WH-MAIN", "name": "Main Depot", "location": "Kigali", "capacity_units": 5000},
        )
        assert wh_resp.status_code == 201
        wh_id = wh_resp.json()["id"]

        prod_resp = clean_client.post(
            "/api/products",
            headers=headers,
            json={
                "sku": "RICE-50",
                "name": "Basmati Rice 50kg",
                "cost_price": 40,
                "wholesale_price": 52,
                "initial_warehouse_id": wh_id,
                "initial_quantity": 100,
            },
        )
        assert prod_resp.status_code == 201
        assert prod_resp.json()["total_on_hand"] == 100

        status_after = clean_client.get("/api/auth/setup-status").json()
        assert status_after["needs_setup"] is False
        assert status_after["company_name"] == "Kigali Logistics Ltd"
        assert status_after["counts"]["skus"] == 1
        assert status_after["counts"]["warehouses"] == 1
    app.dependency_overrides.clear()


def test_five_stage_core_workflow(client: TestClient):
    mgr_headers = _login(client, "manager", "manager123")
    staff_headers = _login(client, "staff", "staff123")

    # 1. Catalog: photo URL + traffic-light stock_status
    prod_resp = client.post(
        "/api/products",
        headers=mgr_headers,
        json={
            "sku": "COOK-OIL-5L",
            "barcode": "6001234567890",
            "name": "Cooking Oil 5L",
            "unit_of_measure": "bottle",
            "cost_price": 8.0,
            "wholesale_price": 11.5,
            "reorder_level": 10,
            "image_url": "https://example.com/oil.jpg",
            "initial_warehouse_id": 1,
            "initial_quantity": 20,
        },
    )
    assert prod_resp.status_code == 201, prod_resp.text
    prod = prod_resp.json()
    assert prod["image_url"] == "https://example.com/oil.jpg"
    assert prod["stock_status"] == "in_stock"

    # 2. Stock In: PO receive with partial good + damaged items
    po_resp = client.post(
        "/api/purchase-orders",
        headers=mgr_headers,
        json={
            "supplier_id": 1,
            "warehouse_id": 1,
            "items": [{"product_id": prod["id"], "quantity_ordered": 10, "unit_cost": 8.0}],
        },
    )
    assert po_resp.status_code == 201, po_resp.text
    po = po_resp.json()
    po_item_id = po["items"][0]["id"]

    recv_resp = client.post(
        f"/api/purchase-orders/{po['id']}/receive",
        headers=mgr_headers,
        json={
            "items": [{"item_id": po_item_id, "quantity_to_receive": 7, "quantity_damaged": 3}],
            "notes": "3 bottles leaked during transport",
        },
    )
    assert recv_resp.status_code == 200, recv_resp.text
    recv_po = recv_resp.json()
    assert recv_po["status"] == "received"
    assert recv_po["delivery_condition"] == "damaged"
    assert recv_po["items"][0]["quantity_received"] == 7
    assert recv_po["items"][0]["quantity_damaged"] == 3

    # Only 7 good units should have been added to shelf stock (20 + 7 = 27)
    after_recv = next(p for p in client.get("/api/products", headers=mgr_headers).json() if p["id"] == prod["id"])
    assert after_recv["total_on_hand"] == 27

    # 3. Stock Out: Internal use + Returns split (good to resell vs damaged/discard)
    out_resp = client.post(
        "/api/inventory/stock-out",
        headers=staff_headers,
        json={
            "product_id": prod["id"],
            "warehouse_id": 1,
            "quantity": 2,
            "movement_type": "internal_use",
            "notes": "Kitchen tasting sample",
        },
    )
    assert out_resp.status_code == 200, out_resp.text
    assert out_resp.json()["quantity_on_hand"] == 25

    ret_resp = client.post(
        "/api/inventory/returns",
        headers=staff_headers,
        json={
            "product_id": prod["id"],
            "warehouse_id": 1,
            "quantity_resellable": 2,
            "quantity_damaged": 1,
            "notes": "1 cap broken, 2 sealed",
        },
    )
    assert ret_resp.status_code == 201, ret_resp.text
    assert ret_resp.json()["quantity_resellable"] == 2
    assert ret_resp.json()["quantity_damaged"] == 1

    # Shelf stock increases ONLY by the 2 resellable units (25 + 2 = 27)
    after_ret = next(p for p in client.get("/api/products", headers=mgr_headers).json() if p["id"] == prod["id"])
    assert after_ret["total_on_hand"] == 27

    # 4. Adjust & Count: Staff count stays pending until manager approves
    staff_adj = client.post(
        "/api/inventory/adjust",
        headers=staff_headers,
        json={
            "product_id": prod["id"],
            "warehouse_id": 1,
            "counted_qty": 24,
            "reason": "damaged",
            "notes": "Found 3 leaking bottles on back shelf",
        },
    )
    assert staff_adj.status_code == 200, staff_adj.text
    adj_data = staff_adj.json()
    assert adj_data["status"] == "pending"

    # Shelf stock must NOT change before manager approval
    before_approve = next(p for p in client.get("/api/products", headers=mgr_headers).json() if p["id"] == prod["id"])
    assert before_approve["total_on_hand"] == 27

    approve_resp = client.post(
        f"/api/inventory/adjustments/{adj_data['adjustment_id']}/review",
        headers=mgr_headers,
        json={"decision": "approve", "review_notes": "Confirmed visually"},
    )
    assert approve_resp.status_code == 200, approve_resp.text
    assert approve_resp.json()["status"] == "approved"

    after_approve = next(p for p in client.get("/api/products", headers=mgr_headers).json() if p["id"] == prod["id"])
    assert after_approve["total_on_hand"] == 24

    # 5. Reports & Alerts: Dashboard includes top sellers, slow movers, status counts & damaged count
    dash = client.get("/api/dashboard", headers=mgr_headers).json()
    assert "top_selling_products" in dash
    assert "slow_moving_products" in dash
    assert "pending_adjustments" in dash
    assert dash["kpis"]["damaged_units_logged"] >= 4  # 3 damaged PO + 1 damaged return
    assert "out_of_stock_count" in dash["kpis"]
    assert "in_stock_count" in dash["kpis"]

    # Staff cannot approve their own adjustment
    staff_adj2 = client.post(
        "/api/inventory/adjust",
        headers=staff_headers,
        json={"product_id": prod["id"], "warehouse_id": 1, "counted_qty": 22, "reason": "counting_error"},
    ).json()
    forbidden = client.post(
        f"/api/inventory/adjustments/{staff_adj2['adjustment_id']}/review",
        headers=staff_headers,
        json={"decision": "approve"},
    )
    assert forbidden.status_code == 403


def test_warehouse_delete_and_expense_full_update(client: TestClient):
    admin_headers = _login(client, "admin", "admin123")
    mgr_headers = _login(client, "manager", "manager123")

    # Create and delete an unused warehouse (admin only)
    wh_resp = client.post(
        "/api/warehouses",
        headers=mgr_headers,
        json={"code": "WH-TEMP", "name": "Temp Warehouse", "location": "Kigali", "capacity_units": 500},
    )
    assert wh_resp.status_code == 201, wh_resp.text
    wh_id = wh_resp.json()["id"]

    # Manager cannot delete warehouse; admin can
    assert client.delete(f"/api/warehouses/{wh_id}", headers=mgr_headers).status_code == 403
    assert client.delete(f"/api/warehouses/{wh_id}", headers=admin_headers).status_code == 204

    # Referenced warehouse (#1 has stock/orders) cannot be deleted
    blocked = client.delete("/api/warehouses/1", headers=admin_headers)
    assert blocked.status_code == 400

    # Expense full update (category, vendor, amount, payment_method, status) + delete
    exp_resp = client.post(
        "/api/expenses",
        headers=mgr_headers,
        json={"category": "logistics", "vendor_or_payee": "Fleet Co", "amount": 250, "status": "pending"},
    )
    assert exp_resp.status_code == 201, exp_resp.text
    exp_id = exp_resp.json()["id"]

    upd_resp = client.patch(
        f"/api/expenses/{exp_id}",
        headers=mgr_headers,
        json={
            "category": "utilities",
            "vendor_or_payee": "Power Grid",
            "amount": 320,
            "payment_method": "card",
            "status": "paid",
        },
    )
    assert upd_resp.status_code == 200, upd_resp.text
    updated = upd_resp.json()
    assert updated["category"] == "utilities"
    assert updated["vendor_or_payee"] == "Power Grid"
    assert float(updated["amount"]) == 320.0
    assert updated["payment_method"] == "card"
    assert updated["status"] == "paid"

    assert client.delete(f"/api/expenses/{exp_id}", headers=mgr_headers).status_code == 204

    # Referenced product: soft-deactivates by default, permanently deletes with force=true
    prod_id = client.post(
        "/api/products",
        headers=mgr_headers,
        json={"sku": "FORCE-DEL-1", "name": "Force Del Item", "cost_price": 5, "wholesale_price": 10},
    ).json()["id"]
    client.post(
        "/api/purchase-orders",
        headers=mgr_headers,
        json={"supplier_id": 1, "warehouse_id": 1, "items": [{"product_id": prod_id, "quantity_ordered": 2, "unit_cost": 5}]},
    )
    soft_del = client.delete(f"/api/products/{prod_id}", headers=admin_headers)
    assert soft_del.status_code == 200
    assert soft_del.json()["status"] == "deactivated"

    force_del = client.delete(f"/api/products/{prod_id}?force=true", headers=admin_headers)
    assert force_del.status_code == 200
    assert force_del.json()["status"] == "deleted"
    assert all(p["id"] != prod_id for p in client.get("/api/products", headers=admin_headers).json())

    # Referenced supplier: blocked by default, permanently deleted with force=true
    sup_id = client.post(
        "/api/suppliers",
        headers=mgr_headers,
        json={"company_name": "Force Del Supplier", "contact_person": "Test"},
    ).json()["id"]
    p2_id = client.post(
        "/api/products",
        headers=mgr_headers,
        json={"sku": "FORCE-SUP-1", "name": "Force Sup Item", "cost_price": 5, "wholesale_price": 10},
    ).json()["id"]
    client.post(
        "/api/purchase-orders",
        headers=mgr_headers,
        json={"supplier_id": sup_id, "warehouse_id": 1, "items": [{"product_id": p2_id, "quantity_ordered": 1, "unit_cost": 5}]},
    )
    assert client.delete(f"/api/suppliers/{sup_id}", headers=admin_headers).status_code == 400
    assert client.delete(f"/api/suppliers/{sup_id}?force=true", headers=admin_headers).status_code == 204
    assert all(s["id"] != sup_id for s in client.get("/api/suppliers", headers=admin_headers).json())
