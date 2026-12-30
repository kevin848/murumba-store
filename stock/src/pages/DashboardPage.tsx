import { AlertTriangle, Boxes, CheckCircle2, ClipboardCheck, DollarSign, PackageX, ShoppingCart, TrendingDown, TrendingUp, Truck } from 'lucide-react'
import { formatMoney, movementLabel, reasonLabel, statusTone, stockStatusLabel } from '../api'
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
  if (!data) {
    return (
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '48px 20px', color: 'var(--text-muted)', fontSize: 13, fontWeight: 600 }}>
        <span className="erp-spinner" style={{ width: 26, height: 26, borderWidth: 3 }} />
        Loading dashboard metrics…
      </div>
    )
  }
  const { kpis } = data
  const canSeeMoney = role === 'admin' || role === 'manager'
  const outCount = kpis.out_of_stock_count ?? 0
  const pendingCount = kpis.pending_adjustments_count ?? 0
  const damagedCount = kpis.damaged_units_logged ?? 0
  const topSellers = data.top_selling_products ?? []
  const slowMovers = data.slow_moving_products ?? []
  const pendingAdj = data.pending_adjustments ?? []

  return (
    <div>
      {(outCount > 0 || pendingCount > 0) && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderLeft: `4px solid ${outCount > 0 ? 'var(--danger)' : 'var(--warning)'}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
            <strong style={{ fontSize: 13.5 }}>Action needed today:</strong>
            {outCount > 0 && (
              <span style={{ fontSize: 13, color: 'var(--danger)' }}>
                <strong>{outCount}</strong> item{outCount === 1 ? '' : 's'} out of stock
              </span>
            )}
            {kpis.low_stock_count - outCount > 0 && (
              <span style={{ fontSize: 13, color: 'var(--warning)' }}>
                <strong>{kpis.low_stock_count - outCount}</strong> running low
              </span>
            )}
            {pendingCount > 0 && (
              <span style={{ fontSize: 13, color: 'var(--warning)' }}>
                <strong>{pendingCount}</strong> stock count{pendingCount === 1 ? '' : 's'} waiting for approval
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {pendingCount > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('inventory')}>
                <ClipboardCheck size={14} /> Review Counts
              </button>
            )}
            {outCount > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('procurement')}>
                <Truck size={14} /> Order Stock
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid-kpis">
        <StatCard
          label="Items in Catalog"
          value={kpis.total_skus}
          sub={`${kpis.total_units.toLocaleString()} units on shelves · ${kpis.in_stock_count ?? Math.max(0, kpis.total_skus - kpis.low_stock_count)} healthy`}
          icon={<Boxes size={16} color="#0f766e" />}
        />
        <StatCard
          label="Running Low"
          value={kpis.low_stock_count}
          sub={kpis.low_stock_count > 0 ? `${outCount} out of stock right now` : 'Every item is well stocked'}
          icon={kpis.low_stock_count > 0 ? <AlertTriangle size={16} color="#d97706" /> : <CheckCircle2 size={16} color="#059669" />}
        />
        <StatCard
          label="Counts Pending Approval"
          value={pendingCount}
          sub={canSeeMoney ? 'Needs manager sign-off' : 'Your submitted counts'}
          icon={<ClipboardCheck size={16} color={pendingCount > 0 ? '#d97706' : '#059669'} />}
        />
        <StatCard
          label="Deliveries Expected"
          value={kpis.pending_purchase_orders}
          sub={`${kpis.total_suppliers} suppliers · ${damagedCount} damaged logged`}
          icon={<Truck size={16} color="#2563eb" />}
        />
        <StatCard
          label="Open Sales Orders"
          value={kpis.open_sales_orders}
          sub={`${kpis.total_customers} customers`}
          icon={<ShoppingCart size={16} color="#0f766e" />}
        />
        {canSeeMoney && (
          <>
            <StatCard
              label="Money on the Shelves"
              value={formatMoney(kpis.inventory_cost_value, currency)}
              sub={`Sales value: ${formatMoney(kpis.inventory_wholesale_value, currency)}`}
              icon={<DollarSign size={16} color="#0f766e" />}
            />
            <StatCard
              label="Total Sales Revenue"
              value={formatMoney(kpis.total_revenue, currency)}
              sub={`Unpaid invoices: ${formatMoney(kpis.accounts_receivable, currency)}`}
              icon={<TrendingUp size={16} color="#059669" />}
            />
            <StatCard
              label="Recorded Expenses"
              value={formatMoney(kpis.total_expenses, currency)}
              sub={`${kpis.total_employees} active team members`}
              icon={<PackageX size={16} color="#d97706" />}
            />
          </>
        )}
      </div>

      {pendingAdj.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-header">
            <h3 className="card-title">
              {canSeeMoney ? 'Stock Counts Waiting for Approval' : 'Your Pending Count Requests'}
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('inventory')}>
              Open Counts &amp; Approvals
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Item</th>
                  <th>Location</th>
                  <th className="text-right">Expected</th>
                  <th className="text-right">Counted</th>
                  <th className="text-right">Difference</th>
                  <th>Reason</th>
                  <th>Submitted By</th>
                </tr>
              </thead>
              <tbody>
                {pendingAdj.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{a.adjustment_number}</td>
                    <td>
                      <strong>{a.product_name}</strong>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.product_sku}</div>
                    </td>
                    <td>{a.warehouse_name}</td>
                    <td className="text-right">{a.expected_qty}</td>
                    <td className="text-right"><strong>{a.counted_qty}</strong></td>
                    <td className="text-right" style={{ fontWeight: 600, color: a.quantity_change >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {a.quantity_change >= 0 ? `+${a.quantity_change}` : a.quantity_change}
                    </td>
                    <td><Badge tone="warning">{reasonLabel(a.reason)}</Badge></td>
                    <td>{a.requested_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6, color: 'var(--success)' }} />
              Best-Selling Products
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('sales')}>
              View Sales
            </button>
          </div>
          {topSellers.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No completed sales recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Sold</th>
                    <th className="text-right">Left on Shelf</th>
                    {canSeeMoney && <th className="text-right">Sales Value</th>}
                  </tr>
                </thead>
                <tbody>
                  {topSellers.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{item.sku}</div>
                      </td>
                      <td className="text-right"><strong>{item.units_sold.toLocaleString()}</strong></td>
                      <td className="text-right">{item.on_hand.toLocaleString()}</td>
                      {canSeeMoney && <td className="text-right">{formatMoney(item.revenue, currency)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingDown size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6, color: 'var(--warning)' }} />
              Slow-Moving Stock
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('inventory')}>
              Open Catalog
            </button>
          </div>
          {slowMovers.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No stock currently sitting on shelves.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">On Shelf</th>
                    <th className="text-right">Sold</th>
                    {canSeeMoney && <th className="text-right">Cash Tied Up</th>}
                  </tr>
                </thead>
                <tbody>
                  {slowMovers.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{item.sku}</div>
                      </td>
                      <td className="text-right">{item.on_hand.toLocaleString()}</td>
                      <td className="text-right">
                        <Badge tone={item.units_sold === 0 ? 'warning' : 'neutral'}>{item.units_sold}</Badge>
                      </td>
                      {canSeeMoney && <td className="text-right">{formatMoney(item.stock_value, currency)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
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
            <h3 className="card-title">Items to Reorder Soon</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('inventory')}>
              Open Catalog
            </button>
          </div>
          {data.low_stock_items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>All items are above their reorder level.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Status</th>
                    <th className="text-right">Available</th>
                    <th className="text-right">Reorder At</th>
                    <th className="text-right">Suggested Order</th>
                  </tr>
                </thead>
                <tbody>
                  {data.low_stock_items.map((item) => {
                    const st = item.stock_status || (item.available <= 0 ? 'out_of_stock' : 'low_stock')
                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{item.sku}</div>
                        </td>
                        <td><Badge tone={statusTone(st)}>{stockStatusLabel(st)}</Badge></td>
                        <td className="text-right"><strong>{item.available}</strong></td>
                        <td className="text-right">{item.reorder_level}</td>
                        <td className="text-right">{item.reorder_quantity}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Storage Space Used</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('warehouses')}>
              Manage Locations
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
                  <th className="text-right">Units on Shelves</th>
                  {canSeeMoney && <th className="text-right">Cost Value</th>}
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
            <h3 className="card-title">Recent Stock Activity</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('warehouses')}>
              Full History
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Item</th>
                  <th>Location</th>
                  <th className="text-right">Change</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_movements.map((m) => (
                  <tr key={m.id}>
                    <td><Badge tone={statusTone(m.movement_type)}>{movementLabel(m.movement_type)}</Badge></td>
                    <td className="mono">{m.product_sku}</td>
                    <td>{m.warehouse_name}</td>
                    <td className="text-right" style={{ fontWeight: 600 }}>
                      {m.quantity_change !== 0 ? (
                        <span style={{ color: m.quantity_change > 0 ? 'var(--success)' : 'var(--danger)' }}>
                          {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                        </span>
                      ) : m.damaged_quantity ? (
                        <span style={{ color: 'var(--danger)' }}>{m.damaged_quantity} dmg</span>
                      ) : (
                        '0'
                      )}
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
