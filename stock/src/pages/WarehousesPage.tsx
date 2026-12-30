import { useState } from 'react'
import { ArrowRightLeft, CheckCircle2, Edit3, MapPin, Plus, Trash2 } from 'lucide-react'
import { apiRequest, formatMoney, movementLabel, reasonLabel, statusTone } from '../api'
import { Badge, Modal } from '../components/UI'
import type { Product, StockMovement, UserRole, Warehouse, WarehouseTransfer } from '../types'

export function WarehousesPage({
  warehouses,
  products,
  transfers,
  movements,
  currency,
  role,
  onReload,
}: {
  warehouses: Warehouse[]
  products: Product[]
  transfers: WarehouseTransfer[]
  movements: StockMovement[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canManage = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'locations' | 'transfers' | 'movements'>('locations')
  const [error, setError] = useState('')

  // Warehouse modal (create/edit)
  const [whOpen, setWhOpen] = useState(false)
  const [editingWh, setEditingWh] = useState<Warehouse | null>(null)
  const [whCode, setWhCode] = useState('')
  const [whName, setWhName] = useState('')
  const [whLocation, setWhLocation] = useState('')
  const [whAddress, setWhAddress] = useState('')
  const [whManager, setWhManager] = useState('')
  const [whPhone, setWhPhone] = useState('')
  const [whCapacity, setWhCapacity] = useState('15000')
  const [whActive, setWhActive] = useState(true)

  // Add bin modal
  const [binWhId, setBinWhId] = useState<number | null>(null)
  const [binCode, setBinCode] = useState('')
  const [binZone, setBinZone] = useState('Bulk Pallet')
  const [binAisle, setBinAisle] = useState('')
  const [binRack, setBinRack] = useState('')

  // New transfer modal
  const [trOpen, setTrOpen] = useState(false)
  const [fromWh, setFromWh] = useState('')
  const [toWh, setToWh] = useState('')
  const [trProdId, setTrProdId] = useState('')
  const [trQty, setTrQty] = useState('10')
  const [trImmediate, setTrImmediate] = useState(false)
  const [trNotes, setTrNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const openCreateWh = () => {
    setEditingWh(null)
    setWhCode('')
    setWhName('')
    setWhLocation('')
    setWhAddress('')
    setWhManager('')
    setWhPhone('')
    setWhCapacity('15000')
    setWhActive(true)
    setError('')
    setWhOpen(true)
  }

  const openEditWh = (w: Warehouse) => {
    setEditingWh(w)
    setWhCode(w.code)
    setWhName(w.name)
    setWhLocation(w.location)
    setWhAddress(w.address)
    setWhManager(w.manager_name)
    setWhPhone(w.phone)
    setWhCapacity(String(w.capacity_units))
    setWhActive(w.is_active)
    setError('')
    setWhOpen(true)
  }

  const openTransferModal = () => {
    setFromWh(warehouses[0] ? String(warehouses[0].id) : '')
    setToWh(warehouses[1] ? String(warehouses[1].id) : '')
    setTrProdId(products[0] ? String(products[0].id) : '')
    setTrQty('10')
    setTrImmediate(false)
    setTrNotes('')
    setError('')
    setTrOpen(true)
  }

  const handleSaveWarehouse = async () => {
    setSaving(true)
    setError('')
    try {
      if (editingWh) {
        await apiRequest(`/api/warehouses/${editingWh.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: whName,
            location: whLocation,
            address: whAddress,
            manager_name: whManager,
            phone: whPhone,
            capacity_units: Number(whCapacity),
            is_active: whActive,
          }),
        })
      } else {
        await apiRequest('/api/warehouses', {
          method: 'POST',
          body: JSON.stringify({
            code: whCode,
            name: whName,
            location: whLocation,
            address: whAddress,
            manager_name: whManager,
            phone: whPhone,
            capacity_units: Number(whCapacity),
            is_active: whActive,
          }),
        })
      }
      setWhOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save warehouse')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteBin = async (warehouseId: number, binId: number) => {
    if (!window.confirm('Delete this storage bin?')) return
    setError('')
    try {
      await apiRequest(`/api/warehouses/${warehouseId}/bins/${binId}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bin')
    }
  }

  const handleDeleteWarehouse = async (w: Warehouse) => {
    if (!window.confirm(`Delete warehouse "${w.name}" (${w.code})?`)) return
    setError('')
    try {
      await apiRequest(`/api/warehouses/${w.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete warehouse'
      if (
        role === 'admin' &&
        msg.toLowerCase().includes('referenced') &&
        window.confirm(`${msg}\n\nDo you want to PERMANENTLY delete "${w.name}" and its linked orders, transfers, and stock?`)
      ) {
        try {
          await apiRequest(`/api/warehouses/${w.id}?force=true`, { method: 'DELETE' })
          await onReload()
          return
        } catch (forceErr) {
          setError(forceErr instanceof Error ? forceErr.message : 'Failed to delete warehouse')
          return
        }
      }
      setError(msg)
    }
  }

  const handleAddBin = async () => {
    if (!binWhId) return
    setSaving(true)
    setError('')
    try {
      await apiRequest(`/api/warehouses/${binWhId}/bins`, {
        method: 'POST',
        body: JSON.stringify({
          bin_code: binCode,
          zone: binZone,
          aisle: binAisle,
          rack: binRack,
        }),
      })
      setBinWhId(null)
      setBinCode('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add storage bin')
    } finally {
      setSaving(false)
    }
  }

  const handleCreateTransfer = async () => {
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          from_warehouse_id: Number(fromWh),
          to_warehouse_id: Number(toWh),
          notes: trNotes,
          complete_immediately: trImmediate,
          items: [{ product_id: Number(trProdId), quantity: Number(trQty) }],
        }),
      })
      setTrOpen(false)
      setTrNotes('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed')
    } finally {
      setSaving(false)
    }
  }

  const handleCompleteTransfer = async (id: number) => {
    setError('')
    try {
      await apiRequest(`/api/transfers/${id}/complete`, { method: 'POST' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete transfer')
    }
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'locations' ? 'active' : ''}`} onClick={() => setSubTab('locations')}>
            Warehouses &amp; Bins
          </button>
          <button type="button" className={`tab-btn ${subTab === 'transfers' ? 'active' : ''}`} onClick={() => setSubTab('transfers')}>
            Inter-Warehouse Transfers ({transfers.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'movements' ? 'active' : ''}`} onClick={() => setSubTab('movements')}>
            Stock Movement Ledger
          </button>
        </div>

        <div className="toolbar-left">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={warehouses.length < 2 || products.length === 0}
            onClick={openTransferModal}
            title={warehouses.length < 2 ? 'Requires at least 2 warehouses' : 'Transfer stock'}
          >
            <ArrowRightLeft size={15} /> Transfer Stock
          </button>
          {canManage && (
            <button type="button" className="btn btn-primary" onClick={openCreateWh}>
              <Plus size={15} /> Add Warehouse
            </button>
          )}
        </div>
      </div>

      {subTab === 'locations' && warehouses.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
          No warehouses added yet. Click <strong>Add Warehouse</strong> to create your first storage location.
        </div>
      )}

      {subTab === 'locations' && warehouses.length > 0 && (
        <div className="grid-3">
          {warehouses.map((w) => {
            const pct = w.capacity_units > 0 ? Math.min(100, Math.round((w.total_units_stored / w.capacity_units) * 100)) : 0
            return (
              <div className="card" key={w.id}>
                <div className="card-header">
                  <div>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 700 }}>{w.code}</div>
                    <h3 className="card-title">{w.name}</h3>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={w.is_active ? 'success' : 'neutral'}>{w.is_active ? 'Active' : 'Inactive'}</Badge>
                    {canManage && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditWh(w)} title="Edit warehouse">
                        <Edit3 size={12} />
                      </button>
                    )}
                    {role === 'admin' && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteWarehouse(w)} title="Delete warehouse">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                  <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {w.location} · Manager: {w.manager_name || 'Unassigned'}
                </div>
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                    <span>Utilization ({pct}%)</span>
                    <span>{w.total_units_stored.toLocaleString()} / {w.capacity_units.toLocaleString()}</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  {canManage && (
                    <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Stock Valuation: <strong>{formatMoney(w.stock_value, currency)}</strong>
                    </div>
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong style={{ fontSize: 12.5 }}>Storage Bins ({w.bins.length})</strong>
                    {canManage && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBinWhId(w.id)}>
                        <Plus size={12} /> Bin
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {w.bins.map((b) => (
                      <span key={b.id} className="badge badge-neutral" title={`${b.zone} (${b.aisle}/${b.rack})`}>
                        {b.bin_code} · {b.zone}
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteBin(w.id, b.id)}
                            style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, marginLeft: 3, color: '#64748b' }}
                            title="Delete bin"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {subTab === 'transfers' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Transfer #</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => (
                  <tr key={t.id}>
                    <td className="mono">{t.transfer_number}</td>
                    <td>{t.from_warehouse_name}</td>
                    <td>{t.to_warehouse_name}</td>
                    <td>
                      {t.items.map((it) => (
                        <div key={it.id} style={{ fontSize: 12.5 }}>
                          <span className="mono">{it.product_sku}</span> × {it.quantity}
                        </div>
                      ))}
                    </td>
                    <td><Badge tone={statusTone(t.status)}>{t.status.replace('_', ' ')}</Badge></td>
                    <td>{t.notes || '—'}</td>
                    <td className="text-right">
                      {t.status === 'in_transit' && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleCompleteTransfer(t.id)}>
                          <CheckCircle2 size={13} /> Confirm Receipt
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'movements' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Type</th>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Warehouse</th>
                  <th className="text-right">Change</th>
                  <th className="text-right">Balance</th>
                  <th>By</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{new Date(m.created_at).toLocaleString()}</td>
                    <td><Badge tone={statusTone(m.movement_type)}>{movementLabel(m.movement_type)}</Badge></td>
                    <td className="mono">{m.product_sku}</td>
                    <td>{m.product_name}</td>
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
                    <td>{m.username || 'system'}</td>
                    <td style={{ fontSize: 12.5 }}>
                      {m.reason ? `${reasonLabel(m.reason)} — ` : ''}
                      {m.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Warehouse Modal */}
      <Modal
        open={whOpen}
        title={editingWh ? `Edit Warehouse — ${editingWh.code}` : 'Add Distribution Warehouse'}
        onClose={() => setWhOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setWhOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || (!editingWh && !whCode) || !whName || !whLocation} onClick={handleSaveWarehouse}>
              {saving ? 'Saving...' : editingWh ? 'Save Changes' : 'Create Warehouse'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Warehouse Code</label>
            <input className="input" value={whCode} disabled={!!editingWh} onChange={(e) => setWhCode(e.target.value)} placeholder="e.g. WH-EAST" />
          </div>
          <div className="form-group">
            <label className="form-label">Name</label>
            <input className="input" value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="East Coast Hub" />
          </div>
          <div className="form-group">
            <label className="form-label">City / Region</label>
            <input className="input" value={whLocation} onChange={(e) => setWhLocation(e.target.value)} placeholder="Atlanta, GA" />
          </div>
          <div className="form-group">
            <label className="form-label">Capacity (Units)</label>
            <input className="input" type="number" value={whCapacity} onChange={(e) => setWhCapacity(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Warehouse Manager</label>
            <input className="input" value={whManager} onChange={(e) => setWhManager(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Phone</label>
            <input className="input" value={whPhone} onChange={(e) => setWhPhone(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Street Address</label>
            <input className="input" value={whAddress} onChange={(e) => setWhAddress(e.target.value)} />
          </div>
          {editingWh && (
            <div className="form-group full">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={whActive} onChange={(e) => setWhActive(e.target.checked)} />
                Warehouse Active
              </label>
            </div>
          )}
        </div>
      </Modal>

      {/* Add Bin Modal */}
      <Modal
        open={binWhId !== null}
        title="Add Storage Bin / Aisle Location"
        onClose={() => setBinWhId(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setBinWhId(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !binCode} onClick={handleAddBin}>Add Bin</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Bin Code</label>
            <input className="input" value={binCode} onChange={(e) => setBinCode(e.target.value)} placeholder="e.g. D-04-02" />
          </div>
          <div className="form-group">
            <label className="form-label">Zone</label>
            <input className="input" value={binZone} onChange={(e) => setBinZone(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Aisle</label>
            <input className="input" value={binAisle} onChange={(e) => setBinAisle(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Rack</label>
            <input className="input" value={binRack} onChange={(e) => setBinRack(e.target.value)} />
          </div>
        </div>
      </Modal>

      {/* Stock Transfer Modal */}
      <Modal
        open={trOpen}
        title="Transfer Stock Between Warehouses"
        onClose={() => setTrOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setTrOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !fromWh || !toWh || !trProdId} onClick={handleCreateTransfer}>
              {saving ? 'Processing...' : 'Create Transfer'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">From Warehouse</label>
            <select className="select" value={fromWh} onChange={(e) => setFromWh(e.target.value)}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">To Warehouse</label>
            <select className="select" value={toWh} onChange={(e) => setToWh(e.target.value)}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Product SKU</label>
            <select className="select" value={trProdId} onChange={(e) => setTrProdId(e.target.value)}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Quantity</label>
            <input className="input" type="number" min="1" value={trQty} onChange={(e) => setTrQty(e.target.value)} />
          </div>
          <div className="form-group full">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={trImmediate} onChange={(e) => setTrImmediate(e.target.checked)} />
              Complete receipt immediately (skip in-transit state)
            </label>
          </div>
          <div className="form-group full">
            <label className="form-label">Notes</label>
            <input className="input" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} placeholder="Rebalancing regional depot stock" />
          </div>
        </div>
      </Modal>
    </div>
  )
}
