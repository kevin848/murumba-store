from fastapi.testclient import TestClient

from tests.test_api import _login, client  # noqa: F401


def _first_stocked(client: TestClient, headers: dict[str, str]) -> tuple[dict, dict]:
    products = client.get("/api/products", headers=headers).json()
    for p in products:
        for w in p["warehouse_breakdown"]:
            if w["quantity_on_hand"] - w["quantity_reserved"] >= 5:
                return p, w
    raise AssertionError("No stocked product in seed data")


def _available(client: TestClient, headers, product_id: int, warehouse_id: int) -> int:
    prod = next(p for p in client.get("/api/products", headers=headers).json() if p["id"] == product_id)
    row = next(w for w in prod["warehouse_breakdown"] if w["warehouse_id"] == warehouse_id)
    return row["quantity_on_hand"]


def test_barcode_lookup_and_pos_checkout_then_return(client: TestClient):
    admin = _login(client, "admin", "admin123")
    staff = _login(client, "staff", "staff123")
    prod, wh = _first_stocked(client, admin)
    before = _available(client, admin, prod["id"], wh["warehouse_id"])

    found = client.get("/api/products/lookup", params={"code": prod["barcode"] or prod["sku"]}, headers=staff)
    assert found.status_code == 200 and found.json()["id"] == prod["id"]
    assert client.get("/api/products/lookup", params={"code": "NOPE-000"}, headers=staff).status_code == 404

    short_cash = client.post(
        "/api/pos/checkout",
        headers=staff,
        json={"warehouse_id": wh["warehouse_id"], "payment_method": "cash", "amount_tendered": 0.01,
              "items": [{"product_id": prod["id"], "quantity": 2}]},
    )
    assert short_cash.status_code == 400

    sale = client.post(
        "/api/pos/checkout",
        headers=staff,
        json={"warehouse_id": wh["warehouse_id"], "payment_method": "cash", "amount_tendered": 100000,
              "items": [{"product_id": prod["id"], "quantity": 3}]},
    )
    assert sale.status_code == 201, sale.text
    receipt = sale.json()
    assert receipt["receipt_number"].startswith("RCPT-")
    assert receipt["customer_name"] == "Walk-in Customer"
    assert float(receipt["change_due"]) == round(100000 - float(receipt["total_amount"]), 2)
    assert _available(client, admin, prod["id"], wh["warehouse_id"]) == before - 3

    too_many = client.post(
        "/api/pos/checkout",
        headers=staff,
        json={"warehouse_id": wh["warehouse_id"], "payment_method": "card",
              "items": [{"product_id": prod["id"], "quantity": 10_000_000}]},
    )
    assert too_many.status_code == 400

    assert client.get("/api/pos/receipts", headers=staff).json()[0]["id"] == receipt["id"]
    summary = client.get("/api/pos/summary", headers=admin).json()
    assert summary["transactions"] >= 1

    # Staff cannot issue returns; manager can
    line_id = receipt["items"][0]["id"]
    ret_payload = {"sales_order_id": receipt["sales_order_id"], "reason": "damaged", "refund_method": "cash",
                   "items": [{"sales_order_item_id": line_id, "quantity": 2, "condition": "resellable"}]}
    assert client.post("/api/sales-returns", headers=staff, json=ret_payload).status_code == 403
    ret = client.post("/api/sales-returns", headers=admin, json=ret_payload)
    assert ret.status_code == 201, ret.text
    assert ret.json()["credit_note_number"].startswith("CN-")
    assert _available(client, admin, prod["id"], wh["warehouse_id"]) == before - 1

    over = dict(ret_payload, items=[{"sales_order_item_id": line_id, "quantity": 2, "condition": "damaged"}])
    assert client.post("/api/sales-returns", headers=admin, json=over).status_code == 400
    returnable = client.get(f"/api/sales-orders/{receipt['sales_order_id']}/returnable", headers=admin).json()
    assert returnable[0]["quantity_returnable"] == 1

    fin = client.get("/api/reports/financials", headers=admin).json()["summary"]
    assert fin["returns_total"] > 0


