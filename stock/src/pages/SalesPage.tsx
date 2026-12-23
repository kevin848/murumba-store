import { useState } from 'react'
import { CreditCard, FileText, Plus, Printer, Trash2 } from 'lucide-react'
import { apiRequest, formatMoney, statusTone } from '../api'
import { Badge, Modal } from '../components/UI'
import type { CompanyProfile, Customer, Product, SalesOrder, UserRole, Warehouse } from '../types'

interface SOLineDraft {
  product_id: string
  quantity: number
  unit_price: number
  discount_pct: number
}

export function SalesPage({
  customers,
  salesOrders,
  products,
  warehouses,
  company,
  currency,
  role,
  onReload,
}: {
  customers: Customer[]
  salesOrders: SalesOrder[]
  products: Product[]
  warehouses: Warehouse[]
  company: CompanyProfile | null
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canManage = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'orders' | 'customers'>('orders')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Customer modal
  const [custOpen, setCustOpen] = useState(false)
  const [custCompany, setCustCompany] = useState('')
  const [custContact, setCustContact] = useState('')
  const [custEmail, setCustEmail] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custTier, setCustTier] = useState<'wholesale' | 'distributor' | 'retail_partner'>('wholesale')
  const [custTerms, setCustTerms] = useState('Net 30')
  const [custCredit, setCustCredit] = useState('30000')
  const [custAddress, setCustAddress] = useState('')

  // Sales Order modal
  const [soOpen, setSoOpen] = useState(false)
  const [soCustId, setSoCustId] = useState(customers[0] ? String(customers[0].id) : '')
  const [soWhId, setSoWhId] = useState(warehouses[0] ? String(warehouses[0].id) : '')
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

  // Invoice & Payment modals
  const [invoiceOrder, setInvoiceOrder] = useState<SalesOrder | null>(null)
  const [payOrder, setPayOrder] = useState<SalesOrder | null>(null)
  const [payAmount, setPayAmount] = useState('0')

  const handleCreateCustomer = async () => {
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          company_name: custCompany,
          contact_person: custContact,
          email: custEmail,
          phone: custPhone,
          customer_tier: custTier,
          payment_terms: custTerms,
          credit_limit: Number(custCredit),
          billing_address: custAddress,
        }),
      })
      setCustOpen(false)
      setCustCompany('')
      setCustContact('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer')
    } finally {
      setSaving(false)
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
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sales order')
    } finally {
      setSaving(false)
    }
  }

  const handleStatusChange = async (soId: number, status: SalesOrder['status']) => {
    setError('')
    try {
      await apiRequest(`/api/sales-orders/${soId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update order status')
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
      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'orders' ? 'active' : ''}`} onClick={() => setSubTab('orders')}>
            Sales Orders &amp; Invoices ({salesOrders.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'customers' ? 'active' : ''}`} onClick={() => setSubTab('customers')}>
            Wholesale Customers ({customers.length})
          </button>
        </div>

        <div className="toolbar-left">
          {canManage && (
            <button type="button" className="btn btn-secondary" onClick={() => setCustOpen(true)}>
              <Plus size={15} /> Add Customer
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setSoOpen(true)}>
            <Plus size={15} /> New Sales Order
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
                  <th>Fulfillment Warehouse</th>
                  <th>Order Status</th>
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
                        onChange={(e) => handleStatusChange(so.id, e.target.value as SalesOrder['status'])}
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Customer Modal */}
      <Modal
        open={custOpen}
        title="Add Wholesale Customer"
        onClose={() => setCustOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCustOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !custCompany} onClick={handleCreateCustomer}>Save Customer</button>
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
        </div>
      </Modal>

      {/* New Sales Order Modal */}
      <Modal
        open={soOpen}
        wide
        title="Create Wholesale Sales Order"
        onClose={() => setSoOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setSoOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || soLines.length === 0} onClick={handleCreateSO}>
              {saving ? 'Confirming...' : `Confirm Order & Reserve Stock (${formatMoney(soTotal, currency)})`}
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
            <label className="form-label">Dispatch Warehouse</label>
            <select className="select" value={soWhId} onChange={(e) => setSoWhId(e.target.value)}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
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
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Avail: {p.total_available})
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
        title={invoiceOrder ? `Wholesale Invoice — ${invoiceOrder.invoice_number}` : ''}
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
                <h2 style={{ fontSize: 18 }}>{company?.name || 'Murumba Company Ltd'}</h2>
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
