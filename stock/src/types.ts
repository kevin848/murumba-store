export type UserRole = 'admin' | 'manager' | 'staff'

export interface SetupStatus {
  needs_setup: boolean
  company_name: string
  counts: {
    skus: number
    warehouses: number
    orders: number
    suppliers: number
    customers: number
  }
}

export interface User {
  id: number
  employee_id: number | null
  username: string
  email: string
  full_name: string
  role: UserRole
  is_active: boolean
  last_login_at: string | null
  created_at: string
}

export interface CompanyProfile {
  id: number
  name: string
  legal_name: string
  tax_id: string
  email: string
  phone: string
  address: string
  currency: string
  fiscal_year_start: string
  default_tax_rate: string | number
  updated_at: string
}

export interface Department {
  id: number
  code: string
  name: string
  description: string
  budget: string | number
  created_at: string
  employee_count: number
}

export interface Employee {
  id: number
  employee_code: string
  full_name: string
  email: string
  phone: string
  department_id: number | null
  department_name: string | null
  job_title: string
  hire_date: string
  salary: string | number
  status: 'active' | 'on_leave' | 'terminated'
  address: string
  emergency_contact: string
  created_at: string
}

export interface StorageBin {
  id: number
  warehouse_id: number
  bin_code: string
  zone: string
  aisle: string
  rack: string
  shelf: string
  description: string
}

export interface Warehouse {
  id: number
  code: string
  name: string
  location: string
  address: string
  manager_name: string
  phone: string
  capacity_units: number
  is_active: boolean
  created_at: string
  total_units_stored: number
  stock_value: string | number
  bins: StorageBin[]
}

export interface Category {
  id: number
  code: string
  name: string
  description: string
}

export interface StockByWarehouse {
  warehouse_id: number
  warehouse_code: string
  warehouse_name: string
  bin_id: number | null
  bin_code: string | null
  quantity_on_hand: number
  quantity_reserved: number
  available_quantity: number
}

export interface Product {
  id: number
  sku: string
  barcode: string
  name: string
  description: string
  category_id: number | null
  category_name: string | null
  unit_of_measure: string
  units_per_case: number
  cost_price: string | number
  wholesale_price: string | number
  retail_price: string | number
  tax_rate: string | number
  reorder_level: number
  reorder_quantity: number
  weight_kg: string | number
  is_active: boolean
  created_at: string
  updated_at: string
  total_on_hand: number
  total_reserved: number
  total_available: number
  low_stock: boolean
  warehouse_breakdown: StockByWarehouse[]
}

export interface StockMovement {
  id: number
  movement_type: string
  product_id: number
  product_sku: string
  product_name: string
  warehouse_id: number
  warehouse_name: string
  reference_type: string
  reference_id: number | null
  quantity_change: number
  balance_after: number
  unit_cost: string | number
  notes: string
  username: string | null
  created_at: string
}

export interface TransferItem {
  id: number
  product_id: number
  product_sku: string
  product_name: string
  quantity: number
}

export interface WarehouseTransfer {
  id: number
  transfer_number: string
  from_warehouse_id: number
  from_warehouse_name: string
  to_warehouse_id: number
  to_warehouse_name: string
  status: 'draft' | 'in_transit' | 'completed' | 'cancelled'
  notes: string
  completed_at: string | null
  created_at: string
  items: TransferItem[]
}

export interface Supplier {
  id: number
  code: string
  company_name: string
  contact_person: string
  email: string
  phone: string
  address: string
  tax_id: string
  payment_terms: string
  lead_time_days: number
  rating: string | number
  status: 'active' | 'inactive'
  notes: string
  created_at: string
}

export interface PurchaseOrderItem {
  id: number
  product_id: number
  product_sku: string
  product_name: string
  quantity_ordered: number
  quantity_received: number
  unit_cost: string | number
  line_total: string | number
}

export interface PurchaseOrder {
  id: number
  po_number: string
  supplier_id: number
  supplier_name: string
  warehouse_id: number
  warehouse_name: string
  status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled'
  order_date: string
  expected_date: string | null
  received_date: string | null
  subtotal: string | number
  tax_amount: string | number
  shipping_cost: string | number
  total_amount: string | number
  notes: string
  created_at: string
  items: PurchaseOrderItem[]
}