def test_stock_take_posts_variances(client: TestClient):
    admin = _login(client, "admin", "admin123")
    staff = _login(client, "staff", "staff123")
    prod, wh = _first_stocked(client, admin)
    before = _available(client, admin, prod["id"], wh["warehouse_id"])

    take = client.post("/api/stock-takes", headers=staff, json={"warehouse_id": wh["warehouse_id"]})
    assert take.status_code == 201, take.text
    take = take.json()
    assert client.post("/api/stock-takes", headers=staff, json={"warehouse_id": wh["warehouse_id"]}).status_code == 400
    line = next(ln for ln in take["lines"] if ln["product_id"] == prod["id"])
    assert line["expected_quantity"] == before

    counted = client.patch(
        f"/api/stock-takes/{take['id']}/counts",
        headers=staff,
        json={"lines": [{"line_id": line["id"], "counted_quantity": before - 4}]},
    ).json()
    assert counted["counted_lines"] == 1 and counted["variance_units"] == -4

    assert client.post(f"/api/stock-takes/{take['id']}/complete", headers=staff).status_code == 403
    done = client.post(f"/api/stock-takes/{take['id']}/complete", headers=admin)
    assert done.status_code == 200 and done.json()["status"] == "completed"
    assert _available(client, admin, prod["id"], wh["warehouse_id"]) == before - 4
    assert client.post(f"/api/stock-takes/{take['id']}/complete", headers=admin).status_code == 400


def test_reorder_analytics_notifications_and_search(client: TestClient):
    admin = _login(client, "admin", "admin123")
    staff = _login(client, "staff", "staff123")

    assert client.get("/api/insights/reorder", headers=staff).status_code == 403
    plan = client.get("/api/insights/reorder", params={"include_all": True}, headers=admin)
    assert plan.status_code == 200, plan.text
    items = plan.json()["items"]
    assert items and {"daily_velocity", "days_of_cover", "suggested_quantity", "urgency"} <= set(items[0])

    candidates = [i for i in items if i["supplier_id"]][:2]
    whs = client.get("/api/warehouses", headers=admin).json()
    created = client.post(
        "/api/insights/reorder/purchase-orders",
        headers=admin,
        json={"warehouse_id": whs[0]["id"],
              "items": [{"product_id": c["product_id"], "supplier_id": c["supplier_id"], "quantity": 10} for c in candidates]},
    )
    assert created.status_code == 200, created.text
    assert created.json()["created"][0]["po_number"].startswith("PO-")

    analytics = client.get("/api/insights/analytics", headers=admin)
    assert analytics.status_code == 200, analytics.text
    data = analytics.json()
    assert [c["class"] for c in data["abc_summary"]] == ["A", "B", "C"]
    assert sum(c["products"] for c in data["abc_summary"]) == len(data["products"])
    assert data["summary"]["stock_value"] > 0

    notes = client.get("/api/notifications", headers=admin).json()
    assert notes["total"] == len(notes["items"]) or notes["total"] > 100
    staff_notes = client.get("/api/notifications", headers=staff).json()
    assert all(n["category"] != "finance" for n in staff_notes["items"])

    results = client.get("/api/search", params={"q": "BEV"}, headers=staff).json()
    assert any(r["type"] == "product" for r in results)


def test_product_csv_import(client: TestClient):
    admin = _login(client, "admin", "admin123")
    staff = _login(client, "staff", "staff123")
    whs = client.get("/api/warehouses", headers=admin).json()
    payload = {
        "rows": [
            {"sku": "imp-001", "name": "Imported Rice 25kg", "barcode": "6001", "category": "Imported Grains",
             "cost_price": 20, "retail_price": 30, "warehouse_code": whs[0]["code"], "opening_quantity": 15},
            {"sku": "BEV-1001", "retail_price": 15.5},
            {"sku": "", "name": ""},
            {"sku": "imp-002", "name": "Bad Warehouse", "warehouse_code": "NOPE", "opening_quantity": 3},
        ]
    }
    assert client.post("/api/products/import", headers=staff, json=payload).status_code == 403
    res = client.post("/api/products/import", headers=admin, json=payload)
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["created"], body["updated"], len(body["errors"])) == (1, 1, 2)
    products = {p["sku"]: p for p in client.get("/api/products", headers=admin).json()}
    assert products["IMP-001"]["total_on_hand"] == 15
    assert products["IMP-001"]["category_name"] == "Imported Grains"
    assert float(products["BEV-1001"]["retail_price"]) == 15.5
