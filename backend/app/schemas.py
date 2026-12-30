from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


RoleType = Literal["admin", "manager", "staff"]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Auth & Users ---
class LoginRequest(BaseModel):
    username: str
    password: str


class LoginChallengeResponse(BaseModel):
    otp_required: Literal[True] = True
    challenge_token: str
    destination: str


class LoginOTPVerify(BaseModel):
    challenge_token: str
    code: str = Field(pattern=r"^\d{6}$")


class PasswordResetRequest(BaseModel):
    email: str = Field(min_length=3, max_length=150)


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(min_length=6)


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6)


class InitialSetupRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=150)
    legal_name: str = ""
    tax_id: str = ""
    company_email: str = ""
    company_phone: str = ""
    company_address: str = ""
    currency: str = "USD"
    default_tax_rate: Decimal = Field(default=Decimal("8.00"), ge=0, le=100)
    admin_full_name: str = Field(min_length=2, max_length=150)
    admin_username: str = Field(min_length=3, max_length=60)
    admin_email: str = Field(min_length=3, max_length=150)
    admin_password: str = Field(min_length=6)


class SetupStatusOut(BaseModel):
    needs_setup: bool
    company_name: str
    counts: dict[str, int]


class UserOut(ORMModel):
    id: int
    employee_id: int | None = None
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    email: str
    full_name: str = Field(min_length=2, max_length=150)
    password: str = Field(min_length=6)
    role: RoleType = "staff"
    employee_id: int | None = None


class UserUpdate(BaseModel):
    email: str | None = None
    full_name: str | None = None
    role: RoleType | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6)
    employee_id: int | None = None


# --- Company Profile ---
class CompanyProfileOut(ORMModel):
    id: int
    name: str
    legal_name: str
    tax_id: str
    email: str
    phone: str
    address: str
    currency: str
    fiscal_year_start: str
    default_tax_rate: Decimal
    updated_at: datetime


class CompanyProfileUpdate(BaseModel):
    name: str
    legal_name: str
    tax_id: str
    email: str
    phone: str
    address: str
    currency: str = "USD"
    fiscal_year_start: str = "January"
    default_tax_rate: Decimal = Decimal("8.00")


# --- Departments & Employees ---
class DepartmentCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    description: str = ""
    budget: Decimal = Decimal("0.00")


class DepartmentUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    budget: Decimal | None = None


class DepartmentOut(ORMModel):
    id: int
    code: str
    name: str
    description: str
    budget: Decimal
    created_at: datetime
    employee_count: int = 0


class EmployeeCreate(BaseModel):
    employee_code: str = ""
    full_name: str = Field(min_length=2, max_length=150)
    email: str
    phone: str = ""
    department_id: int | None = None
    job_title: str
    hire_date: date = Field(default_factory=date.today)
    salary: Decimal = Decimal("0.00")
    status: Literal["active", "on_leave", "terminated"] = "active"
    address: str = ""
    emergency_contact: str = ""


class EmployeeUpdate(BaseModel):
    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    department_id: int | None = None
    job_title: str | None = None
    hire_date: date | None = None
    salary: Decimal | None = None
    status: Literal["active", "on_leave", "terminated"] | None = None
    address: str | None = None
    emergency_contact: str | None = None


class EmployeeOut(ORMModel):
    id: int
    employee_code: str
    full_name: str
    email: str
    phone: str
    department_id: int | None = None
    department_name: str | None = None
    job_title: str
    hire_date: date
    salary: Decimal
    status: str
    address: str
    emergency_contact: str
    created_at: datetime


# --- Warehouses & Storage Bins ---
class StorageBinCreate(BaseModel):
    bin_code: str = Field(min_length=1, max_length=40)
    zone: str = "General"
    aisle: str = ""
    rack: str = ""
    shelf: str = ""
    description: str = ""


class StorageBinOut(ORMModel):
    id: int
    warehouse_id: int
    bin_code: str
    zone: str
    aisle: str
    rack: str
    shelf: str
    description: str


class WarehouseCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=150)
    location: str
    address: str = ""
    manager_name: str = ""
    phone: str = ""
    capacity_units: int = 10000
    is_active: bool = True


class WarehouseUpdate(BaseModel):
    name: str | None = None
    location: str | None = None
    address: str | None = None
    manager_name: str | None = None
    phone: str | None = None
    capacity_units: int | None = None
    is_active: bool | None = None


