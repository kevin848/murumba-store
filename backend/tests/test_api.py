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

sent_login_codes: dict[str, str] = {}


@pytest.fixture()
def client(monkeypatch):
    sent_login_codes.clear()
    monkeypatch.setattr(auth_router, "email_delivery_configured", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_login_otp_email",
        lambda email, code: sent_login_codes.__setitem__(email, code),
    )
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
    assert resp.status_code == 202, resp.text
    email = {
        "admin": "admin@murumbawholesale.com",
        "manager": "manager@murumbawholesale.com",
        "staff": "staff@murumbawholesale.com",
    }[username]
    verified = client.post(
        "/api/auth/login/verify-otp",
        json={
            "challenge_token": resp.json()["challenge_token"],
            "code": sent_login_codes[email],
        },
    )
    assert verified.status_code == 200, verified.text
    token = verified.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_login_requires_one_time_email_otp(client: TestClient):
    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "admin123"},
    )
    assert response.status_code == 202
    assert response.json()["otp_required"] is True
    assert "access_token" not in response.json()
    assert response.json()["destination"] == "a***@murumbawholesale.com"

    challenge_token = response.json()["challenge_token"]
    code = sent_login_codes["admin@murumbawholesale.com"]
    invalid = client.post(
        "/api/auth/login/verify-otp",
        json={"challenge_token": challenge_token, "code": "000000" if code != "000000" else "000001"},
    )
    assert invalid.status_code == 401

    verified = client.post(
        "/api/auth/login/verify-otp",
        json={"challenge_token": challenge_token, "code": code},
    )
    assert verified.status_code == 200
    assert client.post(
        "/api/auth/login/verify-otp",
        json={"challenge_token": challenge_token, "code": code},
    ).status_code == 401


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
    assert login_response.status_code == 202
    verify_response = client.post(
        "/api/auth/login/verify-otp",
        json={
            "challenge_token": login_response.json()["challenge_token"],
            "code": sent_login_codes["admin@murumbawholesale.com"],
        },
    )
    assert verify_response.status_code == 200
    assert client.post(
        "/api/auth/password/reset",
        json={"token": token, "new_password": "anotherpass123"},
    ).status_code == 400


def test_setup_rejects_tax_rate_outside_percentage_range(client: TestClient):
    response = client.post(
        "/api/auth/setup",
        json={
            "company_name": "Murumba Company Ltd",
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


def test_login_otp_test_mode_returns_code_only_when_email_fails(client: TestClient, monkeypatch):
    from app.config import get_settings

    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert resp.status_code == 202
    assert resp.json()["test_code"] is None

    def failing_send(email, code):
        raise OSError("smtp down")

    monkeypatch.setattr(auth_router, "send_login_otp_email", failing_send)
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert resp.status_code == 503

    monkeypatch.setattr(get_settings(), "otp_test_mode", True)
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert resp.status_code == 202
    code = resp.json()["test_code"]
    assert code and len(code) == 6
    verified = client.post(
        "/api/auth/login/verify-otp",
        json={"challenge_token": resp.json()["challenge_token"], "code": code},
    )
    assert verified.status_code == 200
