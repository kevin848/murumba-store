import { useState } from 'react'
import { Check, ClipboardCheck, Download, Edit3, Image as ImageIcon, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react'
import { apiRequest, downloadCsv, formatMoney, reasonLabel, statusTone, stockStatusLabel } from '../api'
import { Badge, Modal } from '../components/UI'
import type { AdjustmentReason, Category, Product, StockAdjustment, StockReturn, UserRole, Warehouse } from '../types'

const REASON_OPTIONS: Array<{ value: AdjustmentReason; label: string }> = [
  { value: 'counting_error', label: 'Counting error' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'expired', label: 'Expired' },
  { value: 'theft', label: 'Theft / Missing' },
  { value: 'found_stock', label: 'Found extra stock' },
  { value: 'spoiled', label: 'Spoiled' },
  { value: 'other', label: 'Other' },
]

function resizeImageToDataUrl(file: File, maxSize = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file'))
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(String(reader.result))
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function InventoryPage({
  products,
  categories,
  warehouses,
  adjustments,
  stockReturns,
  currency,
  role,
  onReload,
}: {
  products: Product[]
  categories: Category[]
  warehouses: Warehouse[]
  adjustments: StockAdjustment[]
  stockReturns: StockReturn[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canEditCatalog = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'catalog' | 'counts' | 'returns'>('catalog')
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false)
  const [editingProd, setEditingProd] = useState<Product | null>(null)
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [name, setName] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [uom, setUom] = useState('piece')
  const [unitsPerCase, setUnitsPerCase] = useState('1')
  const [costPrice, setCostPrice] = useState('0')
  const [wholesalePrice, setWholesalePrice] = useState('0')
  const [retailPrice, setRetailPrice] = useState('0')
  const [reorderLevel, setReorderLevel] = useState('20')
  const [reorderQty, setReorderQty] = useState('50')
  const [initWarehouseId, setInitWarehouseId] = useState<string>('')
  const [initBinId, setInitBinId] = useState<string>('')
  const [initQty, setInitQty] = useState('0')
  const [prodActive, setProdActive] = useState(true)

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [catCode, setCatCode] = useState('')
  const [catName, setCatName] = useState('')
  const [catDesc, setCatDesc] = useState('')

  // Physical Count / Adjust modal
  const [adjustProd, setAdjustProd] = useState<Product | null>(null)
  const [adjWhId, setAdjWhId] = useState<string>('')
  const [adjCountedQty, setAdjCountedQty] = useState('0')
  const [adjReason, setAdjReason] = useState<AdjustmentReason>('counting_error')
  const [adjNotes, setAdjNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Review adjustment modal
  const [reviewAdj, setReviewAdj] = useState<StockAdjustment | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')

  const pendingAdjustments = adjustments.filter((a) => a.status === 'pending')

  const getProductStockStatus = (p: Product): 'in_stock' | 'low_stock' | 'out_of_stock' => {
    if (p.stock_status) return p.stock_status
    if (p.total_available <= 0) return 'out_of_stock'
    if (p.total_available <= p.reorder_level) return 'low_stock'
    return 'in_stock'
  }

  const filtered = products.filter((p) => {
    const q = search.trim().toLowerCase()
    if (q && !p.sku.toLowerCase().includes(q) && !p.name.toLowerCase().includes(q) && !p.barcode.toLowerCase().includes(q)) {
      return false
    }
    if (catFilter && String(p.category_id) !== catFilter) return false
    if (statusFilter && getProductStockStatus(p) !== statusFilter) return false
    return true
  })

  const openCreateProduct = () => {
    setEditingProd(null)
    setSku('')
    setBarcode('')
    setName('')
    setImageUrl('')
    setDescription('')
    setCategoryId(categories[0] ? String(categories[0].id) : '')
    setUom('piece')
    setUnitsPerCase('1')
    setCostPrice('0')
    setWholesalePrice('0')
    setRetailPrice('0')
    setReorderLevel('20')
    setReorderQty('50')
    setInitWarehouseId(warehouses[0] ? String(warehouses[0].id) : '')
    setInitBinId('')
    setInitQty('0')
    setProdActive(true)
    setError('')
    setNotice('')
    setProdModalOpen(true)
  }

  const openEditProduct = (p: Product) => {
    setEditingProd(p)
    setSku(p.sku)
    setBarcode(p.barcode)
    setName(p.name)
    setImageUrl(p.image_url || '')
    setDescription(p.description)
    setCategoryId(p.category_id ? String(p.category_id) : '')
    setUom(p.unit_of_measure)
    setUnitsPerCase(String(p.units_per_case))
    setCostPrice(String(p.cost_price))
    setWholesalePrice(String(p.wholesale_price))
    setRetailPrice(String(p.retail_price))
    setReorderLevel(String(p.reorder_level))
    setReorderQty(String(p.reorder_quantity))
    setProdActive(p.is_active)
    setError('')
    setNotice('')
    setProdModalOpen(true)
  }

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const dataUrl = await resizeImageToDataUrl(file, 320)
      setImageUrl(dataUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image')
    }
  }

  const handleSaveProduct = async () => {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (editingProd) {
        await apiRequest(`/api/products/${editingProd.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            barcode,
            name,
            image_url: imageUrl,
            description,
            category_id: categoryId ? Number(categoryId) : null,
            unit_of_measure: uom,
            units_per_case: Number(unitsPerCase),
            cost_price: Number(costPrice),
            wholesale_price: Number(wholesalePrice),
            retail_price: Number(retailPrice),
            reorder_level: Number(reorderLevel),
            reorder_quantity: Number(reorderQty),
            is_active: prodActive,
          }),
        })
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim() || undefined,
            barcode,
            name,
            image_url: imageUrl,
            description,
            category_id: categoryId ? Number(categoryId) : null,
            unit_of_measure: uom,
            units_per_case: Number(unitsPerCase),
            cost_price: Number(costPrice),
            wholesale_price: Number(wholesalePrice),
            retail_price: Number(retailPrice),
            reorder_level: Number(reorderLevel),
            reorder_quantity: Number(reorderQty),
            initial_warehouse_id: initWarehouseId ? Number(initWarehouseId) : null,
            initial_bin_id: initBinId ? Number(initBinId) : null,
            initial_quantity: Number(initQty) || 0,
          }),
        })
      }
      setProdModalOpen(false)
      setNotice(editingProd ? 'Product updated.' : 'Product added to catalog.')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteProduct = async (p: Product) => {
    if (!window.confirm(`Delete product "${p.name}" (${p.sku})?`)) return
    setError('')
    setNotice('')
    try {
      const res = await apiRequest<{ status: 'deleted' | 'deactivated'; name: string }>(`/api/products/${p.id}`, { method: 'DELETE' })
      if (res.status === 'deactivated') {
        const force = window.confirm(
          `${res.name} has order or transfer history, so it was deactivated instead of deleted.\n\nDo you want to PERMANENTLY delete "${res.name}" and its linked order/transfer line items?`,
        )
        if (force) {
          await apiRequest<{ status: 'deleted' | 'deactivated'; name: string }>(`/api/products/${p.id}?force=true`, { method: 'DELETE' })
          setNotice(`${res.name} permanently deleted from catalog.`)
          await onReload()
          return
        }
        setNotice(`${res.name} has order history, so it was deactivated instead of deleted. Re-activate it from Edit Item if needed.`)
      } else {
        setNotice(`${res.name} deleted from catalog.`)
      }
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product')
    }
  }

  const handleSaveCategory = async () => {
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ code: catCode, name: catName, description: catDesc }),
      })
      setCatModalOpen(false)
      setCatCode('')
      setCatName('')
      setCatDesc('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category')
    } finally {
      setSaving(false)
    }
  }

  const getExpectedQty = (p: Product | null, whId: string) => {
    if (!p || !whId) return 0
    const row = p.warehouse_breakdown.find((w) => String(w.warehouse_id) === whId)
    return row ? row.quantity_on_hand : 0
  }

  const openAdjust = (p: Product) => {
    const defaultWh = p.warehouse_breakdown[0]
      ? String(p.warehouse_breakdown[0].warehouse_id)
      : (warehouses[0] ? String(warehouses[0].id) : '')
    const expected = getExpectedQty(p, defaultWh)
    setAdjustProd(p)
    setAdjWhId(defaultWh)
    setAdjCountedQty(String(expected))
    setAdjReason('counting_error')
    setAdjNotes('')
    setError('')
    setNotice('')
  }

  const handleWhChangeForCount = (whId: string) => {
    setAdjWhId(whId)
    setAdjCountedQty(String(getExpectedQty(adjustProd, whId)))
  }

  const expectedCount = getExpectedQty(adjustProd, adjWhId)
  const countedNum = Number(adjCountedQty)
  const countDelta = Number.isFinite(countedNum) ? countedNum - expectedCount : 0

  const handleAdjust = async () => {
    if (!adjustProd) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await apiRequest<{ status: string; message?: string }>('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: adjustProd.id,
          warehouse_id: Number(adjWhId),
          counted_qty: Number(adjCountedQty),
          reason: adjReason,
          notes: adjNotes,
        }),
      })
      setAdjustProd(null)
      setNotice(
        res.message ||
          (res.status === 'pending'
            ? 'Count submitted for manager approval.'
            : 'Stock count applied.'),
      )
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Count adjustment failed')
    } finally {
      setSaving(false)
    }
  }

  const handleReviewAdjustment = async (decision: 'approve' | 'reject') => {
    if (!reviewAdj) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/api/inventory/adjustments/${reviewAdj.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, review_notes: reviewNotes }),
      })
      setNotice(
        decision === 'approve'
          ? `Approved ${reviewAdj.adjustment_number} and updated stock.`
          : `Rejected ${reviewAdj.adjustment_number}. Stock was not changed.`,
      )
      setReviewAdj(null)
      setReviewNotes('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed')
    } finally {
      setSaving(false)
    }
  }

  const exportCsv = () => {
    downloadCsv(
      'murumba-catalog.csv',
      ['SKU', 'Barcode', 'Name', 'Category', 'Unit', 'On Hand', 'Reserved', 'Available', 'Status', 'Reorder Level', 'Cost', 'Selling Price'],
      filtered.map((p) => [
        p.sku,
        p.barcode,
        p.name,
        p.category_name || '',
        p.unit_of_measure,
        p.total_on_hand,
        p.total_reserved,
        p.total_available,
        stockStatusLabel(getProductStockStatus(p)),
        p.reorder_level,
        p.cost_price,
        p.wholesale_price,
      ]),
    )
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
          <button type="button" className={`tab-btn ${subTab === 'catalog' ? 'active' : ''}`} onClick={() => setSubTab('catalog')}>
            Catalog ({products.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'counts' ? 'active' : ''}`} onClick={() => setSubTab('counts')}>
            Counts &amp; Approvals ({pendingAdjustments.length > 0 ? `${pendingAdjustments.length} pending` : adjustments.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'returns' ? 'active' : ''}`} onClick={() => setSubTab('returns')}>
            Returns Log ({stockReturns.length})
          </button>
        </div>

        {subTab === 'catalog' && (
          <div className="toolbar-left">
            <button type="button" className="btn btn-secondary" onClick={exportCsv}>
              <Download size={15} /> Export CSV
            </button>
            {canEditCatalog && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setCatModalOpen(true)}>
                  <Plus size={15} /> Category
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateProduct}>
                  <Plus size={15} /> Add Item
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {subTab === 'catalog' && (
        <>
          <div className="toolbar" style={{ marginTop: -4 }}>
            <div className="toolbar-left">
              <input
                className="input"
                style={{ width: 250 }}
                placeholder="Search name, SKU, or barcode..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select className="select" style={{ width: 180 }} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select className="select" style={{ width: 160 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Code / Barcode</th>
                    <th>Category</th>
                    <th>Locations</th>
                    <th className="text-right">Available / On Shelf</th>
                    <th className="text-right">Cost</th>
                    <th className="text-right">Selling Price</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => {
                    const st = getProductStockStatus(p)
                    return (
                      <tr key={p.id}>
                        <td className="cell-item">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {p.image_url ? (
                              <img
                                src={p.image_url}
                                alt={p.name}
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: 8,
                                  objectFit: 'cover',
                                  border: '1px solid var(--border)',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: 8,
                                  background: 'var(--surface-muted)',
                                  border: '1px solid var(--border)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: 'var(--text-muted)',
                                  flexShrink: 0,
                                }}
                              >
                                <ImageIcon size={16} />
                              </div>
                            )}
                            <div>
                              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                                {p.name}
                                {!p.is_active && <Badge tone="neutral">Inactive</Badge>}
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {p.unit_of_measure}{p.units_per_case > 1 ? ` (${p.units_per_case}/pack)` : ''} · Warn at ≤ {p.reorder_level}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="cell-code">
                          <div className="mono" style={{ fontWeight: 600 }}>{p.sku}</div>
                          {p.barcode && <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{p.barcode}</div>}
                        </td>
                        <td>{p.category_name || '—'}</td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {p.warehouse_breakdown.length === 0 ? (
                              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>No stock</span>
                            ) : (
                              p.warehouse_breakdown.map((w) => (
                                <span key={w.warehouse_id} className="badge badge-neutral">
                                  {w.warehouse_code}: {w.quantity_on_hand}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="text-right">
                          <strong>{p.total_available}</strong>{' '}
                          <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>/ {p.total_on_hand}</span>
                          {p.total_reserved > 0 && (
                            <div style={{ fontSize: 11, color: 'var(--warning)' }}>{p.total_reserved} reserved</div>
                          )}
                        </td>
                        <td className="text-right">{formatMoney(p.cost_price, currency)}</td>
                        <td className="text-right">{formatMoney(p.wholesale_price, currency)}</td>
                        <td>
                          <Badge tone={statusTone(st)}>{stockStatusLabel(st)}</Badge>
                        </td>
                        <td className="text-right">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={warehouses.length === 0}
                              onClick={() => openAdjust(p)}
                              title={warehouses.length === 0 ? 'Add a warehouse first' : 'Count or adjust stock'}
                            >
                              <ClipboardCheck size={13} /> Count
                            </button>
                            {canEditCatalog && (
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditProduct(p)} title="Edit item">
                                <Edit3 size={13} />
                              </button>
                            )}
                            {role === 'admin' && (
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteProduct(p)} title="Delete item (deactivates it if it has order history)">
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                        No items match your filter. Add an item to start building your catalog.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'counts' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Physical Counts &amp; Adjustment Requests</h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {canEditCatalog
                  ? 'Review count differences submitted by staff. Stock only changes after approval.'
                  : 'Track the count adjustments you submitted for manager review.'}
              </p>
            </div>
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
                  <th className="text-right">Diff</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>By</th>
                  {canEditCatalog && <th className="text-right">Review</th>}
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{a.adjustment_number}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{a.product_name}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.product_sku}</div>
                    </td>
                    <td>{a.warehouse_name}</td>
                    <td className="text-right">{a.expected_qty}</td>
                    <td className="text-right"><strong>{a.counted_qty}</strong></td>
                    <td className="text-right" style={{ fontWeight: 600, color: a.quantity_change >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {a.quantity_change >= 0 ? `+${a.quantity_change}` : a.quantity_change}
                    </td>
                    <td>
                      <div>{reasonLabel(a.reason)}</div>
                      {a.notes && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.notes}</div>}
                    </td>
                    <td>
                      <Badge tone={statusTone(a.status)}>{a.status}</Badge>
                      {a.review_notes && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{a.review_notes}</div>
                      )}
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      <div>{a.requested_by_username || 'system'}</div>
                      {a.reviewed_by_username && a.status !== 'pending' && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Reviewed: {a.reviewed_by_username}</div>
                      )}
                    </td>
                    {canEditCatalog && (
                      <td className="text-right">
                        {a.status === 'pending' ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setReviewAdj(a)
                              setReviewNotes('')
                              setError('')
                            }}
                          >
                            Review
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Done</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {adjustments.length === 0 && (
                  <tr>
                    <td colSpan={canEditCatalog ? 10 : 9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No physical counts or adjustments recorded yet. Click <strong>Count</strong> on any catalog item to start.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'returns' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <RotateCcw size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Returns Log (Resell vs. Damaged)
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Resellable items return to shelf stock. Damaged/discarded items are tracked separately without inflating stock.
              </p>
            </div>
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
                      No returns logged yet. Record customer returns from the <strong>Stock Out (Sales)</strong> page.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create/Edit Item Modal */}
      <Modal
        open={prodModalOpen}
        title={editingProd ? `Edit Item: ${editingProd.sku}` : 'Add Item to Catalog'}
        onClose={() => setProdModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setProdModalOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !name} onClick={handleSaveProduct}>
              {saving ? 'Saving...' : 'Save Item'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Product Photo (upload or paste URL)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Preview"
                  style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border)' }}
                />
              ) : (
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 8,
                    background: 'var(--surface-muted)',
                    border: '1px dashed var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  <ImageIcon size={20} />
                </div>
              )}
              <input
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or upload below"
              />
              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={13} /> Upload
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                />
              </label>
              {imageUrl && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImageUrl('')} title="Remove photo">
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">SKU Code</label>
            <input className="input" value={sku} disabled={!!editingProd} onChange={(e) => setSku(e.target.value)} placeholder="Auto-generated if left blank" />
          </div>
          <div className="form-group">
            <label className="form-label">Barcode</label>
            <input className="input" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Optional barcode" />
          </div>
          <div className="form-group full">
            <label className="form-label">Item Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Category</label>
            <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Unit</label>
            <input className="input" value={uom} onChange={(e) => setUom(e.target.value)} placeholder="piece, box, kg, case" />
          </div>
          <div className="form-group">
            <label className="form-label">Units per Pack</label>
            <input className="input" type="number" min="1" value={unitsPerCase} onChange={(e) => setUnitsPerCase(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Cost Price (what you pay)</label>
            <input className="input" type="number" step="0.01" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Selling Price (wholesale)</label>
            <input className="input" type="number" step="0.01" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Suggested Retail Price</label>
            <input className="input" type="number" step="0.01" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Low-Stock Warning Level</label>
            <input className="input" type="number" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Default Reorder Qty</label>
            <input className="input" type="number" value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} />
          </div>
          {!editingProd && (
            <>
              <div className="form-group">
                <label className="form-label">Starting Location</label>
                <select className="select" value={initWarehouseId} onChange={(e) => setInitWarehouseId(e.target.value)}>
                  <option value="">None</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Starting Quantity</label>
                <input className="input" type="number" min="0" value={initQty} onChange={(e) => setInitQty(e.target.value)} />
              </div>
            </>
          )}
          <div className="form-group full">
            <label className="form-label">Description</label>
            <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {editingProd && (
            <div className="form-group full">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={prodActive} onChange={(e) => setProdActive(e.target.checked)} />
                Active — available for new orders (uncheck to hide from pickers; order history is kept)
              </label>
            </div>
          )}
        </div>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        title="New Product Category"
        onClose={() => setCatModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCatModalOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !catCode || !catName} onClick={handleSaveCategory}>Create</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Code</label>
            <input className="input" value={catCode} onChange={(e) => setCatCode(e.target.value)} placeholder="e.g. BEV" />
          </div>
          <div className="form-group">
            <label className="form-label">Name</label>
            <input className="input" value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Beverages" />
          </div>
          <div className="form-group full">
            <label className="form-label">Description</label>
            <input className="input" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
          </div>
        </div>
      </Modal>

      {/* Physical Count / Adjust Modal */}
      <Modal
        open={!!adjustProd}
        title={adjustProd ? `Count Stock — ${adjustProd.name}` : ''}
        onClose={() => setAdjustProd(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAdjustProd(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || countDelta === 0 || countedNum < 0} onClick={handleAdjust}>
              {saving ? 'Saving...' : canEditCatalog ? 'Approve & Update Stock' : 'Submit for Manager Approval'}
            </button>
          </>
        }
      >
        {!canEditCatalog && (
          <div
            style={{
              background: 'var(--warning-soft)',
              color: '#92400e',
              padding: '8px 12px',
              borderRadius: 8,
              fontSize: 12.5,
              marginBottom: 12,
            }}
          >
            Your count will be saved as <strong>Pending</strong> until a manager approves it.
          </div>
        )}
        <div className="form-grid">
          <div className="form-group full">
            <label className="form-label">Location</label>
            <select className="select" value={adjWhId} onChange={(e) => handleWhChangeForCount(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">System Expects</label>
            <input className="input" value={expectedCount} disabled />
          </div>
          <div className="form-group">
            <label className="form-label">Actual Count on Shelf</label>
            <input className="input" type="number" min="0" value={adjCountedQty} onChange={(e) => setAdjCountedQty(e.target.value)} />
          </div>
          <div className="form-group full">
            <div style={{ fontSize: 13 }}>
              Difference:{' '}
              <strong style={{ color: countDelta > 0 ? 'var(--success)' : countDelta < 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                {countDelta > 0 ? `+${countDelta} units (more than expected)` : countDelta < 0 ? `${countDelta} units (less than expected)` : '0 (matches system)'}
              </strong>
            </div>
          </div>
          <div className="form-group full">
            <label className="form-label">Reason for Difference</label>
            <select className="select" value={adjReason} onChange={(e) => setAdjReason(e.target.value as AdjustmentReason)}>
              {REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Notes (optional)</label>
            <input className="input" value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="e.g. 2 bottles broken on shelf A3" />
          </div>
        </div>
      </Modal>

      {/* Manager Review Modal */}
      <Modal
        open={!!reviewAdj}
        title={reviewAdj ? `Review Count — ${reviewAdj.adjustment_number}` : ''}
        onClose={() => setReviewAdj(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReviewAdj(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              style={{ color: 'var(--danger)' }}
              onClick={() => void handleReviewAdjustment('reject')}
            >
              <X size={14} /> Reject
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void handleReviewAdjustment('approve')}
            >
              <Check size={14} /> Approve &amp; Apply
            </button>
          </>
        }
      >
        {reviewAdj && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13.5 }}>
              <strong>{reviewAdj.product_name}</strong> <span className="mono">({reviewAdj.product_sku})</span> at{' '}
              <strong>{reviewAdj.warehouse_name}</strong>
            </div>
            <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
              <span>Expected: <strong>{reviewAdj.expected_qty}</strong></span>
              <span>Counted: <strong>{reviewAdj.counted_qty}</strong></span>
              <span>
                Difference:{' '}
                <strong style={{ color: reviewAdj.quantity_change >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {reviewAdj.quantity_change >= 0 ? `+${reviewAdj.quantity_change}` : reviewAdj.quantity_change}
                </strong>
              </span>
            </div>
            <div style={{ fontSize: 13 }}>
              Reason: <Badge tone="warning">{reasonLabel(reviewAdj.reason)}</Badge>{' '}
              {reviewAdj.notes && <span style={{ color: 'var(--text-muted)' }}>— {reviewAdj.notes}</span>}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Submitted by <strong>{reviewAdj.requested_by_username || 'staff'}</strong> on{' '}
              {new Date(reviewAdj.created_at).toLocaleString()}
            </div>
            <div className="form-group">
              <label className="form-label">Manager Review Note (optional)</label>
              <input
                className="input"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="e.g. Verified on shelf with storekeeper"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