class WarehouseOut(ORMModel):
    id: int
    code: str
    name: str
    location: str
    address: str
    manager_name: str
    phone: str
    capacity_units: int
    is_active: bool
    created_at: datetime
    total_units_stored: int = 0
    stock_value: Decimal = Decimal("0.00")
    bins: list[StorageBinOut] = []


# --- Categories & Products ---
class CategoryCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    description: str = ""


class CategoryOut(ORMModel):
    id: int
    code: str
    name: str
    description: str


class ProductCreate(BaseModel):
    sku: str | None = Field(default=None, min_length=2, max_length=60)
    barcode: str = ""
    name: str = Field(min_length=2, max_length=200)
    description: str = ""
    category_id: int | None = None
    unit_of_measure: str = "case"
    units_per_case: int = 1
    cost_price: Decimal = Decimal("0.00")
    wholesale_price: Decimal = Decimal("0.00")
    retail_price: Decimal = Decimal("0.00")
    tax_rate: Decimal = Decimal("0.00")
    reorder_level: int = 10
    reorder_quantity: int = 50
    weight_kg: Decimal = Decimal("0.000")
    image_url: str = ""
    is_active: bool = True
    initial_warehouse_id: int | None = None
    initial_quantity: int = 0
    initial_bin_id: int | None = None


class ProductUpdate(BaseModel):
    barcode: str | None = None
    name: str | None = None
    description: str | None = None
    category_id: int | None = None
    unit_of_measure: str | None = None
    units_per_case: int | None = None
    cost_price: Decimal | None = None
    wholesale_price: Decimal | None = None
    retail_price: Decimal | None = None
    tax_rate: Decimal | None = None
    reorder_level: int | None = None
    reorder_quantity: int | None = None
    weight_kg: Decimal | None = None
    image_url: str | None = None
    is_active: bool | None = None


class StockByWarehouseOut(BaseModel):
    warehouse_id: int
    warehouse_code: str
    warehouse_name: str
    bin_id: int | None = None
    bin_code: str | None = None
    quantity_on_hand: int
    quantity_reserved: int
    available_quantity: int


class ProductOut(ORMModel):
    id: int
    sku: str
    barcode: str
    name: str
    description: str
    category_id: int | None = None
    category_name: str | None = None
    unit_of_measure: str
    units_per_case: int
    cost_price: Decimal
    wholesale_price: Decimal
    retail_price: Decimal
    tax_rate: Decimal
    reorder_level: int
    reorder_quantity: int
    weight_kg: Decimal
    image_url: str = ""
    is_active: bool
    created_at: datetime
    updated_at: datetime
    total_on_hand: int = 0
    total_reserved: int = 0
    total_available: int = 0
    low_stock: bool = False
    stock_status: Literal["in_stock", "low_stock", "out_of_stock"] = "out_of_stock"
    warehouse_breakdown: list[StockByWarehouseOut] = []


# --- Stock Adjustments & Movements & Transfers ---
AdjustmentReason = Literal[
    "counting_error",
    "damaged",
    "expired",
    "theft",
    "found_stock",
    "spoiled",
    "other",
]

StockOutType = Literal["internal_use", "dispatch", "damaged"]


class StockAdjustmentRequest(BaseModel):
    product_id: int
    warehouse_id: int
    bin_id: int | None = None
    quantity_change: int | None = None
    counted_qty: int | None = Field(default=None, ge=0)
    movement_type: Literal["adjustment", "receive", "return"] = "adjustment"
    reason: AdjustmentReason = "counting_error"
    notes: str = ""
    require_approval: bool = False


class StockAdjustmentReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    review_notes: str = ""


class StockAdjustmentOut(ORMModel):
    id: int
    adjustment_number: str
    product_id: int
    product_sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    bin_id: int | None = None
    expected_qty: int
    counted_qty: int
    quantity_change: int
    reason: str
    notes: str
    status: Literal["pending", "approved", "rejected"]
    requested_by_username: str | None = None
    reviewed_by_username: str | None = None
    review_notes: str = ""
    reviewed_at: datetime | None = None
    created_at: datetime


class StockOutRequest(BaseModel):
    product_id: int
    warehouse_id: int
    quantity: int = Field(gt=0)
    movement_type: StockOutType = "internal_use"
    reason: str = "internal_use"
    notes: str = ""