export interface Customer {
  id: number
  code: string
  company_name: string
  contact_person: string
  email: string
  phone: string
  billing_address: string
  shipping_address: string
  tax_id: string
  credit_limit: string | number
  payment_terms: string
  customer_tier: 'wholesale' | 'distributor' | 'retail_partner'
  status: 'active' | 'inactive'
  notes: string
  created_at: string
}

export interface SalesOrderItem {
  id: number
  product_id: number
  product_sku: string
  product_name: string
  quantity: number
  unit_price: string | number
  unit_cost_snapshot: string | number
  discount_pct: string | number
  line_total: string | number
}

export interface SalesOrder {
  id: number
  order_number: string
  invoice_number: string
  customer_id: number
  customer_name: string
  warehouse_id: number
  warehouse_name: string
  status: 'draft' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled'
  payment_status: 'unpaid' | 'partial' | 'paid' | 'overdue'
  order_date: string
  due_date: string | null
  subtotal: string | number
  discount_amount: string | number
  tax_amount: string | number
  shipping_fee: string | number
  total_amount: string | number
  amount_paid: string | number
  notes: string
  created_at: string
  items: SalesOrderItem[]
}

export interface Expense {
  id: number
  expense_number: string
  category: string
  vendor_or_payee: string
  department_id: number | null
  department_name: string | null
  warehouse_id: number | null
  warehouse_name: string | null
  amount: string | number
  expense_date: string
  payment_method: string
  status: 'pending' | 'approved' | 'paid'
  reference_no: string
  description: string
  created_at: string
}

export interface AuditLog {
  id: number
  user_id: number | null
  username: string
  user_role: string
  action: string
  entity_type: string
  entity_id: string
  summary: string
  details_json: string
  created_at: string
}

export interface DailyFlowPoint {
  date: string
  label: string
  sales_amount: number | null
  sales_units: number
  stock_in: number
  stock_out: number
}

export interface FlowDistribution {
  stock_in_total: number
  stock_out_total: number
  sales_units_total: number
  sales_amount_total: number | null
  stock_in_by_type: Array<{ type: string; units: number }>
  stock_out_by_type: Array<{ type: string; units: number }>
  sales_by_category: Array<{ category: string; units: number; amount: number | null }>
}

export interface DashboardData {
  kpis: {
    total_skus: number
    total_units: number
    active_warehouses: number
    low_stock_count: number
    pending_purchase_orders: number
    open_sales_orders: number
    total_suppliers: number
    total_customers: number
    total_employees: number
    inventory_cost_value: number | null
    inventory_wholesale_value: number | null
    total_revenue: number | null
    accounts_receivable: number | null
    total_expenses: number | null
  }
  low_stock_items: Array<{
    id: number
    sku: string
    name: string
    available: number
    reorder_level: number
    reorder_quantity: number
  }>
  category_breakdown: Array<{ category: string; units: number; value: number }>
  warehouse_utilization: Array<{
    id: number
    code: string
    name: string
    capacity_units: number
    units_stored: number
    stock_value: number
  }>
  daily_flow: DailyFlowPoint[]
  flow_distribution: FlowDistribution
  recent_movements: Array<{
    id: number
    movement_type: string
    product_sku: string
    product_name: string
    warehouse_name: string
    quantity_change: number
    balance_after: number
    created_at: string
  }>
}

export interface FinancialReport {
  summary: {
    gross_revenue: number
    cogs: number
    gross_profit: number
    gross_margin_pct: number
    operating_expenses: number
    net_profit: number
    net_margin_pct: number
    invoiced_total: number
    tax_collected: number
    shipping_billed: number
    cash_collected: number
    accounts_receivable: number
    procurement_total: number
    inventory_cost_value: number
    inventory_wholesale_value: number
    potential_gross_upside: number
    returns_total?: number
    credit_notes_issued?: number
  }
  expenses_by_category: Array<{ category: string; amount: number }>
  monthly_cashflow: Array<{ month: string; revenue: number; expenses: number; cogs: number }>
}

export type PaymentMethod = 'cash' | 'mobile_money' | 'card' | 'bank_transfer'

