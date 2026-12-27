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
  image_url?: string
  is_active: boolean
  created_at: string
  updated_at: string
  total_on_hand: number
  total_reserved: number
  total_available: number
  low_stock: boolean
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock'
  warehouse_breakdown: StockByWarehouse[]
}

export type AdjustmentReason =
  | 'counting_error'
  | 'damaged'
  | 'expired'
  | 'theft'
  | 'found_stock'
  | 'spoiled'
  | 'other'

export interface StockAdjustment {
  id: number
  adjustment_number: string
  product_id: number
  product_sku: string
  product_name: string
  warehouse_id: number
  warehouse_name: string
  bin_id: number | null
  expected_qty: number
  counted_qty: number
  quantity_change: number
  reason: AdjustmentReason | string
  notes: string
  status: 'pending' | 'approved' | 'rejected'
  requested_by_username: string | null
  reviewed_by_username: string | null
  review_notes: string
  reviewed_at: string | null
  created_at: string
}

export interface StockReturn {
  id: number
  return_number: string
  sales_order_id: number | null
  sales_order_number: string | null
  product_id: number
  product_sku: string
  product_name: string
  warehouse_id: number
  warehouse_name: string
  quantity_resellable: number
  quantity_damaged: number
  reason: string
  notes: string
  username: string | null
  created_at: string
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
  damaged_quantity?: number
  balance_after: number
  unit_cost: string | number
  reason?: string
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
  quantity_damaged?: number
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
  delivery_condition?: 'pending' | 'complete' | 'partial' | 'damaged'
  order_date: string
  expected_date: string | null
  received_date: string | null
  subtotal: string | number
  tax_amount: string | number
  shipping_cost: string | number
  total_amount: string | number
  notes: string
  receive_notes?: string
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
    in_stock_count?: number
    low_stock_count: number
    out_of_stock_count?: number
    pending_adjustments_count?: number
    damaged_units_logged?: number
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
    image_url?: string
    unit_of_measure?: string
    available: number
    reorder_level: number
    reorder_quantity: number
    stock_status?: 'in_stock' | 'low_stock' | 'out_of_stock'
  }>
  top_selling_products?: Array<{
    id: number
    sku: string
    name: string
    image_url?: string
    unit_of_measure?: string
    on_hand: number
    units_sold: number
    revenue: number | null
    stock_value: number | null
  }>
  slow_moving_products?: Array<{
    id: number
    sku: string
    name: string
    image_url?: string
    unit_of_measure?: string
    on_hand: number
    units_sold: number
    revenue: number | null
    stock_value: number | null
  }>
  pending_adjustments?: Array<{
    id: number
    adjustment_number: string
    product_sku: string
    product_name: string
    warehouse_name: string
    expected_qty: number
    counted_qty: number
    quantity_change: number
    reason: string
    requested_by: string
    created_at: string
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
    damaged_quantity?: number
    balance_after: number
    reason?: string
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
  }
  expenses_by_category: Array<{ category: string; amount: number }>
  monthly_cashflow: Array<{ month: string; revenue: number; expenses: number; cogs: number }>
}