class StockReturnCreate(BaseModel):
    sales_order_id: int | None = None
    product_id: int
    warehouse_id: int
    quantity_resellable: int = Field(default=0, ge=0)
    quantity_damaged: int = Field(default=0, ge=0)
    reason: str = "customer_return"
    notes: str = ""


class StockReturnOut(ORMModel):
    id: int
    return_number: str
    sales_order_id: int | None = None
    sales_order_number: str | None = None
    product_id: int
    product_sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    quantity_resellable: int
    quantity_damaged: int
    reason: str
    notes: str
    username: str | None = None
    created_at: datetime


class StockMovementOut(ORMModel):
    id: int
    movement_type: str
    product_id: int
    product_sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    reference_type: str
    reference_id: int | None = None
    quantity_change: int
    damaged_quantity: int = 0
    balance_after: int
    unit_cost: Decimal
    reason: str = ""
    notes: str
    username: str | None = None
    created_at: datetime


class TransferItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class WarehouseTransferCreate(BaseModel):
    from_warehouse_id: int
    to_warehouse_id: int
    notes: str = ""
    complete_immediately: bool = False
    items: list[TransferItemCreate] = Field(min_length=1)


class TransferItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int


class WarehouseTransferOut(ORMModel):
    id: int
    transfer_number: str
    from_warehouse_id: int
    from_warehouse_name: str
    to_warehouse_id: int
    to_warehouse_name: str
    status: str
    notes: str
    completed_at: datetime | None = None
    created_at: datetime
    items: list[TransferItemOut] = []


# --- Suppliers & Purchase Orders ---
class SupplierCreate(BaseModel):
    code: str = ""
    company_name: str = Field(min_length=2, max_length=180)
    contact_person: str = ""
    email: str = ""
    phone: str = ""
    address: str = ""
    tax_id: str = ""
    payment_terms: str = "Net 30"
    lead_time_days: int = 7
    rating: Decimal = Decimal("4.5")
    status: Literal["active", "inactive"] = "active"
    notes: str = ""


class SupplierUpdate(BaseModel):
    company_name: str | None = None
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    tax_id: str | None = None
    payment_terms: str | None = None
    lead_time_days: int | None = None
    rating: Decimal | None = None
    status: Literal["active", "inactive"] | None = None
    notes: str | None = None


class SupplierOut(ORMModel):
    id: int
    code: str
    company_name: str
    contact_person: str
    email: str
    phone: str
    address: str
    tax_id: str
    payment_terms: str
    lead_time_days: int
    rating: Decimal
    status: str
    notes: str
    created_at: datetime


class PurchaseOrderItemCreate(BaseModel):
    product_id: int
    quantity_ordered: int = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)


class PurchaseOrderCreate(BaseModel):
    supplier_id: int
    warehouse_id: int
    order_date: date = Field(default_factory=date.today)
    expected_date: date | None = None
    tax_rate: Decimal = Decimal("0.00")
    shipping_cost: Decimal = Decimal("0.00")
    status: Literal["draft", "ordered"] = "ordered"
    notes: str = ""
    items: list[PurchaseOrderItemCreate] = Field(min_length=1)


class PurchaseOrderReceiveItem(BaseModel):
    item_id: int
    quantity_to_receive: int = Field(default=0, ge=0)
    quantity_damaged: int = Field(default=0, ge=0)


class PurchaseOrderReceiveRequest(BaseModel):
    items: list[PurchaseOrderReceiveItem] | None = None
    record_expense: bool = False
    notes: str = ""


class PurchaseOrderItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity_ordered: int
    quantity_received: int
    quantity_damaged: int = 0
    unit_cost: Decimal
    line_total: Decimal


class PurchaseOrderOut(ORMModel):
    id: int
    po_number: str
    supplier_id: int
    supplier_name: str
    warehouse_id: int
    warehouse_name: str
    status: str
    delivery_condition: str = "pending"
    order_date: date
    expected_date: date | None = None
    received_date: date | None = None
    subtotal: Decimal
    tax_amount: Decimal
    shipping_cost: Decimal
    total_amount: Decimal
    notes: str
    receive_notes: str = ""
    created_at: datetime
    items: list[PurchaseOrderItemOut] = []


