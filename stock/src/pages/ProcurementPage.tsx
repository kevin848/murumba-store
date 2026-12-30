import { useState } from 'react'
import { Edit3, PackageCheck, Plus, Trash2, XCircle } from 'lucide-react'
import { apiRequest, formatMoney, statusTone } from '../api'
import { Badge, Modal } from '../components/UI'
import type { Product, PurchaseOrder, Supplier, UserRole, Warehouse } from '../types'

interface POLineDraft {
  product_id: string
  quantity_ordered: number
  unit_cost: number
}

interface ReceiveLineDraft {
  item_id: number
  sku: string
  name: string
  ordered: number
  already_received: number
  already_damaged: number
  remaining: number
  good_qty: number
  damaged_qty: number
}

const CONDITION_LABEL: Record<string, string> = {
  pending: 'Not received',
  complete: 'Complete (Good)',
  partial: 'Partial delivery',
  damaged: 'Has damaged items',
}

export function ProcurementPage({
  suppliers,
  purchaseOrders,
  products,
  warehouses,
  currency,
  role,
  onReload,
}: {
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
  products: Product[]
  warehouses: Warehouse[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canManage = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'pos' | 'suppliers'>('pos')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Supplier modal
  const [supOpen, setSupOpen] = useState(false)
  const [editingSup, setEditingSup] = useState<Supplier | null>(null)
  const [supCompany, setSupCompany] = useState('')
  const [supContact, setSupContact] = useState('')
  const [supEmail, setSupEmail] = useState('')
  const [supPhone, setSupPhone] = useState('')
  const [supTerms, setSupTerms] = useState('Net 30')
  const [supLeadDays, setSupLeadDays] = useState('7')
  const [supAddress, setSupAddress] = useState('')

  // PO modal
  const [poOpen, setPoOpen] = useState(false)
  const [poSupplierId, setPoSupplierId] = useState('')
  const [poWarehouseId, setPoWarehouseId] = useState('')
  const [poOrderDate, setPoOrderDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [poExpectedDate, setPoExpectedDate] = useState('')
  const [poShipping, setPoShipping] = useState('0')
  const [poTaxRate, setPoTaxRate] = useState('8')
  const [poNotes, setPoNotes] = useState('')
  const [poLines, setPoLines] = useState<POLineDraft[]>([])

  // Receive Delivery modal
  const [receivePo, setReceivePo] = useState<PurchaseOrder | null>(null)
  const [receiveLines, setReceiveLines] = useState<ReceiveLineDraft[]>([])
  const [receiveNotes, setReceiveNotes] = useState('')
  const [recordExpense, setRecordExpense] = useState(true)

  const openCreateSupplier = () => {
    setEditingSup(null)
    setSupCompany('')
    setSupContact('')
    setSupEmail('')
    setSupPhone('')
    setSupTerms('Net 30')
    setSupLeadDays('7')
    setSupAddress('')
    setError('')
    setSupOpen(true)
  }

  const openEditSupplier = (s: Supplier) => {
    setEditingSup(s)
    setSupCompany(s.company_name)
    setSupContact(s.contact_person)
    setSupEmail(s.email)
    setSupPhone(s.phone)
    setSupTerms(s.payment_terms)
    setSupLeadDays(String(s.lead_time_days))
    setSupAddress(s.address)
    setError('')
    setSupOpen(true)
  }

  const openCreatePO = () => {
    const activeWarehouses = warehouses.filter((w) => w.is_active)
    setPoSupplierId(suppliers[0] ? String(suppliers[0].id) : '')
    setPoWarehouseId(activeWarehouses[0] ? String(activeWarehouses[0].id) : '')
    setPoOrderDate(new Date().toISOString().slice(0, 10))
    setPoExpectedDate('')
    setPoShipping('0')
    setPoTaxRate('8')
    setPoNotes('')
    setPoLines([
      {
        product_id: products[0] ? String(products[0].id) : '',
        quantity_ordered: 25,
        unit_cost: products[0] ? Number(products[0].cost_price) : 0,
      },
    ])
    setError('')
    setPoOpen(true)
  }

  const openReceiveModal = (po: PurchaseOrder) => {
    setReceivePo(po)
    setReceiveNotes('')
    setRecordExpense(true)
    setReceiveLines(
      po.items
        .map((it) => {
          const alreadyDamaged = it.quantity_damaged ?? 0
          const remaining = Math.max(0, it.quantity_ordered - it.quantity_received - alreadyDamaged)
          return {
            item_id: it.id,
            sku: it.product_sku,
            name: it.product_name,
            ordered: it.quantity_ordered,
            already_received: it.quantity_received,
            already_damaged: alreadyDamaged,
            remaining,
            good_qty: remaining,
            damaged_qty: 0,
          }
        })
        .filter((l) => l.remaining > 0),
    )
    setError('')
  }

  const handleSaveSupplier = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {
        company_name: supCompany,
        contact_person: supContact,
        email: supEmail,
        phone: supPhone,
        payment_terms: supTerms,
        lead_time_days: Number(supLeadDays),
        address: supAddress,
      }
      if (editingSup) {
        await apiRequest(`/api/suppliers/${editingSup.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      } else {
        await apiRequest('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }
      setSupOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSupplier = async (s: Supplier) => {
    if (!window.confirm(`Delete supplier "${s.company_name}" (${s.code})?`)) return
    setError('')
    try {
      await apiRequest(`/api/suppliers/${s.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete supplier'
      if (
        role === 'admin' &&
        msg.toLowerCase().includes('purchase orders') &&
        window.confirm(`${msg}\n\nDo you want to PERMANENTLY delete "${s.company_name}" and its purchase orders?`)
      ) {
        try {
          await apiRequest(`/api/suppliers/${s.id}?force=true`, { method: 'DELETE' })
          await onReload()
          return
        } catch (forceErr) {
          setError(forceErr instanceof Error ? forceErr.message : 'Failed to delete supplier')
          return
        }
      }
      setError(msg)
    }
  }

  const updateLine = (idx: number, patch: Partial<POLineDraft>) => {
    setPoLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)))
  }

  const handleProductPick = (idx: number, prodId: string) => {
    const prod = products.find((p) => String(p.id) === prodId)
    updateLine(idx, {
      product_id: prodId,
      unit_cost: prod ? Number(prod.cost_price) : 0,
    })
  }

  const poSubtotal = poLines.reduce((acc, l) => acc + l.quantity_ordered * l.unit_cost, 0)
  const poTotal = poSubtotal * (1 + Number(poTaxRate) / 100) + Number(poShipping || 0)

  const handleCreatePO = async () => {
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(poSupplierId),
          warehouse_id: Number(poWarehouseId),
          order_date: poOrderDate,
          expected_date: poExpectedDate || null,
          tax_rate: Number(poTaxRate),
          shipping_cost: Number(poShipping),
          status: 'ordered',
          notes: poNotes,
          items: poLines.map((l) => ({
            product_id: Number(l.product_id),
            quantity_ordered: Number(l.quantity_ordered),
            unit_cost: Number(l.unit_cost),
          })),
        }),
      })
      setPoOpen(false)
      setPoNotes('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create purchase order')
    } finally {
      setSaving(false)
    }
  }

  const updateReceiveLine = (itemId: number, patch: Partial<ReceiveLineDraft>) => {
    setReceiveLines((prev) => prev.map((line) => (line.item_id === itemId ? { ...line, ...patch } : line)))
  }

  const liveHasDamaged = receiveLines.some((l) => l.damaged_qty > 0)
  const liveAllAccounted = receiveLines.every((l) => l.good_qty + l.damaged_qty >= l.remaining)
  const liveCondition = liveHasDamaged ? 'damaged' : liveAllAccounted ? 'complete' : 'partial'
  const liveInvalid = receiveLines.some((l) => l.good_qty < 0 || l.damaged_qty < 0 || l.good_qty + l.damaged_qty > l.remaining)
  const liveTotalEntered = receiveLines.reduce((acc, l) => acc + l.good_qty + l.damaged_qty, 0)

  const handleConfirmReceive = async () => {
    if (!receivePo) return
    setSaving(true)
    setError('')
    try {
      await apiRequest(`/api/purchase-orders/${receivePo.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          record_expense: recordExpense,
          notes: receiveNotes,
          items: receiveLines.map((l) => ({
            item_id: l.item_id,
            quantity_to_receive: Number(l.good_qty) || 0,
            quantity_damaged: Number(l.damaged_qty) || 0,
          })),
        }),
      })
      setReceivePo(null)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to receive delivery')
    } finally {
      setSaving(false)
    }
  }

  const handleCancelPO = async (poId: number) => {
    setError('')
    try {
      await apiRequest(`/api/purchase-orders/${poId}/cancel`, { method: 'POST' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel PO')
    }
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'pos' ? 'active' : ''}`} onClick={() => setSubTab('pos')}>
            Deliveries &amp; Orders ({purchaseOrders.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'suppliers' ? 'active' : ''}`} onClick={() => setSubTab('suppliers')}>
            Suppliers ({suppliers.length})
          </button>
        </div>

        {canManage && (
          <div className="toolbar-left">
            <button type="button" className="btn btn-secondary" onClick={openCreateSupplier}>
              <Plus size={15} /> Add Supplier
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={suppliers.length === 0 || warehouses.length === 0 || products.length === 0}
              title={suppliers.length === 0 || warehouses.length === 0 || products.length === 0 ? 'Add at least 1 supplier, warehouse, and product first' : 'Order Stock'}
              onClick={openCreatePO}
            >
              <Plus size={15} /> Order Stock
            </button>
          </div>
        )}
      </div>

      {subTab === 'pos' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Supplier</th>
                  <th>Receiving Location</th>
                  <th>Order Date</th>
                  <th>Items Received</th>
                  <th className="text-right">Total</th>
                  <th>Status &amp; Condition</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {purchaseOrders.map((po) => {
                  const cond = po.delivery_condition || 'pending'
                  return (
                    <tr key={po.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>{po.po_number}</td>
                      <td>{po.supplier_name}</td>
                      <td>{po.warehouse_name}</td>
                      <td>{po.order_date}</td>
                      <td>
                        {po.items.map((it) => {
                          const dmg = it.quantity_damaged ?? 0
                          return (
                            <div key={it.id} style={{ fontSize: 12 }}>
                              <span className="mono">{it.product_sku}</span>: <strong>{it.quantity_received}</strong>/{it.quantity_ordered} good
                              {dmg > 0 && (
                                <span style={{ color: 'var(--danger)', marginLeft: 6, fontWeight: 600 }}>
                                  ({dmg} damaged)
                                </span>
                              )}
                            </div>
                          )
                        })}
                        {po.receive_notes && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                            Note: {po.receive_notes}
                          </div>
                        )}
                      </td>
                      <td className="text-right" style={{ fontWeight: 600 }}>{formatMoney(po.total_amount, currency)}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <Badge tone={statusTone(po.status)}>{po.status}</Badge>
                          {po.status !== 'cancelled' && cond !== 'pending' && (
                            <Badge tone={statusTone(cond)}>{CONDITION_LABEL[cond] || cond}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {(po.status === 'ordered' || po.status === 'partial') && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => openReceiveModal(po)}>
                              <PackageCheck size={13} /> Receive Delivery
                            </button>
                          )}
                          {canManage && po.status === 'ordered' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleCancelPO(po.id)} title="Cancel Order">
                              <XCircle size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {purchaseOrders.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No supplier orders yet. Click <strong>Order Stock</strong> to create your first purchase order.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Company</th>
                  <th>Contact Person</th>
                  <th>Email &amp; Phone</th>
                  <th>Terms</th>
                  <th className="text-right">Lead Time</th>
                  <th>Status</th>
                  {canManage && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="mono">{s.code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.company_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.address}</div>
                    </td>
                    <td>{s.contact_person}</td>
                    <td>
                      <div>{s.email}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.phone}</div>
                    </td>
                    <td><Badge tone="info">{s.payment_terms}</Badge></td>
                    <td className="text-right">{s.lead_time_days} days</td>
                    <td><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                    {canManage && (
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditSupplier(s)} title="Edit supplier">
                            <Edit3 size={13} />
                          </button>
                          {role === 'admin' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteSupplier(s)} title="Delete supplier">
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {suppliers.length === 0 && (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No suppliers recorded yet. Click <strong>Add Supplier</strong> to register a vendor.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receive Delivery Modal */}
      <Modal
        open={!!receivePo}
        wide
        title={receivePo ? `Receive Delivery — ${receivePo.po_number} (${receivePo.supplier_name})` : ''}
        onClose={() => setReceivePo(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReceivePo(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || liveInvalid || liveTotalEntered === 0}
              onClick={handleConfirmReceive}
            >
              {saving ? 'Saving...' : 'Confirm Delivery'}
            </button>
          </>
        }
      >
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          Only <strong>Good Qty</strong> is added to sellable shelf stock. Any <strong>Damaged Qty</strong> is recorded separately so your shelves always stay accurate.
        </p>

        <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Delivery condition:</span>
          <Badge tone={statusTone(liveCondition)}>{CONDITION_LABEL[liveCondition]}</Badge>
          {liveInvalid && (
            <span style={{ color: 'var(--danger)', fontSize: 12 }}>Good + Damaged cannot exceed remaining qty.</span>
          )}
        </div>

        <div className="table-wrap" style={{ marginBottom: 14 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="text-right">Remaining</th>
                <th className="text-right">Good Qty (Add to Shelf)</th>
                <th className="text-right">Damaged Qty (Not Stocked)</th>
              </tr>
            </thead>
            <tbody>
              {receiveLines.map((line) => (
                <tr key={line.item_id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{line.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {line.sku} · Ordered {line.ordered}, Received {line.already_received}
                      {line.already_damaged > 0 ? `, Damaged ${line.already_damaged}` : ''}
                    </div>
                  </td>
                  <td className="text-right"><strong>{line.remaining}</strong></td>
                  <td className="text-right">
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max={line.remaining}
                      style={{ width: 96, textAlign: 'right' }}
                      value={line.good_qty}
                      onChange={(e) => updateReceiveLine(line.item_id, { good_qty: Number(e.target.value) })}
                    />
                  </td>
                  <td className="text-right">
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max={line.remaining}
                      style={{ width: 96, textAlign: 'right' }}
                      value={line.damaged_qty}
                      onChange={(e) => updateReceiveLine(line.item_id, { damaged_qty: Number(e.target.value) })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="form-group" style={{ marginBottom: 10 }}>
          <label className="form-label">Delivery Notes (optional)</label>
          <input
            className="input"
            value={receiveNotes}
            onChange={(e) => setReceiveNotes(e.target.value)}
            placeholder="e.g. 2 crushed boxes reported to driver"
          />
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={recordExpense}
            onChange={(e) => setRecordExpense(e.target.checked)}
          />
          Automatically record procurement cost as an expense once order is completed
        </label>
      </Modal>

      {/* Supplier Modal */}
      <Modal
        open={supOpen}
        title={editingSup ? `Edit Supplier — ${editingSup.code}` : 'Add Supplier'}
        onClose={() => setSupOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setSupOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !supCompany} onClick={handleSaveSupplier}>Save Supplier</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Company Name</label>
            <input className="input" value={supCompany} onChange={(e) => setSupCompany(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Contact Person</label>
            <input className="input" value={supContact} onChange={(e) => setSupContact(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input className="input" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Phone</label>
            <input className="input" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Payment Terms</label>
            <input className="input" value={supTerms} onChange={(e) => setSupTerms(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Lead Time (Days)</label>
            <input className="input" type="number" value={supLeadDays} onChange={(e) => setSupLeadDays(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Address</label>
            <input className="input" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} />
          </div>
        </div>
      </Modal>

      {/* Create PO Modal */}
      <Modal
        open={poOpen}
        wide
        title="Order Stock from Supplier"
        onClose={() => setPoOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPoOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || poLines.length === 0} onClick={handleCreatePO}>
              {saving ? 'Creating...' : `Submit Order (${formatMoney(poTotal, currency)})`}
            </button>
          </>
        }
      >
        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="form-group">
            <label className="form-label">Supplier</label>
            <select className="select" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)}>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.company_name} ({s.payment_terms})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Receiving Location</label>
            <select className="select" value={poWarehouseId} onChange={(e) => setPoWarehouseId(e.target.value)}>
              {warehouses.filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Order Date</label>
            <input className="input" type="date" value={poOrderDate} onChange={(e) => setPoOrderDate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Expected Arrival</label>
            <input className="input" type="date" value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Tax Rate (%)</label>
            <input className="input" type="number" step="0.1" value={poTaxRate} onChange={(e) => setPoTaxRate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Freight / Shipping Cost</label>
            <input className="input" type="number" step="0.01" value={poShipping} onChange={(e) => setPoShipping(e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>Order Items</strong>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setPoLines((prev) => [
                  ...prev,
                  {
                    product_id: products[0] ? String(products[0].id) : '',
                    quantity_ordered: 25,
                    unit_cost: products[0] ? Number(products[0].cost_price) : 0,
                  },
                ])
              }
            >
              <Plus size={13} /> Add Line
            </button>
          </div>
          {poLines.map((line, idx) => (
            <div key={idx} className="line-grid cols-4">
              <select className="select" value={line.product_id} onChange={(e) => handleProductPick(idx, e.target.value)}>
                {products.filter((p) => p.is_active || String(p.id) === line.product_id).map((p) => (
                  <option key={p.id} value={p.id}>{p.sku} — {p.name}{p.is_active ? '' : ' (inactive)'}</option>
                ))}
              </select>
              <input
                className="input"
                type="number"
                min="1"
                value={line.quantity_ordered}
                onChange={(e) => updateLine(idx, { quantity_ordered: Number(e.target.value) })}
                placeholder="Qty"
              />
              <input
                className="input"
                type="number"
                step="0.01"
                value={line.unit_cost}
                onChange={(e) => updateLine(idx, { unit_cost: Number(e.target.value) })}
                placeholder="Unit Cost"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={poLines.length === 1}
                onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="form-group">
          <label className="form-label">Notes</label>
          <input className="input" value={poNotes} onChange={(e) => setPoNotes(e.target.value)} placeholder="Delivery instructions..." />
        </div>
      </Modal>
    </div>
  )
}
