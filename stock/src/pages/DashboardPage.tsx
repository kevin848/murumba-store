import { AlertTriangle, Boxes, Building2, DollarSign, PackageCheck, ShoppingCart, TrendingUp, Truck } from 'lucide-react'
import { formatMoney, statusTone } from '../api'
import { DistributionCharts } from '../components/DistributionCharts'
import { Badge, StatCard } from '../components/UI'
import type { DashboardData, UserRole } from '../types'

export function DashboardPage({
  data,
  currency,
  role,
  onNavigate,
}: {
  data: DashboardData | null
  currency: string
  role: UserRole
  onNavigate: (tab: string) => void
}) {
  if (!data) return <div className="card">Loading dashboard metrics...</div>
  const { kpis } = data
  const canSeeMoney = role === 'admin' || role === 'manager'

  return (
    <div>
      <div className="grid-kpis">
        <StatCard
          label="Active SKUs"
          value={kpis.total_skus}
          sub={`${kpis.total_units.toLocaleString()} total units on hand`}
          icon={<Boxes size={16} color="#0f766e" />}
        />
        <StatCard
          label="Low Stock Alerts"
          value={kpis.low_stock_count}
          sub={kpis.low_stock_count > 0 ? 'Requires replenishment' : 'All SKUs healthy'}
          icon={<AlertTriangle size={16} color={kpis.low_stock_count > 0 ? '#dc2626' : '#059669'} />}
        />
        <StatCard
          label="Pending Inbound POs"
          value={kpis.pending_purchase_orders}
          sub={`${kpis.total_suppliers} active suppliers`}
          icon={<Truck size={16} color="#2563eb" />}
        />
        <StatCard
          label="Open Sales Orders"
          value={kpis.open_sales_orders}
          sub={`${kpis.total_customers} wholesale accounts`}
          icon={<ShoppingCart size={16} color="#0f766e" />}
        />
        {canSeeMoney && (
          <>
            <StatCard
              label="Inventory Cost Value"
              value={formatMoney(kpis.inventory_cost_value, currency)}
              sub={`Wholesale value: ${formatMoney(kpis.inventory_wholesale_value, currency)}`}
              icon={<PackageCheck size={16} color="#0f766e" />}
            />
            <StatCard
              label="Gross Sales Revenue"
              value={formatMoney(kpis.total_revenue, currency)}
              sub={`A/R Outstanding: ${formatMoney(kpis.accounts_receivable, currency)}`}
              icon={<TrendingUp size={16} color="#059669" />}
            />
            <StatCard
              label="Recorded Expenses"
              value={formatMoney(kpis.total_expenses, currency)}
              sub={`${kpis.total_employees} active employees`}
              icon={<DollarSign size={16} color="#d97706" />}
            />
          </>
        )}
        <StatCard
          label="Warehouses"
          value={kpis.active_warehouses}
          sub="Distribution centers online"
          icon={<Building2 size={16} color="#475569" />}
        />
      </div>

      <DistributionCharts
        dailyFlow={data.daily_flow}
        distribution={data.flow_distribution}
        currency={currency}
        canSeeMoney={canSeeMoney}
      />

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Low Stock Reorder Queue</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('inventory')}>
              Open Stock Catalog
            </button>
          </div>
          {data.low_stock_items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No items below reorder threshold.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th className="text-right">Available</th>
                    <th className="text-right">Reorder At</th>
                    <th className="text-right">Suggested PO</th>
                  </tr>
                </thead>
                <tbody>
                  {data.low_stock_items.map((item) => (
                    <tr key={item.id}>
                      <td className="mono">{item.sku}</td>
                      <td>{item.name}</td>
                      <td className="text-right">
                        <Badge tone="danger">{item.available}</Badge>
                      </td>
                      <td className="text-right">{item.reorder_level}</td>
                      <td className="text-right">{item.reorder_quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Warehouse Capacity &amp; Utilization</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('warehouses')}>
              Manage Warehouses
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {data.warehouse_utilization.map((wh) => {
              const pct = wh.capacity_units > 0 ? Math.min(100, Math.round((wh.units_stored / wh.capacity_units) * 100)) : 0
              return (
                <div key={wh.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                    <div>
                      <strong>{wh.name}</strong> <span className="mono" style={{ color: 'var(--text-muted)' }}>({wh.code})</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {wh.units_stored.toLocaleString()} / {wh.capacity_units.toLocaleString()} units ({pct}%)
                      {canSeeMoney ? ` · ${formatMoney(wh.stock_value, currency)}` : ''}
                    </div>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Stock by Category</h3>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="text-right">Units On Hand</th>
                  {canSeeMoney && <th className="text-right">Cost Valuation</th>}
                </tr>
              </thead>
              <tbody>
                {data.category_breakdown.map((c) => (
                  <tr key={c.category}>
                    <td>{c.category}</td>
                    <td className="text-right">{c.units.toLocaleString()}</td>
                    {canSeeMoney && <td className="text-right">{formatMoney(c.value, currency)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Recent Stock Movements</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('warehouses')}>
              Full Ledger
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>SKU</th>
                  <th>Warehouse</th>
                  <th className="text-right">Change</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_movements.map((m) => (
                  <tr key={m.id}>
                    <td><Badge tone={statusTone(m.movement_type)}>{m.movement_type}</Badge></td>
                    <td className="mono">{m.product_sku}</td>
                    <td>{m.warehouse_name}</td>
                    <td className="text-right" style={{ fontWeight: 600, color: m.quantity_change >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {m.quantity_change >= 0 ? `+${m.quantity_change}` : m.quantity_change}
                    </td>
                    <td className="text-right">{m.balance_after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