# --- Customers & Sales Orders ---
class CustomerCreate(BaseModel):
    code: str = ""
    company_name: str = Field(min_length=2, max_length=180)
    contact_person: str = ""
    email: str = ""
    phone: str = ""
    billing_address: str = ""
    shipping_address: str = ""
    tax_id: str = ""
    credit_limit: Decimal = Decimal("25000.00")
    payment_terms: str = "Net 30"
    customer_tier: Literal["wholesale", "distributor", "retail_partner"] = "wholesale"
    status: Literal["active", "inactive"] = "active"
    notes: str = ""


class CustomerUpdate(BaseModel):
    company_name: str | None = None
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    billing_address: str | None = None
    shipping_address: str | None = None
    tax_id: str | None = None
    credit_limit: Decimal | None = None
    payment_terms: str | None = None
    customer_tier: Literal["wholesale", "distributor", "retail_partner"] | None = None
    status: Literal["active", "inactive"] | None = None
    notes: str | None = None


class CustomerOut(ORMModel):
    id: int
    code: str
    company_name: str
    contact_person: str
    email: str
    phone: str
    billing_address: str
    shipping_address: str
    tax_id: str
    credit_limit: Decimal
    payment_terms: str
    customer_tier: str
    status: str
    notes: str
    created_at: datetime


class SalesOrderItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_price: Decimal = Field(ge=0)
    discount_pct: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)


class SalesOrderCreate(BaseModel):
    customer_id: int
    warehouse_id: int
    order_date: date = Field(default_factory=date.today)
    due_date: date | None = None
    tax_rate: Decimal = Decimal("8.00")
    shipping_fee: Decimal = Decimal("0.00")
    status: Literal["draft", "confirmed"] = "confirmed"
    notes: str = ""
    items: list[SalesOrderItemCreate] = Field(min_length=1)


class SalesOrderStatusUpdate(BaseModel):
    status: Literal["draft", "confirmed", "packed", "shipped", "delivered", "cancelled"]
    restock_condition: Literal["resell", "damaged_discard"] = "resell"
    notes: str = ""


class SalesOrderPaymentUpdate(BaseModel):
    amount_paid: Decimal = Field(ge=0)


class SalesOrderItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int
    unit_price: Decimal
    unit_cost_snapshot: Decimal
    discount_pct: Decimal
    line_total: Decimal


class SalesOrderOut(ORMModel):
    id: int
    order_number: str
    invoice_number: str
    customer_id: int
    customer_name: str
    warehouse_id: int
    warehouse_name: str
    status: str
    payment_status: str
    order_date: date
    due_date: date | None = None
    subtotal: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    shipping_fee: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    notes: str
    created_at: datetime
    items: list[SalesOrderItemOut] = []


# --- Expenses & Audit ---
class ExpenseCreate(BaseModel):
    category: Literal["rent", "utilities", "payroll", "logistics", "maintenance", "marketing", "procurement", "other"]
    vendor_or_payee: str
    department_id: int | None = None
    warehouse_id: int | None = None
    amount: Decimal = Field(ge=0)
    expense_date: date = Field(default_factory=date.today)
    payment_method: Literal["bank_transfer", "card", "cash", "check"] = "bank_transfer"
    status: Literal["pending", "approved", "paid"] = "paid"
    reference_no: str = ""
    description: str = ""


class ExpenseUpdate(BaseModel):
    category: Literal["rent", "utilities", "payroll", "logistics", "maintenance", "marketing", "procurement", "other"] | None = None
    vendor_or_payee: str | None = None
    department_id: int | None = None
    warehouse_id: int | None = None
    amount: Decimal | None = Field(default=None, ge=0)
    payment_method: Literal["bank_transfer", "card", "cash", "check"] | None = None
    status: Literal["pending", "approved", "paid"] | None = None
    description: str | None = None
    reference_no: str | None = None


class ExpenseOut(ORMModel):
    id: int
    expense_number: str
    category: str
    vendor_or_payee: str
    department_id: int | None = None
    department_name: str | None = None
    warehouse_id: int | None = None
    warehouse_name: str | None = None
    amount: Decimal
    expense_date: date
    payment_method: str
    status: str
    reference_no: str
    description: str
    created_at: datetime


class AuditLogOut(ORMModel):
    id: int
    user_id: int | None = None
    username: str
    user_role: str
    action: str
    entity_type: str
    entity_id: str
    summary: str
    details_json: str
    created_at: datetime
