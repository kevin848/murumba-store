# Murumba Company Ltd

Full-stack **Wholesale & Distribution ERP** built with **React + TypeScript + Vite** (`stock/`), **Python 3.12 + FastAPI + SQLAlchemy 2** (`backend/`), and **PostgreSQL 16**.

## Features Included
- **Role-Based Authentication & Access Control (`admin`, `manager`, `staff`)** with JWT tokens and `bcrypt` password hashing
- **Executive Dashboard**: Low-stock reorder queue, warehouse capacity utilization, category valuation, and live stock movements
- **Stock & Products**: Multi-warehouse SKU catalog, case/pack tracking, reorder thresholds, manual cycle-count adjustments, and CSV export
- **Warehouses, Storage Bins & Transfers**: Multi-warehouse tracking, aisle/rack/bin mapping, inter-warehouse transfers (in-transit & immediate), and full stock movement ledger
- **Suppliers & Purchase Orders**: Vendor directory, multi-line PO creation, atomic stock receiving with optional procurement expense logging
- **Customers, Sales Orders & Invoicing**: Wholesale/distributor accounts, stock reservation on confirmation, automatic COGS capture and deduction on shipment, payment tracking, and printable invoices
- **Expenses & Financial P&L Reports**: Operating expenses ledger, Gross Revenue, COGS, Gross/Net Profit & Margin %, Accounts Receivable, Inventory Valuation, and monthly cash flow
- **Point of Sale**: Barcode-scanner checkout, line discounts, cash (with change), mobile money, card and bank-transfer payments, printable receipts, and daily takings by method/cashier
- **Barcodes & Bulk Import**: SKU/barcode lookup, printable Code 128 barcode labels, and CSV product import with preview, auto-created categories and opening stock
- **Smart Reorder**: Sales velocity, days of stock cover, projected stock-out dates and suggested order quantities, with one-click draft POs grouped by supplier
- **Returns & Credit Notes**: Returns against shipped/delivered orders, resellable stock restored to the shelf, damaged items written off, credit notes or refunds reflected in P&L
- **Stock Takes**: Full or per-category counting sessions with barcode-assisted counting, variance review and one-click posting of adjustments
- **Inventory Analytics**: ABC classification, top sellers, most profitable SKUs, dead and slow-moving stock, inventory turnover and category performance
- **Alerts, Global Search & Dark Mode**: Notification bell (low/out-of-stock, overdue invoices, late POs, stale transfers), `Ctrl+K` search across the whole system, and a light/dark theme
- **Company, Employees, Departments & Audit Logs**: Org structure, payroll/staff directory (salary-masked for `staff` role), immutable audit trail, user management, and company profile settings

---

## 1. Configure PostgreSQL

Copy `backend/.env.example` to `backend/.env` and set your PostgreSQL credentials in `DATABASE_URL`:

```ini
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/murumba_stock
```

Sign-in now requires a six-digit email verification code, and **Forgot password?** uses the same mail settings. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` in `backend/.env`. Use port `465` for implicit SSL or `587` for STARTTLS, and set `FRONTEND_URL` to the address users open in their browser. Sign-in codes expire after 5 minutes; reset links expire after 30 minutes. Rerun `init_db.py` after updating the application to create the OTP challenge table.

Initialize the PostgreSQL database (`murumba_stock`), create all tables (also provided in `backend/schema.sql`), and seed initial data:

```powershell
cd c:\Users\user\murumba\backend
.\.venv\Scripts\python.exe init_db.py
```

## 2. Run the Python FastAPI Backend

```powershell
cd c:\Users\user\murumba\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

API docs will be available at `http://127.0.0.1:8000/docs`.

## 3. Run the React Frontend

```powershell
cd c:\Users\user\murumba\stock
npm.cmd run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` directly to `http://127.0.0.1:8000`.

## Demo Accounts (Seeded)
| Role | Username | Password |
| :--- | :--- | :--- |
| Admin | `admin` | `admin123` |
| Manager | `manager` | `manager123` |
| Staff | `staff` | `staff123` |

## Running Backend Tests

```powershell
cd c:\Users\user\murumba\backend
.\.venv\Scripts\python.exe -m pytest -v
```