export interface PosReceipt {
  id: number
  receipt_number: string
  sales_order_id: number
  order_number: string
  invoice_number: string
  customer_name: string
  warehouse_id: number
  warehouse_name: string
  payment_method: PaymentMethod
  payment_reference: string
  subtotal: string | number
  discount_amount: string | number
  tax_amount: string | number
  total_amount: string | number
  amount_tendered: string | number
  change_due: string | number
  cashier: string
  created_at: string
  items: SalesOrderItem[]
}

export interface SalesReturnItem {
  id: number
  sales_order_item_id: number
  product_id: number
  product_sku: string
  product_name: string
  quantity: number
  condition: 'resellable' | 'damaged'
  unit_price: string | number
  line_total: string | number
}

export interface SalesReturn {
  id: number
  return_number: string
  credit_note_number: string
  sales_order_id: number
  order_number: string
  invoice_number: string
  customer_id: number
  customer_name: string
  warehouse_id: number
  warehouse_name: string
  reason: string
  refund_method: string
  subtotal: string | number
  tax_amount: string | number
  total_amount: string | number
  notes: string
  created_at: string
  items: SalesReturnItem[]
}

export interface ReturnableLine {
  sales_order_item_id: number
  product_id: number
  product_sku: string
  product_name: string
  quantity_sold: number
  quantity_returned: number
  quantity_returnable: number
  unit_price: number
}

export interface StockTakeLine {
  id: number
  product_id: number
  product_sku: string
  product_barcode: string
  product_name: string
  expected_quantity: number
  counted_quantity: number | null
  variance: number | null
  variance_value: string | number | null
  unit_cost: string | number
}

export interface StockTake {
  id: number
  take_number: string
  warehouse_id: number
  warehouse_name: string
  status: 'in_progress' | 'completed' | 'cancelled'
  notes: string
  created_at: string
  completed_at: string | null
  total_lines: number
  counted_lines: number
  variance_units: number
  variance_value: string | number
  lines: StockTakeLine[]
}

export interface ReorderItem {
  product_id: number
  sku: string
  name: string
  category_name: string | null
  unit_of_measure: string
  on_hand: number
  available: number
  on_order: number
  units_sold: number
  daily_velocity: number
  days_of_cover: number | null
  projected_stockout_date: string | null
  reorder_level: number
  reorder_point: number
  suggested_quantity: number
  unit_cost: number
  estimated_cost: number
  supplier_id: number | null
  supplier_name: string | null
  lead_time_days: number
  urgency: 'critical' | 'high' | 'watch' | 'ok'
}

export interface ReorderPlan {
  window_days: number
  cover_days: number
  warehouse_id: number | null
  items: ReorderItem[]
  total_estimated_cost: number
}

export interface ProductAnalyticsRow {
  product_id: number
  sku: string
  name: string
  category_name: string
  units_sold: number
  units_returned: number
  orders: number
  revenue: number
  cogs: number
  gross_profit: number
  margin_pct: number
  on_hand: number
  stock_value: number
  last_sold_at: string | null
  days_since_last_sale: number | null
  abc_class: 'A' | 'B' | 'C'
}

export interface InventoryAnalytics {
  period_days: number
  summary: {
    revenue: number
    cogs: number
    gross_profit: number
    gross_margin_pct: number
    stock_value: number
    inventory_turnover: number
    days_inventory_outstanding: number | null
    returns_value: number
    return_rate_pct: number
    dead_stock_value: number
    dead_stock_products: number
  }
  abc_summary: Array<{ class: 'A' | 'B' | 'C'; products: number; revenue: number; stock_value: number }>
  top_sellers: ProductAnalyticsRow[]
  most_profitable: ProductAnalyticsRow[]
  dead_stock: ProductAnalyticsRow[]
  slow_movers: ProductAnalyticsRow[]
  categories: Array<{ category: string; revenue: number; gross_profit: number; stock_value: number; units_sold: number }>
  products: ProductAnalyticsRow[]
}

export interface AppNotification {
  id: string
  severity: 'critical' | 'warning' | 'info'
  category: string
  title: string
  message: string
  target: string
}

export interface NotificationFeed {
  total: number
  counts: Partial<Record<'critical' | 'warning' | 'info', number>>
  items: AppNotification[]
}

export interface SearchResult {
  type: string
  id: number
  title: string
  subtitle: string
  target: string
}
