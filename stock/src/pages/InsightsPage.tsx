import { useEffect, useMemo, useState } from 'react'
import { Download, PackagePlus, RefreshCw } from 'lucide-react'
import { apiRequest, downloadCsv, formatMoney } from '../api'
import { Badge, StatCard } from '../components/UI'
import type { InventoryAnalytics, ProductAnalyticsRow, ReorderPlan, Warehouse } from '../types'

const URGENCY_TONE = { critical: 'danger', high: 'warning', watch: 'info', ok: 'success' } as const
const ABC_TONE = { A: 'success', B: 'info', C: 'neutral' } as const

function ProductTable({ rows, currency, mode }: { rows: ProductAnalyticsRow[]; currency: string; mode: 'sales' | 'stock' }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          {mode === 'sales' ? (
            <tr><th>Product</th><th>ABC</th><th className="text-right">Units</th><th className="text-right">Revenue</th><th className="text-right">Profit</th><th className="text-right">Margin</th></tr>
          ) : (
            <tr><th>Product</th><th className="text-right">On hand</th><th className="text-right">Stock value</th><th className="text-right">Units sold</th><th className="text-right">Last sale</th></tr>
          )}
        </thead>
        <tbody>
          {rows.map((r) => mode === 'sales' ? (
            <tr key={r.product_id}>
              <td><strong>{r.name}</strong><br /><span className="mono">{r.sku}</span></td>
              <td><Badge tone={ABC_TONE[r.abc_class]}>{r.abc_class}</Badge></td>
              <td className="text-right">{r.units_sold}</td>
              <td className="text-right">{formatMoney(r.revenue, currency)}</td>
              <td className="text-right">{formatMoney(r.gross_profit, currency)}</td>
              <td className="text-right">{r.margin_pct.toFixed(1)}%</td>
            </tr>
          ) : (
            <tr key={r.product_id}>
              <td><strong>{r.name}</strong><br /><span className="mono">{r.sku}</span></td>
              <td className="text-right">{r.on_hand}</td>
              <td className="text-right">{formatMoney(r.stock_value, currency)}</td>
              <td className="text-right">{r.units_sold}</td>
              <td className="text-right">{r.days_since_last_sale === null ? 'Never' : `${r.days_since_last_sale}d ago`}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Nothing to show.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function InsightsPage({ warehouses, currency, onReload, onNavigate }: {
  warehouses: Warehouse[]
  currency: string
  onReload: () => Promise<void>
  onNavigate: (tab: string) => void
}) {
  const [tab, setTab] = useState<'reorder' | 'analytics'>('reorder')
  const [windowDays, setWindowDays] = useState(30)
  const [coverDays, setCoverDays] = useState(30)
  const [warehouseId, setWarehouseId] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [plan, setPlan] = useState<ReorderPlan | null>(null)
  const [selected, setSelected] = useState<Record<number, boolean>>({})
  const [qty, setQty] = useState<Record<number, string>>({})
  const [period, setPeriod] = useState(90)
  const [analytics, setAnalytics] = useState<InventoryAnalytics | null>(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [saving, setSaving] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const params = new URLSearchParams({ window_days: String(windowDays), cover_days: String(coverDays), include_all: String(showAll) })
    if (warehouseId) params.set('warehouse_id', warehouseId)
    apiRequest<ReorderPlan>(`/api/insights/reorder?${params}`)
      .then((p) => {
        setPlan(p)
        setSelected(Object.fromEntries(p.items.filter((i) => i.suggested_quantity > 0 && i.supplier_id).map((i) => [i.product_id, true])))
        setQty(Object.fromEntries(p.items.map((i) => [i.product_id, String(i.suggested_quantity)])))
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load reorder plan'))
  }, [windowDays, coverDays, warehouseId, showAll, version])

  useEffect(() => {
    apiRequest<InventoryAnalytics>(`/api/insights/analytics?days=${period}`)
      .then(setAnalytics)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'))
  }, [period, version])

  const chosen = useMemo(
    () => (plan?.items ?? []).filter((i) => selected[i.product_id] && i.supplier_id && Number(qty[i.product_id]) > 0),
    [plan, selected, qty],
  )
  const chosenCost = chosen.reduce((a, i) => a + Number(qty[i.product_id]) * i.unit_cost, 0)
  const supplierCount = new Set(chosen.map((i) => i.supplier_id)).size

  const createPOs = async () => {
    const target = warehouseId || String(warehouses.find((w) => w.is_active)?.id ?? '')
    if (!target) return
    setSaving(true)
    setError('')
    setInfo('')
    try {
      const res = await apiRequest<{ created: Array<{ po_number: string; supplier_name: string }> }>('/api/insights/reorder/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          warehouse_id: Number(target),
          items: chosen.map((i) => ({ product_id: i.product_id, supplier_id: i.supplier_id, quantity: Number(qty[i.product_id]), unit_cost: i.unit_cost })),
        }),
      })
      setInfo(`Created draft ${res.created.map((c) => `${c.po_number} (${c.supplier_name})`).join(', ')}. Review and send them from Suppliers & POs.`)
      setVersion((v) => v + 1)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create purchase orders')
    } finally {
      setSaving(false)
    }
  }

  const s = analytics?.summary

  return (
    <div>
      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'reorder' ? 'active' : ''}`} onClick={() => setTab('reorder')}>Smart reorder</button>
        <button type="button" className={`tab-btn ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>Inventory analytics</button>
      </div>
      {error && <div className="alert-error">{error}</div>}
      {info && <div className="alert-success">{info} <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('procurement')}>Open POs</button></div>}

      {tab === 'reorder' && (
        <>
          <div className="toolbar">
            <div className="toolbar-left">
              <select className="select" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                <option value="">All warehouses</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
              </select>
              <label className="inline-field">Sales history
                <select className="select" value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
                  {[14, 30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} days</option>)}
                </select>
              </label>
              <label className="inline-field">Cover for
                <select className="select" value={coverDays} onChange={(e) => setCoverDays(Number(e.target.value))}>
                  {[7, 14, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}
                </select>
              </label>
              <label className="inline-field"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show healthy items</label>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setVersion((v) => v + 1)}><RefreshCw size={15} /></button>
              <button type="button" className="btn btn-primary" disabled={saving || chosen.length === 0} onClick={createPOs}>
                <PackagePlus size={15} /> Draft {supplierCount || ''} PO{supplierCount === 1 ? '' : 's'} · {formatMoney(chosenCost, currency)}
              </button>
            </div>
          </div>
          <div className="grid-kpis" style={{ marginBottom: 16 }}>
            <StatCard label="Critical" value={plan?.items.filter((i) => i.urgency === 'critical').length ?? 0} sub="Out of stock or runs out before resupply" />
            <StatCard label="Needs reorder" value={plan?.items.filter((i) => i.suggested_quantity > 0).length ?? 0} />
            <StatCard label="Suggested spend" value={formatMoney(plan?.total_estimated_cost ?? 0, currency)} />
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th></th><th>Product</th><th>Urgency</th><th className="text-right">Available</th><th className="text-right">On order</th><th className="text-right">Sold/day</th><th className="text-right">Days left</th><th>Supplier</th><th style={{ width: 110 }}>Order qty</th><th className="text-right">Cost</th></tr></thead>
                <tbody>
                  {(plan?.items ?? []).map((i) => (
                    <tr key={i.product_id}>
                      <td><input type="checkbox" aria-label={`Select ${i.sku}`} disabled={!i.supplier_id} checked={!!selected[i.product_id]} onChange={(e) => setSelected((s2) => ({ ...s2, [i.product_id]: e.target.checked }))} /></td>
                      <td><strong>{i.name}</strong><br /><span className="mono">{i.sku}</span></td>
                      <td><Badge tone={URGENCY_TONE[i.urgency]}>{i.urgency}</Badge></td>
                      <td className="text-right">{i.available}</td>
                      <td className="text-right">{i.on_order}</td>
                      <td className="text-right">{i.daily_velocity}</td>
                      <td className="text-right">{i.days_of_cover === null ? 'No sales' : `${i.days_of_cover}d`}{i.projected_stockout_date && <><br /><small style={{ color: 'var(--text-muted)' }}>{i.projected_stockout_date}</small></>}</td>
                      <td>{i.supplier_name ?? <em>None</em>}<br /><small style={{ color: 'var(--text-muted)' }}>{i.lead_time_days}d lead</small></td>
                      <td><input className="input" type="number" min={0} value={qty[i.product_id] ?? ''} onChange={(e) => setQty((q) => ({ ...q, [i.product_id]: e.target.value }))} /></td>
                      <td className="text-right">{formatMoney(Number(qty[i.product_id] || 0) * i.unit_cost, currency)}</td>
                    </tr>
                  ))}
                  {plan && plan.items.length === 0 && <tr><td colSpan={10} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Stock levels are healthy. Nothing needs reordering.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'analytics' && (
        <>
          <div className="toolbar">
            <div className="toolbar-left">
              <label className="inline-field">Period
                <select className="select" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
                  {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
                </select>
              </label>
            </div>
            <button type="button" className="btn btn-secondary" disabled={!analytics} onClick={() => analytics && downloadCsv(`product-analytics-${period}d.csv`,
              ['SKU', 'Product', 'Category', 'ABC', 'Units sold', 'Units returned', 'Revenue', 'COGS', 'Gross profit', 'Margin %', 'On hand', 'Stock value', 'Days since last sale'],
              analytics.products.map((r) => [r.sku, r.name, r.category_name, r.abc_class, r.units_sold, r.units_returned, r.revenue, r.cogs, r.gross_profit, r.margin_pct, r.on_hand, r.stock_value, r.days_since_last_sale ?? '']))}>
              <Download size={15} /> Export
            </button>
          </div>
          {s && analytics && (
            <>
              <div className="grid-kpis" style={{ marginBottom: 16 }}>
                <StatCard label="Net sales" value={formatMoney(s.revenue, currency)} sub={`Returns ${formatMoney(s.returns_value, currency)} (${s.return_rate_pct}%)`} />
                <StatCard label="Gross profit" value={formatMoney(s.gross_profit, currency)} sub={`${s.gross_margin_pct}% margin`} />
                <StatCard label="Inventory turnover" value={`${s.inventory_turnover}x`} sub={s.days_inventory_outstanding ? `${s.days_inventory_outstanding} days of inventory` : 'No sales in period'} />
                <StatCard label="Dead stock" value={formatMoney(s.dead_stock_value, currency)} sub={`${s.dead_stock_products} products unsold ${period}+ days`} />
              </div>
              <div className="grid-3" style={{ marginBottom: 16 }}>
                {analytics.abc_summary.map((c) => (
                  <div className="card abc-card" key={c.class}>
                    <div className="card-header"><div className="card-title">Class {c.class}</div><Badge tone={ABC_TONE[c.class]}>{c.products} products</Badge></div>
                    <div className="stat-value">{formatMoney(c.revenue, currency)}</div>
                    <div className="stat-sub">{c.class === 'A' ? 'Top 80% of revenue. Never run out.' : c.class === 'B' ? 'Next 15% of revenue. Review monthly.' : 'Last 5% of revenue. Keep lean.'} Stock held: {formatMoney(c.stock_value, currency)}</div>
                  </div>
                ))}
              </div>
              <div className="grid-2" style={{ marginBottom: 16 }}>
                <div className="card"><div className="card-header"><div className="card-title">Top sellers</div></div><ProductTable rows={analytics.top_sellers} currency={currency} mode="sales" /></div>
                <div className="card"><div className="card-header"><div className="card-title">Most profitable</div></div><ProductTable rows={analytics.most_profitable} currency={currency} mode="sales" /></div>
              </div>
              <div className="grid-2" style={{ marginBottom: 16 }}>
                <div className="card"><div className="card-header"><div className="card-title">Dead stock</div><span className="stat-sub">No sales in {period}+ days</span></div><ProductTable rows={analytics.dead_stock} currency={currency} mode="stock" /></div>
                <div className="card"><div className="card-header"><div className="card-title">Slow movers</div><span className="stat-sub">Sold less than 10% of stock on hand</span></div><ProductTable rows={analytics.slow_movers} currency={currency} mode="stock" /></div>
              </div>
              <div className="card">
                <div className="card-header"><div className="card-title">Category performance</div></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Category</th><th className="text-right">Units sold</th><th className="text-right">Revenue</th><th className="text-right">Gross profit</th><th className="text-right">Stock value</th></tr></thead>
                    <tbody>
                      {analytics.categories.map((c) => (
                        <tr key={c.category}><td>{c.category}</td><td className="text-right">{c.units_sold}</td><td className="text-right">{formatMoney(c.revenue, currency)}</td><td className="text-right">{formatMoney(c.gross_profit, currency)}</td><td className="text-right">{formatMoney(c.stock_value, currency)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
