import { useState } from 'react'
import { CreditCard, Edit3, FileText, MinusCircle, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react'
import { apiRequest, formatMoney, reasonLabel, statusTone } from '../api'
import { Badge, Modal } from '../components/UI'
import type { CompanyProfile, Customer, Product, SalesOrder, StockReturn, UserRole, Warehouse } from '../types'

interface SOLineDraft {
  product_id: string
  quantity: number
  unit_price: number
  discount_pct: number
}

export function SalesPage({
  customers,
  salesOrders,
  stockReturns,
  products,
  warehouses,
  company,
  currency,
  role,
  onReload,
}: {
  customers: Customer[]
  salesOrders: SalesOrder[]
  stockReturns: StockReturn[]
  products: Product[]
  warehouses: Warehouse[]
  company: CompanyProfile | null
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canManage = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'orders' | 'returns' | 'customers'>('orders')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  // Customer modal
  const [custOpen, setCustOpen] = useState(false)
  const [editingCust, setEditingCust] = useState<Customer | null>(null)
  const [custCompany, setCustCompany] = useState('')
  const [custContact, setCustContact] = useState('')
  const [custEmail, setCustEmail] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custTier, setCustTier] = useState<'wholesale' | 'distributor' | 'retail_partner'>('wholesale')
  const [custTerms, setCustTerms] = useState('Net 30')
  const [custCredit, setCustCredit] = useState('30000')
  const [custAddress, setCustAddress] = useState('')
  const [custStatus, setCustStatus] = useState<'active' | 'inactive'>('active')

  // Sales Order modal
  const [soOpen, setSoOpen] = useState(false)
  const [soCustId, setSoCustId] = useState(customers[0] ? String(customers[0].id) : '')
  const [soWhId, setSoWhId] = useState(() => {
    const active = warehouses.find((w) => w.is_active)
    return active ? String(active.id) : ''
  })
  const [soTaxRate, setSoTaxRate] = useState(String(company?.default_tax_rate ?? 8))
  const [soShipping, setSoShipping] = useState('50')
  const [soNotes, setSoNotes] = useState('')
  const [soLines, setSoLines] = useState<SOLineDraft[]>([
    {
      product_id: products[0] ? String(products[0].id) : '',
      quantity: 10,
      unit_price: products[0] ? Number(products[0].wholesale_price) : 0,
      discount_pct: 0,
    },
  ])

  // Record Return modal (resell vs damaged/discard)
  const [retOpen, setRetOpen] = useState(false)
  const [retOrderId, setRetOrderId] = useState('')
  const [retProductId, setRetProductId] = useState('')
  const [retWhId, setRetWhId] = useState('')
  const [retGoodQty, setRetGoodQty] = useState('0')
  const [retDamagedQty, setRetDamagedQty] = useState('0')
  const [retReason, setRetReason] = useState('customer_return')
  const [retNotes, setRetNotes] = useState('')

  // Internal Use / Non-Sale Stock Out modal
  const [outOpen, setOutOpen] = useState(false)
  const [outProductId, setOutProductId] = useState('')
  const [outWhId, setOutWhId] = useState('')
  const [outQty, setOutQty] = useState('1')
  const [outType, setOutType] = useState<'internal_use' | 'dispatch' | 'damaged'>('internal_use')
  const [outNotes, setOutNotes] = useState('')

  // Cancel dispatched order modal (choose resell vs damaged/discard)
  const [cancelOrder, setCancelOrder] = useState<SalesOrder | null>(null)
  const [cancelCondition, setCancelCondition] = useState<'resell' | 'damaged_discard'>('resell')
  const [cancelNotes, setCancelNotes] = useState('')

  // Invoice & Payment modals
  const [invoiceOrder, setInvoiceOrder] = useState<SalesOrder | null>(null)
  const [payOrder, setPayOrder] = useState<SalesOrder | null>(null)
  const [payAmount, setPayAmount] = useState('0')

  const openReturnModal = () => {
    setRetOrderId('')
    setRetProductId(products[0] ? String(products[0].id) : '')
    setRetWhId(warehouses[0] ? String(warehouses[0].id) : '')
    setRetGoodQty('0')
    setRetDamagedQty('0')
    setRetReason('customer_return')
    setRetNotes('')
    setError('')
    setRetOpen(true)
  }

  const openInternalOutModal = () => {
    setOutProductId(products[0] ? String(products[0].id) : '')
    setOutWhId(warehouses[0] ? String(warehouses[0].id) : '')
    setOutQty('1')
    setOutType('internal_use')
    setOutNotes('')
    setError('')
    setOutOpen(true)
  }

  const openCreateCustomer = () => {
    setEditingCust(null)
    setCustCompany('')
    setCustContact('')
    setCustEmail('')
    setCustPhone('')
    setCustTier('wholesale')
    setCustTerms('Net 30')
    setCustCredit('30000')
    setCustAddress('')
    setCustStatus('active')
    setError('')
    setCustOpen(true)
  }

  const openEditCustomer = (c: Customer) => {
    setEditingCust(c)
    setCustCompany(c.company_name)
    setCustContact(c.contact_person)
    setCustEmail(c.email)
    setCustPhone(c.phone)
    setCustTier(c.customer_tier)
    setCustTerms(c.payment_terms)
    setCustCredit(String(c.credit_limit))
    setCustAddress(c.billing_address)
    setCustStatus(c.status)
    setError('')
    setCustOpen(true)
  }

  const handleSaveCustomer = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {
        company_name: custCompany,
        contact_person: custContact,
        email: custEmail,
        phone: custPhone,
        customer_tier: custTier,
        payment_terms: custTerms,
        credit_limit: Number(custCredit),
        billing_address: custAddress,
        ...(editingCust ? { status: custStatus } : {}),
      }
      if (editingCust) {
        await apiRequest(`/api/customers/${editingCust.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }
      setCustOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCustomer = async (c: Customer) => {
    if (!window.confirm(`Delete customer "${c.company_name}" (${c.code})?`)) return
    setError('')
    try {
      await apiRequest(`/api/customers/${c.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete customer'
      if (
        role === 'admin' &&
        msg.toLowerCase().includes('sales orders') &&
        window.confirm(`${msg}\n\nDo you want to PERMANENTLY delete "${c.company_name}" and its sales orders?`)
      ) {
        try {
          await apiRequest(`/api/customers/${c.id}?force=true`, { method: 'DELETE' })
          await onReload()
          return
        } catch (forceErr) {
          setError(forceErr instanceof Error ? forceErr.message : 'Failed to delete customer')
          return
        }
      }
      setError(msg)
    }
  }

  const updateLine = (idx: number, patch: Partial<SOLineDraft>) => {
    setSoLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)))
  }

  const pickProduct = (idx: number, prodId: string) => {
    const prod = products.find((p) => String(p.id) === prodId)
    updateLine(idx, {
      product_id: prodId,
      unit_price: prod ? Number(prod.wholesale_price) : 0,
    })
  }

  const soSubtotal = soLines.reduce(
    (acc, l) => acc + l.quantity * l.unit_price * (1 - l.discount_pct / 100),
    0,
  )
  const soTotal = soSubtotal * (1 + Number(soTaxRate) / 100) + Number(soShipping || 0)

  const handleCreateSO = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/sales-orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: Number(soCustId),
          warehouse_id: Number(soWhId),
          tax_rate: Number(soTaxRate),
          shipping_fee: Number(soShipping),
          status: 'confirmed',
          notes: soNotes,
          items: soLines.map((l) => ({
            product_id: Number(l.product_id),
            quantity: Number(l.quantity),
            unit_price: Number(l.unit_price),
            discount_pct: Number(l.discount_pct),
          })),
        }),
      })
      setSoOpen(false)
      setSoNotes('')
      setNotice('Sales order created and stock reserved.')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sales order')
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (so: SalesOrder, status: SalesOrder['status']) => {
    if (status === 'cancelled' && (so.status === 'shipped' || so.status === 'delivered')) {
      setCancelOrder(so)
      setCancelCondition('resell')
      setCancelNotes('')
      return
    }
    setError('')
    try {
      await apiRequest(`/api/sales-orders/${so.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update order status')
    }
  }

  const handleConfirmCancelOrder = async () => {
    if (!cancelOrder) return
    setSaving(true)
    setError('')
    try {
      await apiRequest(`/api/sales-orders/${cancelOrder.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'cancelled',
          restock_condition: cancelCondition,
          notes: cancelNotes,
        }),
      })
      setCancelOrder(null)
      setNotice(
        cancelCondition === 'resell'
          ? 'Order cancelled and items returned to sellable stock.'
          : 'Order cancelled and items logged as damaged / discarded (not restocked).',
      )
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordReturn = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/inventory/returns', {
        method: 'POST',
        body: JSON.stringify({
          sales_order_id: retOrderId ? Number(retOrderId) : null,
          product_id: Number(retProductId),
          warehouse_id: Number(retWhId),
          quantity_resellable: Number(retGoodQty) || 0,
          quantity_damaged: Number(retDamagedQty) || 0,
          reason: retReason,
          notes: retNotes,
        }),
      })
      setRetOpen(false)
      setNotice('Return recorded: resellable items restocked, damaged items logged separately.')
      setSubTab('returns')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record return')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordStockOut = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await apiRequest('/api/inventory/stock-out', {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(outProductId),
          warehouse_id: Number(outWhId),
          quantity: Number(outQty),
          movement_type: outType,
          reason: outType,
          notes: outNotes,
        }),
      })
      setOutOpen(false)
      setNotice('Stock out recorded and shelf balance updated.')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record stock out')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordPayment = async () => {
    if (!payOrder) return
    setSaving(true)
    setError('')
    try {
      await apiRequest(`/api/sales-orders/${payOrder.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({ amount_paid: Number(payAmount) }),
      })
      setPayOrder(null)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      {notice && (
        <div
          className="card"
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderLeft: '4px solid var(--success)',
            background: 'var(--success-soft)',
            color: '#065f46',
            fontSize: 13,
          }}
        >
          {notice}
        </div>
      )}

      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'orders' ? 'active' : ''}`} onClick={() => setSubTab('orders')}>
            Sales &amp; Invoices ({salesOrders.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'returns' ? 'active' : ''}`} onClick={() => setSubTab('returns')}>
            Returns ({stockReturns.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'customers' ? 'active' : ''}`} onClick={() => setSubTab('customers')}>
            Customers ({customers.length})
          </button>
        </div>

        <div className="toolbar-left">
          <button type="button" className="btn btn-secondary" disabled={products.length === 0 || warehouses.length === 0} onClick={openInternalOutModal}>
            <MinusCircle size={15} /> Internal Use
          </button>
          <button type="button" className="btn btn-secondary" disabled={products.length === 0 || warehouses.length === 0} onClick={openReturnModal}>
            <RotateCcw size={15} /> Record Return
          </button>
          {canManage && (
            <button type="button" className="btn btn-secondary" onClick={openCreateCustomer}>
              <Plus size={15} /> Customer
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={customers.length === 0 || warehouses.length === 0 || products.length === 0} onClick={() => setSoOpen(true)}>
            <Plus size={15} /> New Sale
          </button>
        </div>
      </div>

      {subTab === 'orders' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Order / Invoice</th>
                  <th>Customer</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th className="text-right">Total / Paid</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {salesOrders.map((so) => (
                  <tr key={so.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{so.order_number}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{so.invoice_number} · {so.order_date}</div>
                    </td>
                    <td>{so.customer_name}</td>
                    <td>{so.warehouse_name}</td>
                    <td>
                      <select
                        className="select"
                        style={{ width: 130, padding: '4px 8px', fontSize: 12.5 }}
                        value={so.status}
                        disabled={so.status === 'cancelled'}
                        onChange={(e) => void handleStatusChange(so, e.target.value as SalesOrder['status'])}
                      >
                        <option value="draft">draft</option>
                        <option value="confirmed">confirmed</option>
                        <option value="packed">packed</option>
                        <option value="shipped">shipped</option>
                        <option value="delivered">delivered</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                    </td>
                    <td><Badge tone={statusTone(so.payment_status)}>{so.payment_status}</Badge></td>
                    <td className="text-right">
                      <div style={{ fontWeight: 600 }}>{formatMoney(so.total_amount, currency)}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Paid: {formatMoney(so.amount_paid, currency)}</div>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInvoiceOrder(so)}>
                          <FileText size={13} /> Invoice
                        </button>
                        {canManage && so.status !== 'cancelled' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setPayOrder(so)
                              setPayAmount(String(so.total_amount))
                            }}
                          >
                            <CreditCard size={13} /> Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'returns' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Customer Returns (Good to Resell vs. Damaged / Discard)</h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Keep sellable stock accurate by separating undamaged returns from damaged or discarded items.
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" disabled={products.length === 0 || warehouses.length === 0} onClick={openReturnModal}>
              <RotateCcw size={13} /> Record Return
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Item</th>
                  <th>Order</th>
                  <th>Location</th>
                  <th className="text-right">Good to Resell</th>
                  <th className="text-right">Damaged / Discard</th>
                  <th>Reason &amp; Notes</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {stockReturns.map((r) => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{r.return_number}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.product_name}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.product_sku}</div>
                    </td>
                    <td className="mono">{r.sales_order_number || '—'}</td>
                    <td>{r.warehouse_name}</td>
                    <td className="text-right" style={{ color: 'var(--success)', fontWeight: 600 }}>
                      {r.quantity_resellable > 0 ? `+${r.quantity_resellable}` : '0'}
                    </td>
                    <td className="text-right" style={{ color: r.quantity_damaged > 0 ? 'var(--danger)' : 'var(--text-muted)', fontWeight: 600 }}>
                      {r.quantity_damaged}
                    </td>
                    <td>
                      <div>{reasonLabel(r.reason)}</div>
                      {r.notes && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.notes}</div>}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{new Date(r.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
                {stockReturns.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No returns recorded yet. Click <strong>Record Return</strong> when items come back from a customer.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'customers' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Company</th>
                  <th>Tier</th>
                  <th>Contact</th>
                  <th>Terms</th>
                  <th className="text-right">Credit Limit</th>
                  <th>Status</th>
                  {canManage && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.company_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.billing_address}</div>
                    </td>
                    <td><Badge tone={statusTone(c.customer_tier)}>{c.customer_tier.replace('_', ' ')}</Badge></td>
                    <td>
                      <div>{c.contact_person}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.email} · {c.phone}</div>
                    </td>
                    <td>{c.payment_terms}</td>
                    <td className="text-right">{formatMoney(c.credit_limit, currency)}</td>
                    <td><Badge tone={statusTone(c.status)}>{c.status}</Badge></td>
                    {canManage && (
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditCustomer(c)} title="Edit customer">
                            <Edit3 size={12} />
                          </button>
                          {role === 'admin' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteCustomer(c)} title="Delete customer">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Return Modal */}
      <Modal
        open={retOpen}
        title="Record Returned Items"
        onClose={() => setRetOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRetOpen(false)}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || (Number(retGoodQty) <= 0 && Number(retDamagedQty) <= 0)}
              onClick={handleRecordReturn}
            >
              {saving ? 'Saving...' : 'Save Return'}
            </button>
          </>
        }
      >
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          Separate items that are <strong>good to resell</strong> (put back on the shelf) from items that are <strong>damaged / discard</strong> (tracked separately).
        </p>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Linked Order (optional)</label>
            <select className="select" value={retOrderId} onChange={(e) => setRetOrderId(e.target.value)}>
              <option value="">No specific order</option>
              {salesOrders.map((so) => (
                <option key={so.id} value={so.id}>{so.order_number} — {so.customer_name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Return Location</label>
            <select className="select" value={retWhId} onChange={(e) => setRetWhId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
              ))}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Item</label>
            <select className="select" value={retProductId} onChange={(e) => setRetProductId(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.sku} — {p.name}{p.is_active ? '' : ' (inactive)'}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Good to Resell (+ adds to shelf)</label>
            <input className="input" type="number" min="0" value={retGoodQty} onChange={(e) => setRetGoodQty(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Damaged / Discard (not restocked)</label>
            <input className="input" type="number" min="0" value={retDamagedQty} onChange={(e) => setRetDamagedQty(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Notes</label>
            <input className="input" value={retNotes} onChange={(e) => setRetNotes(e.target.value)} placeholder="e.g. Packaging torn in transit" />
          </div>
        </div>
      </Modal>

      {/* Internal Use / Non-Sale Stock Out Modal */}
      <Modal
        open={outOpen}
        title="Record Internal Use / Stock Out"
        onClose={() => setOutOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setOutOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || Number(outQty) <= 0} onClick={handleRecordStockOut}>
              {saving ? 'Saving...' : 'Confirm Stock Out'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Item</label>
            <select className="select" value={outProductId} onChange={(e) => setOutProductId(e.target.value)}>
              {products.filter((p) => p.is_active).map((p) => (
                <option key={p.id} value={p.id}>{p.sku} — {p.name} (Available: {p.total_available})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Location</label>
            <select className="select" value={outWhId} onChange={(e) => setOutWhId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Type</label>
            <select className="select" value={outType} onChange={(e) => setOutType(e.target.value as 'internal_use' | 'dispatch' | 'damaged')}>
              <option value="internal_use">Internal / Office Use</option>
              <option value="dispatch">Dispatch / Sample (No Invoice)</option>
              <option value="damaged">Damaged / Write-off</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Quantity</label>
            <input className="input" type="number" min="1" value={outQty} onChange={(e) => setOutQty(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Notes / Reason</label>
            <input className="input" value={outNotes} onChange={(e) => setOutNotes(e.target.value)} placeholder="e.g. Used for shop display or staff lunchroom" />
          </div>
        </div>
      </Modal>

      {/* Cancel Dispatched Order Modal */}
      <Modal
        open={!!cancelOrder}
        title={cancelOrder ? `Cancel Order — ${cancelOrder.order_number}` : ''}
        onClose={() => setCancelOrder(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCancelOrder(null)}>Keep Order</button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleConfirmCancelOrder}>
              {saving ? 'Cancelling...' : 'Confirm Cancel'}
            </button>
          </>
        }
      >
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          This order already left the shelf. Should the returned items go back into sellable stock?
        </p>
        <div className="form-group" style={{ marginBottom: 12 }}>
          <label className="form-label">Condition of Returned Items</label>
          <select
            className="select"
            value={cancelCondition}
            onChange={(e) => setCancelCondition(e.target.value as 'resell' | 'damaged_discard')}
          >
            <option value="resell">Good to resell (add back to shelf stock)</option>
            <option value="damaged_discard">Damaged / discard (do NOT add back to stock)</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Reason / Notes</label>
          <input className="input" value={cancelNotes} onChange={(e) => setCancelNotes(e.target.value)} placeholder="Optional note" />
        </div>
      </Modal>

      {/* Customer Modal */}
      <Modal
        open={custOpen}
        title={editingCust ? `Edit Customer (${editingCust.code})` : 'Add Customer'}
        onClose={() => setCustOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCustOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !custCompany} onClick={handleSaveCustomer}>Save Customer</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Company Name</label>
            <input className="input" value={custCompany} onChange={(e) => setCustCompany(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Contact Person</label>
            <input className="input" value={custContact} onChange={(e) => setCustContact(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input className="input" value={custEmail} onChange={(e) => setCustEmail(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Phone</label>
            <input className="input" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Customer Tier</label>
            <select className="select" value={custTier} onChange={(e) => setCustTier(e.target.value as 'wholesale' | 'distributor' | 'retail_partner')}>
              <option value="wholesale">Wholesale</option>
              <option value="distributor">Distributor</option>
              <option value="retail_partner">Retail Partner</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Payment Terms</label>
            <input className="input" value={custTerms} onChange={(e) => setCustTerms(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Credit Limit</label>
            <input className="input" type="number" value={custCredit} onChange={(e) => setCustCredit(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Billing &amp; Shipping Address</label>
            <input className="input" value={custAddress} onChange={(e) => setCustAddress(e.target.value)} />
          </div>
          {editingCust && (
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={custStatus} onChange={(e) => setCustStatus(e.target.value as 'active' | 'inactive')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
        </div>
      </Modal>

      {/* New Sales Order Modal */}
      <Modal
        open={soOpen}
        wide
        title="New Sales Order"
        onClose={() => setSoOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setSoOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || soLines.length === 0} onClick={handleCreateSO}>
              {saving ? 'Confirming...' : `Confirm Sale & Reserve Stock (${formatMoney(soTotal, currency)})`}
            </button>
          </>
        }
      >
        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="form-group">
            <label className="form-label">Customer</label>
            <select className="select" value={soCustId} onChange={(e) => setSoCustId(e.target.value)}>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.company_name} ({c.customer_tier})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Dispatch Location</label>
            <select className="select" value={soWhId} onChange={(e) => setSoWhId(e.target.value)}>
              {warehouses.filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Tax Rate (%)</label>
            <input className="input" type="number" step="0.1" value={soTaxRate} onChange={(e) => setSoTaxRate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Shipping Fee</label>
            <input className="input" type="number" step="0.01" value={soShipping} onChange={(e) => setSoShipping(e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>Order Items</strong>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setSoLines((prev) => [
                  ...prev,
                  {
                    product_id: products[0] ? String(products[0].id) : '',
                    quantity: 5,
                    unit_price: products[0] ? Number(products[0].wholesale_price) : 0,
                    discount_pct: 0,
                  },
                ])
              }
            >
              <Plus size={13} /> Add Line
            </button>
          </div>
          {soLines.map((line, idx) => (
            <div key={idx} className="line-grid">
              <select className="select" value={line.product_id} onChange={(e) => pickProduct(idx, e.target.value)}>
                {products.filter((p) => p.is_active || String(p.id) === line.product_id).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}{p.is_active ? '' : ' (inactive)'} (Avail: {p.total_available})
                  </option>
                ))}
              </select>
              <input
                className="input"
                type="number"
                min="1"
                value={line.quantity}
                onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                placeholder="Qty"
              />
              <input
                className="input"
                type="number"
                step="0.01"
                value={line.unit_price}
                onChange={(e) => updateLine(idx, { unit_price: Number(e.target.value) })}
                placeholder="Unit Price"
              />
              <input
                className="input"
                type="number"
                min="0"
                max="100"
                value={line.discount_pct}
                onChange={(e) => updateLine(idx, { discount_pct: Number(e.target.value) })}
                placeholder="Disc %"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={soLines.length === 1}
                onClick={() => setSoLines((prev) => prev.filter((_, i) => i !== idx))}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="form-group">
          <label className="form-label">Notes / Delivery Instructions</label>
          <input className="input" value={soNotes} onChange={(e) => setSoNotes(e.target.value)} />
        </div>
      </Modal>

      {/* Payment Modal */}
      <Modal
        open={!!payOrder}
        title={payOrder ? `Record Invoice Payment — ${payOrder.invoice_number}` : ''}
        onClose={() => setPayOrder(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPayOrder(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleRecordPayment}>Save Payment</button>
          </>
        }
      >
        {payOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              Invoice Total: <strong>{formatMoney(payOrder.total_amount, currency)}</strong> · Currently Paid:{' '}
              <strong>{formatMoney(payOrder.amount_paid, currency)}</strong>
            </div>
            <div className="form-group">
              <label className="form-label">Total Cumulative Amount Paid</label>
              <input className="input" type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={!!invoiceOrder}
        wide
        title={invoiceOrder ? `Invoice — ${invoiceOrder.invoice_number}` : ''}
        onClose={() => setInvoiceOrder(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setInvoiceOrder(null)}>Close</button>
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              <Printer size={15} /> Print Invoice
            </button>
          </>
        }
      >
        {invoiceOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
              <div>
                <h2 style={{ fontSize: 18 }}>{company?.name || "Murumba's Company Ltd"}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{company?.address}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Tax ID: {company?.tax_id} · {company?.email}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="mono" style={{ fontSize: 17, fontWeight: 700 }}>{invoiceOrder.invoice_number}</div>
                <div style={{ fontSize: 12.5 }}>Order: {invoiceOrder.order_number}</div>
                <div style={{ fontSize: 12.5 }}>Date: {invoiceOrder.order_date} · Due: {invoiceOrder.due_date || '—'}</div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: 13 }}>
              <div>
                <strong>Bill To:</strong>
                <div>{invoiceOrder.customer_name}</div>
              </div>
              <div>
                <strong>Dispatched From:</strong>
                <div>{invoiceOrder.warehouse_name}</div>
              </div>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Item</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Unit Price</th>
                    <th className="text-right">Disc %</th>
                    <th className="text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td className="mono">{it.product_sku}</td>
                      <td>{it.product_name}</td>
                      <td className="text-right">{it.quantity}</td>
                      <td className="text-right">{formatMoney(it.unit_price, currency)}</td>
                      <td className="text-right">{Number(it.discount_pct)}%</td>
                      <td className="text-right">{formatMoney(it.line_total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ alignSelf: 'flex-end', width: '100%', maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal:</span><span>{formatMoney(invoiceOrder.subtotal, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Tax:</span><span>{formatMoney(invoiceOrder.tax_amount, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Shipping:</span><span>{formatMoney(invoiceOrder.shipping_fee, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 15, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                <span>Total:</span><span>{formatMoney(invoiceOrder.total_amount, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
                <span>Amount Paid:</span><span>{formatMoney(invoiceOrder.amount_paid, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                <span>Balance Due:</span>
                <span>{formatMoney(Math.max(0, Number(invoiceOrder.total_amount) - Number(invoiceOrder.amount_paid)), currency)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
