import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, CreditCard, Minus, Plus, Printer, ScanBarcode, Smartphone, Trash2, Landmark } from 'lucide-react'
import { apiRequest, formatMoney } from '../api'
import { Badge, Modal, StatCard } from '../components/UI'
import type { CompanyProfile, Customer, PaymentMethod, PosReceipt, Product, Warehouse } from '../types'

interface CartLine { product: Product; quantity: number; discountPct: number }

const METHODS: Array<{ id: PaymentMethod; label: string; icon: typeof Banknote }> = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'mobile_money', label: 'Mobile Money', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'bank_transfer', label: 'Bank', icon: Landmark },
]

function availableIn(p: Product, warehouseId: number): number {
  const row = p.warehouse_breakdown.find((w) => w.warehouse_id === warehouseId)
  return row ? row.quantity_on_hand - row.quantity_reserved : 0
}

export function PosPage({ products, warehouses, customers, company, currency, onReload }: {
  products: Product[]
  warehouses: Warehouse[]
  customers: Customer[]
  company: CompanyProfile | null
  currency: string
  onReload: () => Promise<void>
}) {
  const activeWarehouses = warehouses.filter((w) => w.is_active)
  const [warehouseId, setWarehouseId] = useState<number>(activeWarehouses[0]?.id ?? 0)
  const [scan, setScan] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerId, setCustomerId] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [tendered, setTendered] = useState('')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [receipt, setReceipt] = useState<PosReceipt | null>(null)
  const [recent, setRecent] = useState<PosReceipt[]>([])
  const scanRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    apiRequest<PosReceipt[]>('/api/pos/receipts?limit=15').then(setRecent).catch(() => undefined)
  }, [receipt])

  const addProduct = (p: Product) => {
    setError('')
    const inCart = cart.find((l) => l.product.id === p.id)?.quantity ?? 0
    if (inCart + 1 > availableIn(p, warehouseId)) {
      setError(`Only ${availableIn(p, warehouseId)} ${p.unit_of_measure} of ${p.name} available in this warehouse.`)
      return
    }
    setCart((c) => {
      const existing = c.find((l) => l.product.id === p.id)
      if (existing) return c.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l))
      return [...c, { product: p, quantity: 1, discountPct: 0 }]
    })
  }

  const handleScan = async () => {
    const code = scan.trim()
    if (!code) return
    setScan('')
    const local = products.find((p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase())
    if (local) {
      addProduct(local)
      return
    }
    try {
      addProduct(await apiRequest<Product>(`/api/products/lookup?code=${encodeURIComponent(code)}`))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product not found')
    }
  }

  const setQty = (id: number, qty: number) => {
    setCart((c) => c.map((l) => (l.product.id === id ? { ...l, quantity: Math.max(1, qty) } : l)))
  }

  const totals = useMemo(() => {
    let subtotal = 0
    let discount = 0
    let tax = 0
    for (const l of cart) {
      const gross = l.quantity * Number(l.product.retail_price)
      const disc = gross * (l.discountPct / 100)
      subtotal += gross - disc
      discount += disc
      tax += (gross - disc) * (Number(l.product.tax_rate) / 100)
    }
    return { subtotal, discount, tax, total: subtotal + tax }
  }, [cart])

  const changeDue = method === 'cash' && tendered ? Number(tendered) - totals.total : 0
  const quickProducts = products
    .filter((p) => p.is_active && availableIn(p, warehouseId) > 0)
    .filter((p) => {
      const q = scan.trim().toLowerCase()
      return !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q)
    })
    .slice(0, 12)

  const checkout = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await apiRequest<PosReceipt>('/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          warehouse_id: warehouseId,
          customer_id: customerId ? Number(customerId) : null,
          payment_method: method,
          payment_reference: reference,
          amount_tendered: method === 'cash' && tendered ? Number(tendered) : null,
          items: cart.map((l) => ({ product_id: l.product.id, quantity: l.quantity, discount_pct: l.discountPct })),
        }),
      })
      setReceipt(res)
      setCart([])
      setTendered('')
      setReference('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed')
    } finally {
      setSaving(false)
      scanRef.current?.focus()
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const todays = recent.filter((r) => r.created_at.slice(0, 10) === today)

  return (
    <div>
      <div className="grid-kpis" style={{ marginBottom: 18 }}>
        <StatCard label="Sales today" value={formatMoney(todays.reduce((a, r) => a + Number(r.total_amount), 0), currency)} sub={`${todays.length} receipts (last 15 loaded)`} />
        <StatCard label="Items in cart" value={cart.reduce((a, l) => a + l.quantity, 0)} sub={`${cart.length} product lines`} />
        <StatCard label="Cart total" value={formatMoney(totals.total, currency)} sub={`Tax ${formatMoney(totals.tax, currency)}`} />
      </div>
      {error && <div className="alert-error">{error}</div>}
      <div className="pos-layout">
        <div className="card">
          <div className="card-header">
            <div className="card-title">Scan or search</div>
            <select className="select" style={{ maxWidth: 240 }} value={warehouseId} onChange={(e) => { setWarehouseId(Number(e.target.value)); setCart([]) }}>
              {activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
            </select>
          </div>
          <div className="pos-scan">
            <ScanBarcode size={20} />
            <input
              ref={scanRef}
              autoFocus
              className="input"
              placeholder="Scan a barcode or type SKU / name, then press Enter"
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleScan() }}
            />
          </div>
          <div className="pos-grid">
            {quickProducts.map((p) => (
              <button type="button" key={p.id} className="pos-tile" onClick={() => addProduct(p)}>
                <strong>{p.name}</strong>
                <span className="mono">{p.sku}</span>
                <span className="pos-tile-foot">
                  <b>{formatMoney(p.retail_price, currency)}</b>
                  <Badge tone={availableIn(p, warehouseId) <= p.reorder_level ? 'warning' : 'success'}>{availableIn(p, warehouseId)} left</Badge>
                </span>
              </button>
            ))}
            {quickProducts.length === 0 && <div className="notif-empty">No stocked products match.</div>}
          </div>
        </div>

        <div className="card pos-cart">
          <div className="card-header"><div className="card-title">Current sale</div>
            {cart.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCart([])}>Clear</button>}
          </div>
          <div className="pos-lines">
            {cart.length === 0 && <div className="notif-empty">Scan a product to start a sale.</div>}
            {cart.map((l) => (
              <div className="pos-line" key={l.product.id}>
                <div className="pos-line-name">
                  <strong>{l.product.name}</strong>
                  <small>{formatMoney(l.product.retail_price, currency)} · disc
                    <input className="input pos-disc" type="number" min={0} max={100} value={l.discountPct}
                      onChange={(e) => setCart((c) => c.map((x) => x.product.id === l.product.id ? { ...x, discountPct: Math.min(100, Math.max(0, Number(e.target.value))) } : x))} />%
                  </small>
                </div>
                <div className="pos-qty">
                  <button type="button" className="btn btn-secondary btn-sm" aria-label="Decrease" onClick={() => setQty(l.product.id, l.quantity - 1)}><Minus size={12} /></button>
                  <input className="input" type="number" min={1} value={l.quantity} onChange={(e) => setQty(l.product.id, Number(e.target.value))} />
                  <button type="button" className="btn btn-secondary btn-sm" aria-label="Increase" onClick={() => addProduct(l.product)}><Plus size={12} /></button>
                </div>
                <div className="pos-line-total">{formatMoney(l.quantity * Number(l.product.retail_price) * (1 - l.discountPct / 100), currency)}</div>
                <button type="button" className="btn btn-secondary btn-sm" aria-label="Remove" onClick={() => setCart((c) => c.filter((x) => x.product.id !== l.product.id))}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
          <div className="pos-totals">
            <div><span>Subtotal</span><span>{formatMoney(totals.subtotal, currency)}</span></div>
            {totals.discount > 0 && <div><span>Discounts</span><span>-{formatMoney(totals.discount, currency)}</span></div>}
            <div><span>Tax</span><span>{formatMoney(totals.tax, currency)}</span></div>
            <div className="pos-grand"><span>Total</span><span>{formatMoney(totals.total, currency)}</span></div>
          </div>
          <div className="form-group" style={{ marginTop: 10 }}>
            <label className="form-label">Customer</label>
            <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Walk-in customer</option>
              {customers.filter((c) => c.status === 'active' && c.code !== 'WALK-IN').map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
          </div>
          <div className="pos-methods">
            {METHODS.map((m) => {
              const Icon = m.icon
              return (
                <button type="button" key={m.id} className={`pos-method ${method === m.id ? 'active' : ''}`} onClick={() => setMethod(m.id)}>
                  <Icon size={16} /> {m.label}
                </button>
              )
            })}
          </div>
          {method === 'cash' ? (
            <div className="form-group" style={{ marginTop: 10 }}>
              <label className="form-label">Cash received</label>
              <input className="input" type="number" min={0} step="0.01" placeholder={totals.total.toFixed(2)} value={tendered} onChange={(e) => setTendered(e.target.value)} />
              {tendered && <small style={{ color: changeDue < 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                {changeDue < 0 ? `Short by ${formatMoney(-changeDue, currency)}` : `Change due ${formatMoney(changeDue, currency)}`}
              </small>}
            </div>
          ) : (
            <div className="form-group" style={{ marginTop: 10 }}>
              <label className="form-label">{method === 'mobile_money' ? 'MoMo transaction ID' : 'Payment reference'}</label>
              <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary pos-pay"
            disabled={saving || cart.length === 0 || (method === 'cash' && !!tendered && changeDue < 0)}
            onClick={checkout}
          >
            {saving ? 'Processing...' : `Charge ${formatMoney(totals.total, currency)}`}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="card-header"><div className="card-title">Recent receipts</div></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Receipt</th><th>Time</th><th>Customer</th><th>Cashier</th><th>Method</th><th className="text-right">Total</th><th></th></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.receipt_number}</td>
                  <td>{new Date(r.created_at).toLocaleString()}</td>
                  <td>{r.customer_name}</td>
                  <td>{r.cashier}</td>
                  <td><Badge tone="info">{r.payment_method.replace('_', ' ')}</Badge></td>
                  <td className="text-right">{formatMoney(r.total_amount, currency)}</td>
                  <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceipt(r)}><Printer size={13} /> Receipt</button></td>
                </tr>
              ))}
              {recent.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No POS sales yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {receipt && (
        <Modal
          open
          title={`Receipt ${receipt.receipt_number}`}
          onClose={() => setReceipt(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setReceipt(null)}>New sale</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}><Printer size={15} /> Print receipt</button>
            </>
          }
        >
          <div className="receipt">
            <div className="receipt-head">
              <strong>{company?.name || 'Murumba Company Ltd'}</strong>
              {company?.address && <span>{company.address}</span>}
              {company?.phone && <span>Tel: {company.phone}</span>}
              {company?.tax_id && <span>TIN: {company.tax_id}</span>}
            </div>
            <div className="receipt-meta">
              <span>{receipt.receipt_number}</span><span>{new Date(receipt.created_at).toLocaleString()}</span>
              <span>Invoice {receipt.invoice_number}</span><span>Cashier: {receipt.cashier}</span>
            </div>
            <table className="receipt-items">
              <tbody>
                {receipt.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.product_name}<br /><small>{it.quantity} x {formatMoney(it.unit_price, currency)}{Number(it.discount_pct) > 0 ? ` (-${Number(it.discount_pct)}%)` : ''}</small></td>
                    <td className="text-right">{formatMoney(it.line_total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pos-totals">
              <div><span>Subtotal</span><span>{formatMoney(receipt.subtotal, currency)}</span></div>
              <div><span>Tax</span><span>{formatMoney(receipt.tax_amount, currency)}</span></div>
              <div className="pos-grand"><span>Total</span><span>{formatMoney(receipt.total_amount, currency)}</span></div>
              <div><span>Paid ({receipt.payment_method.replace('_', ' ')})</span><span>{formatMoney(receipt.amount_tendered, currency)}</span></div>
              {Number(receipt.change_due) > 0 && <div><span>Change</span><span>{formatMoney(receipt.change_due, currency)}</span></div>}
              {receipt.payment_reference && <div><span>Ref</span><span className="mono">{receipt.payment_reference}</span></div>}
            </div>
            <div className="receipt-foot">Thank you for your business!</div>
          </div>
        </Modal>
      )}
    </div>
  )
}
