import { useState } from 'react'
import { Barcode as BarcodeIcon, Download, Edit3, Plus, SlidersHorizontal, Trash2, Upload } from 'lucide-react'
import { apiRequest, downloadCsv, formatMoney } from '../api'
import { ImportProductsModal } from '../components/ImportProductsModal'
import { LabelPrintModal } from '../components/LabelPrintModal'
import { Badge, Modal } from '../components/UI'
import type { Category, Product, UserRole, Warehouse } from '../types'

export function InventoryPage({
  products,
  categories,
  warehouses,
  currency,
  role,
  onReload,
}: {
  products: Product[]
  categories: Category[]
  warehouses: Warehouse[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canEditCatalog = role === 'admin' || role === 'manager'
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<string>('')
  const [lowOnly, setLowOnly] = useState(false)
  const [error, setError] = useState('')

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false)
  const [editingProd, setEditingProd] = useState<Product | null>(null)
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [uom, setUom] = useState('case')
  const [unitsPerCase, setUnitsPerCase] = useState('1')
  const [costPrice, setCostPrice] = useState('0')
  const [wholesalePrice, setWholesalePrice] = useState('0')
  const [retailPrice, setRetailPrice] = useState('0')
  const [reorderLevel, setReorderLevel] = useState('20')
  const [reorderQty, setReorderQty] = useState('50')
  const [initWarehouseId, setInitWarehouseId] = useState<string>('')
  const [initBinId, setInitBinId] = useState<string>('')
  const [initQty, setInitQty] = useState('0')

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [catCode, setCatCode] = useState('')
  const [catName, setCatName] = useState('')
  const [catDesc, setCatDesc] = useState('')

  // Stock adjustment modal
  const [adjustProd, setAdjustProd] = useState<Product | null>(null)
  const [adjWhId, setAdjWhId] = useState<string>('')
  const [adjBinId, setAdjBinId] = useState<string>('')
  const [adjType, setAdjType] = useState<'adjustment' | 'receive' | 'return'>('adjustment')
  const [adjDelta, setAdjDelta] = useState('0')
  const [adjNotes, setAdjNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [labelProducts, setLabelProducts] = useState<Product[] | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const filtered = products.filter((p) => {
    const q = search.trim().toLowerCase()
    if (q && !p.sku.toLowerCase().includes(q) && !p.name.toLowerCase().includes(q) && !p.barcode.toLowerCase().includes(q)) {
      return false
    }
    if (catFilter && String(p.category_id) !== catFilter) return false
    if (lowOnly && !p.low_stock) return false
    return true
  })

  const openCreateProduct = () => {
    setEditingProd(null)
    setSku('')
    setBarcode('')
    setName('')
    setDescription('')
    setCategoryId(categories[0] ? String(categories[0].id) : '')
    setUom('case')
    setUnitsPerCase('1')
    setCostPrice('0')
    setWholesalePrice('0')
    setRetailPrice('0')
    setReorderLevel('20')
    setReorderQty('50')
    setInitWarehouseId(warehouses[0] ? String(warehouses[0].id) : '')
    setInitBinId('')
    setInitQty('0')
    setError('')
    setProdModalOpen(true)
  }

  const openEditProduct = (p: Product) => {
    setEditingProd(p)
    setSku(p.sku)
    setBarcode(p.barcode)
    setName(p.name)
    setDescription(p.description)
    setCategoryId(p.category_id ? String(p.category_id) : '')
    setUom(p.unit_of_measure)
    setUnitsPerCase(String(p.units_per_case))
    setCostPrice(String(p.cost_price))
    setWholesalePrice(String(p.wholesale_price))
    setRetailPrice(String(p.retail_price))
    setReorderLevel(String(p.reorder_level))
    setReorderQty(String(p.reorder_quantity))
    setError('')
    setProdModalOpen(true)
  }

  const handleSaveProduct = async () => {
    setSaving(true)
    setError('')
    try {
      if (editingProd) {
        await apiRequest(`/api/products/${editingProd.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            barcode,
            name,
            description,
            category_id: categoryId ? Number(categoryId) : null,
            unit_of_measure: uom,
            units_per_case: Number(unitsPerCase),
            cost_price: Number(costPrice),
            wholesale_price: Number(wholesalePrice),
            retail_price: Number(retailPrice),
            reorder_level: Number(reorderLevel),
            reorder_quantity: Number(reorderQty),
          }),
        })
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim() || undefined,
            barcode,
            name,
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
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteProduct = async (p: Product) => {
    setError('')
    try {
      await apiRequest(`/api/products/${p.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete SKU')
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

  const openAdjust = (p: Product) => {
    setAdjustProd(p)
    setAdjWhId(warehouses[0] ? String(warehouses[0].id) : '')
    setAdjBinId('')
    setAdjType('adjustment')
    setAdjDelta('0')
    setAdjNotes('')
    setError('')
  }

  const handleAdjust = async () => {
    if (!adjustProd) return
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: adjustProd.id,
          warehouse_id: Number(adjWhId),
          bin_id: adjBinId ? Number(adjBinId) : null,
          movement_type: adjType,
          quantity_change: Number(adjDelta),
          notes: adjNotes,
        }),
      })
      setAdjustProd(null)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed')
    } finally {
      setSaving(false)
    }
  }

  const exportCsv = () => {
    downloadCsv(
      'murumba-inventory.csv',
      ['SKU', 'Barcode', 'Name', 'Category', 'UOM', 'On Hand', 'Reserved', 'Available', 'Reorder Level', 'Cost', 'Wholesale'],
      filtered.map((p) => [
        p.sku,
        p.barcode,
        p.name,
        p.category_name || '',
        p.unit_of_measure,
        p.total_on_hand,
        p.total_reserved,
        p.total_available,
        p.reorder_level,
        p.cost_price,
        p.wholesale_price,
      ]),
    )
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      <div className="toolbar">
        <div className="toolbar-left">
          <input
            className="input"
            style={{ width: 250 }}
            placeholder="Search SKU, product name, barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" style={{ width: 190 }} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
            Low Stock Only
          </label>
        </div>

        <div className="toolbar-left">
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Download size={15} /> Export CSV
          </button>
          <button type="button" className="btn btn-secondary" disabled={filtered.length === 0} onClick={() => setLabelProducts(filtered.slice(0, 60))}>
            <BarcodeIcon size={15} /> Print labels
          </button>
          {canEditCatalog && (
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import CSV
            </button>
          )}
          {canEditCatalog && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCatModalOpen(true)}>
                <Plus size={15} /> Category
              </button>
              <button type="button" className="btn btn-primary" onClick={openCreateProduct}>
                <Plus size={15} /> New SKU
              </button>
            </>
          )}
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product &amp; Pack</th>
                <th>Category</th>
                <th>Warehouse Breakdown</th>
                <th className="text-right">Available / On Hand</th>
                <th className="text-right">Cost</th>
                <th className="text-right">Wholesale</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {p.unit_of_measure} ({p.units_per_case}/pack) · Reorder ≤ {p.reorder_level}
                    </div>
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
                    {p.low_stock ? <Badge tone="danger">Low Stock</Badge> : <Badge tone="success">Healthy</Badge>}
                  </td>
                  <td className="text-right">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={warehouses.length === 0}
                        onClick={() => openAdjust(p)}
                        title={warehouses.length === 0 ? 'Add a warehouse first' : 'Adjust Stock'}
                      >
                        <SlidersHorizontal size={13} /> Adjust
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLabelProducts([p])} title="Print barcode label" aria-label={`Print barcode label for ${p.sku}`}>
                        <BarcodeIcon size={14} />
                      </button>
                      {canEditCatalog && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditProduct(p)} title="Edit SKU">
                          <Edit3 size={13} />
                        </button>
                      )}
                      {role === 'admin' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteProduct(p)} title="Delete SKU">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No SKUs recorded yet. Create categories and add your first product SKU to begin tracking inventory.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit SKU Modal */}
      <Modal
        open={prodModalOpen}
        title={editingProd ? `Edit SKU: ${editingProd.sku}` : 'Create Wholesale SKU'}
        onClose={() => setProdModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setProdModalOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !name} onClick={handleSaveProduct}>
              {saving ? 'Saving...' : 'Save Product'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">SKU Code</label>
            <input className="input" value={sku} disabled={!!editingProd} onChange={(e) => setSku(e.target.value)} placeholder="Automatically generated if left blank" />
          </div>
          <div className="form-group">
            <label className="form-label">Barcode / UPC</label>
            <input className="input" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Optional barcode" />
          </div>
          <div className="form-group full">
            <label className="form-label">Product Name</label>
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
            <label className="form-label">Unit of Measure</label>
            <input className="input" value={uom} onChange={(e) => setUom(e.target.value)} placeholder="case, pallet, sack, unit" />
          </div>
          <div className="form-group">
            <label className="form-label">Units per Case</label>
            <input className="input" type="number" min="1" value={unitsPerCase} onChange={(e) => setUnitsPerCase(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Cost Price</label>
            <input className="input" type="number" step="0.01" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Wholesale Price</label>
            <input className="input" type="number" step="0.01" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Suggested Retail Price</label>
            <input className="input" type="number" step="0.01" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Reorder Threshold</label>
            <input className="input" type="number" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Default Reorder Qty</label>
            <input className="input" type="number" value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} />
          </div>
          {!editingProd && (
            <>
              <div className="form-group">
                <label className="form-label">Opening Warehouse</label>
                <select className="select" value={initWarehouseId} onChange={(e) => setInitWarehouseId(e.target.value)}>
                  <option value="">None</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Opening Quantity</label>
                <input className="input" type="number" min="0" value={initQty} onChange={(e) => setInitQty(e.target.value)} />
              </div>
            </>
          )}
          <div className="form-group full">
            <label className="form-label">Description</label>
            <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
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
            <input className="input" value={catCode} onChange={(e) => setCatCode(e.target.value)} placeholder="e.g. FRZ" />
          </div>
          <div className="form-group">
            <label className="form-label">Name</label>
            <input className="input" value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Frozen Goods" />
          </div>
          <div className="form-group full">
            <label className="form-label">Description</label>
            <input className="input" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
          </div>
        </div>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={!!adjustProd}
        title={adjustProd ? `Adjust Stock — ${adjustProd.sku} (${adjustProd.name})` : ''}
        onClose={() => setAdjustProd(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAdjustProd(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || Number(adjDelta) === 0} onClick={handleAdjust}>
              {saving ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Warehouse</label>
            <select className="select" value={adjWhId} onChange={(e) => setAdjWhId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Movement Type</label>
            <select className="select" value={adjType} onChange={(e) => setAdjType(e.target.value as 'adjustment' | 'receive' | 'return')}>
              <option value="adjustment">Cycle Count / Shrinkage Adjustment</option>
              <option value="receive">Manual Stock Receipt (+)</option>
              <option value="return">Customer Return (+)</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Quantity Change (use negative to deduct)</label>
            <input className="input" type="number" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Reason / Notes</label>
            <input className="input" value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="e.g. Q4 cycle count variance or damaged pallets" />
          </div>
        </div>
      </Modal>
      {labelProducts && <LabelPrintModal products={labelProducts} currency={currency} onClose={() => setLabelProducts(null)} />}
      {importOpen && <ImportProductsModal onClose={() => setImportOpen(false)} onImported={onReload} />}
    </div>
  )
}
