import { useEffect, useState } from 'react'
import { Plus, Printer, Undo2 } from 'lucide-react'
import { apiRequest, formatMoney } from '../api'
import { Badge, Modal, StatCard } from '../components/UI'
import type { CompanyProfile, ReturnableLine, SalesOrder, SalesReturn, UserRole } from '../types'

const REASONS = ['damaged', 'wrong_item', 'expired', 'customer_changed_mind', 'quality_issue', 'other']
const REFUNDS = ['credit_note', 'cash', 'mobile_money', 'bank_transfer']
const label = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export function ReturnsPage({ salesOrders, company, currency, role, onReload }: {
  salesOrders: SalesOrder[]
  company: CompanyProfile | null
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canCreate = role === 'admin' || role === 'manager'
  const [returns, setReturns] = useState<SalesReturn[]>([])
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState(false)
  const [orderId, setOrderId] = useState('')
  const [lines, setLines] = useState<ReturnableLine[]>([])
  const [qty, setQty] = useState<Record<number, string>>({})
  const [condition, setCondition] = useState<Record<number, 'resellable' | 'damaged'>>({})
  const [reason, setReason] = useState('damaged')
  const [refund, setRefund] = useState('credit_note')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [creditNote, setCreditNote] = useState<SalesReturn | null>(null)

  useEffect(() => {
    apiRequest<SalesReturn[]>('/api/sales-returns').then(setReturns).catch(() => undefined)
  }, [version])

  const eligible = salesOrders.filter((so) => so.status === 'shipped' || so.status === 'delivered')

  const pickOrder = async (id: string) => {
    setOrderId(id)
    setLines([])
    setQty({})
    setCondition({})
    if (!id) return
    try {
      setLines(await apiRequest<ReturnableLine[]>(`/api/sales-orders/${id}/returnable`))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order lines')
    }
  }

  const selected = lines.filter((l) => Number(qty[l.sales_order_item_id] || 0) > 0)
  const refundEstimate = selected.reduce((a, l) => a + l.unit_price * Number(qty[l.sales_order_item_id]), 0)

  const submit = async () => {
    setSaving(true)
    setError('')
    try {
      const created = await apiRequest<SalesReturn>('/api/sales-returns', {
        method: 'POST',
        body: JSON.stringify({
          sales_order_id: Number(orderId),
          reason,
          refund_method: refund,
          notes,
          items: selected.map((l) => ({
            sales_order_item_id: l.sales_order_item_id,
            quantity: Number(qty[l.sales_order_item_id]),
            condition: condition[l.sales_order_item_id] ?? 'resellable',
          })),
        }),
      })
      setOpen(false)
      setCreditNote(created)
      setVersion((v) => v + 1)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return failed')
    } finally {
      setSaving(false)
    }
  }

  const totalCredit = returns.reduce((a, r) => a + Number(r.total_amount), 0)
  const unitsBack = returns.reduce((a, r) => a + r.items.filter((i) => i.condition === 'resellable').reduce((s, i) => s + i.quantity, 0), 0)

  return (
    <div>
      <div className="grid-kpis" style={{ marginBottom: 18 }}>
        <StatCard label="Returns processed" value={returns.length} />
        <StatCard label="Credit issued" value={formatMoney(totalCredit, currency)} />
        <StatCard label="Units restocked" value={unitsBack} sub="Resellable items put back on shelf" />
      </div>
      <div className="card">
        <div className="card-header">
          <div className="card-title">Customer returns &amp; credit notes</div>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={() => { setOpen(true); setError(''); void pickOrder('') }}>
              <Plus size={15} /> New return
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Return</th><th>Credit note</th><th>Order</th><th>Customer</th><th>Reason</th><th>Refund</th><th>Date</th><th className="text-right">Amount</th><th></th></tr></thead>
            <tbody>
              {returns.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.return_number}</td>
                  <td className="mono">{r.credit_note_number}</td>
                  <td className="mono">{r.order_number}</td>
                  <td>{r.customer_name}</td>
                  <td>{label(r.reason)}</td>
                  <td><Badge tone={r.refund_method === 'credit_note' ? 'info' : 'warning'}>{label(r.refund_method)}</Badge></td>
                  <td>{new Date(r.created_at).toLocaleDateString()}</td>
                  <td className="text-right">{formatMoney(r.total_amount, currency)}</td>
                  <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreditNote(r)}><Printer size={13} /> Credit note</button></td>
                </tr>
              ))}
              {returns.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No returns recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={open}
        wide
        title="Record customer return"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || selected.length === 0} onClick={submit}>
              <Undo2 size={15} /> Process return ({formatMoney(refundEstimate, currency)} + tax)
            </button>
          </>
        }
      >
        {error && <div className="alert-error">{error}</div>}
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Shipped or delivered order</label>
            <select className="select" value={orderId} onChange={(e) => void pickOrder(e.target.value)}>
              <option value="">Select order...</option>
              {eligible.map((so) => (
                <option key={so.id} value={so.id}>{so.order_number} · {so.invoice_number} · {so.customer_name} · {formatMoney(so.total_amount, currency)}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Reason</label>
            <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
              {REASONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Refund as</label>
            <select className="select" value={refund} onChange={(e) => setRefund(e.target.value)}>
              {REFUNDS.map((r) => <option key={r} value={r}>{label(r)}</option>)}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Notes</label>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        {lines.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead><tr><th>Product</th><th className="text-right">Sold</th><th className="text-right">Returned</th><th className="text-right">Unit price</th><th style={{ width: 100 }}>Return qty</th><th>Condition</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.sales_order_item_id}>
                    <td><strong>{l.product_name}</strong><br /><span className="mono">{l.product_sku}</span></td>
                    <td className="text-right">{l.quantity_sold}</td>
                    <td className="text-right">{l.quantity_returned}</td>
                    <td className="text-right">{formatMoney(l.unit_price, currency)}</td>
                    <td>
                      <input className="input" type="number" min={0} max={l.quantity_returnable} disabled={l.quantity_returnable === 0}
                        value={qty[l.sales_order_item_id] ?? ''} placeholder="0"
                        onChange={(e) => setQty((q) => ({ ...q, [l.sales_order_item_id]: String(Math.min(l.quantity_returnable, Math.max(0, Number(e.target.value)))) }))} />
                    </td>
                    <td>
                      <select className="select" value={condition[l.sales_order_item_id] ?? 'resellable'}
                        onChange={(e) => setCondition((c) => ({ ...c, [l.sales_order_item_id]: e.target.value as 'resellable' | 'damaged' }))}>
                        <option value="resellable">Resellable (restock)</option>
                        <option value="damaged">Damaged (write off)</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {creditNote && (
        <Modal
          open
          wide
          title={`Credit note ${creditNote.credit_note_number}`}
          onClose={() => setCreditNote(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCreditNote(null)}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}><Printer size={15} /> Print</button>
            </>
          }
        >
          <div className="doc-print">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, gap: 16 }}>
              <div>
                <h2>{company?.name || 'Murumba Company Ltd'}</h2>
                <div style={{ color: 'var(--text-muted)' }}>{company?.address}</div>
                {company?.tax_id && <div>TIN: {company.tax_id}</div>}
              </div>
              <div style={{ textAlign: 'right' }}>
                <h2>CREDIT NOTE</h2>
                <div className="mono">{creditNote.credit_note_number}</div>
                <div>Return {creditNote.return_number}</div>
                <div>Against invoice {creditNote.invoice_number}</div>
                <div>{new Date(creditNote.created_at).toLocaleDateString()}</div>
              </div>
            </div>
            <div style={{ marginBottom: 12 }}><strong>Customer:</strong> {creditNote.customer_name} · <strong>Reason:</strong> {label(creditNote.reason)} · <strong>Settlement:</strong> {label(creditNote.refund_method)}</div>
            <table className="table">
              <thead><tr><th>SKU</th><th>Product</th><th>Condition</th><th className="text-right">Qty</th><th className="text-right">Unit</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {creditNote.items.map((i) => (
                  <tr key={i.id}>
                    <td className="mono">{i.product_sku}</td><td>{i.product_name}</td><td>{label(i.condition)}</td>
                    <td className="text-right">{i.quantity}</td><td className="text-right">{formatMoney(i.unit_price, currency)}</td><td className="text-right">{formatMoney(i.line_total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pos-totals" style={{ maxWidth: 300, marginLeft: 'auto', marginTop: 12 }}>
              <div><span>Subtotal</span><span>{formatMoney(creditNote.subtotal, currency)}</span></div>
              <div><span>Tax</span><span>{formatMoney(creditNote.tax_amount, currency)}</span></div>
              <div className="pos-grand"><span>Credit total</span><span>{formatMoney(creditNote.total_amount, currency)}</span></div>
            </div>
            {creditNote.notes && <p style={{ marginTop: 12 }}>{creditNote.notes}</p>}
          </div>
        </Modal>
      )}
    </div>
  )
}
