import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardList, Plus, Save, ScanBarcode, XCircle } from 'lucide-react'
import { apiRequest, downloadCsv, formatMoney, statusTone } from '../api'
import { Badge, Modal, StatCard } from '../components/UI'
import type { Category, StockTake, UserRole, Warehouse } from '../types'

export function StockTakePage({ warehouses, categories, currency, role, onReload }: {
  warehouses: Warehouse[]
  categories: Category[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
}) {
  const canPost = role === 'admin' || role === 'manager'
  const [takes, setTakes] = useState<StockTake[]>([])
  const [version, setVersion] = useState(0)
  const [current, setCurrent] = useState<StockTake | null>(null)
  const [counts, setCounts] = useState<Record<number, string>>({})
  const [scan, setScan] = useState('')
  const [filter, setFilter] = useState<'all' | 'uncounted' | 'variance'>('all')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [saving, setSaving] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [newWh, setNewWh] = useState('')
  const [newCat, setNewCat] = useState('')
  const [newZero, setNewZero] = useState(false)
  const [newNotes, setNewNotes] = useState('')

  useEffect(() => {
    apiRequest<StockTake[]>('/api/stock-takes').then(setTakes).catch(() => undefined)
  }, [version])

  const openTake = async (id: number) => {
    setError('')
    setInfo('')
    try {
      const t = await apiRequest<StockTake>(`/api/stock-takes/${id}`)
      setCurrent(t)
      setCounts(Object.fromEntries(t.lines.map((l) => [l.id, l.counted_quantity === null ? '' : String(l.counted_quantity)])))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stock take')
    }
  }

  const createTake = async () => {
    setSaving(true)
    setError('')
    try {
      const t = await apiRequest<StockTake>('/api/stock-takes', {
        method: 'POST',
        body: JSON.stringify({
          warehouse_id: Number(newWh),
          category_id: newCat ? Number(newCat) : null,
          include_zero_stock: newZero,
          notes: newNotes,
        }),
      })
      setNewOpen(false)
      setVersion((v) => v + 1)
      await openTake(t.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start stock take')
    } finally {
      setSaving(false)
    }
  }

  const dirty = current ? current.lines.filter((l) => (counts[l.id] ?? '') !== (l.counted_quantity === null ? '' : String(l.counted_quantity))) : []

  const saveCounts = async (): Promise<StockTake | null> => {
    if (!current || dirty.length === 0) return current
    const t = await apiRequest<StockTake>(`/api/stock-takes/${current.id}/counts`, {
      method: 'PATCH',
      body: JSON.stringify({ lines: dirty.map((l) => ({ line_id: l.id, counted_quantity: counts[l.id] === '' ? null : Number(counts[l.id]) })) }),
    })
    setCurrent(t)
    setVersion((v) => v + 1)
    return t
  }

  const runAction = async (action: 'save' | 'complete' | 'cancel') => {
    if (!current) return
    if (action === 'complete' && !window.confirm('Post all counted variances to stock? This cannot be undone.')) return
    if (action === 'cancel' && !window.confirm('Cancel this stock take? Counts will be discarded.')) return
    setSaving(true)
    setError('')
    setInfo('')
    try {
      if (action !== 'cancel') await saveCounts()
      if (action === 'save') setInfo('Counts saved.')
      else {
        const t = await apiRequest<StockTake>(`/api/stock-takes/${current.id}/${action}`, { method: 'POST' })
        setCurrent(t)
        setVersion((v) => v + 1)
        setInfo(action === 'complete' ? 'Stock take posted. Stock levels now match your counts.' : 'Stock take cancelled.')
        await onReload()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setSaving(false)
    }
  }

  const handleScan = () => {
    const code = scan.trim().toLowerCase()
    if (!current || !code) return
    const line = current.lines.find((l) => l.product_barcode.toLowerCase() === code || l.product_sku.toLowerCase() === code)
    setScan('')
    if (!line) {
      setError(`"${code}" is not part of this count.`)
      return
    }
    setError('')
    setCounts((c) => ({ ...c, [line.id]: String(Number(c[line.id] || 0) + 1) }))
    setInfo(`+1 ${line.product_name}`)
  }

  const liveLines = useMemo(() => {
    if (!current) return []
    return current.lines.map((l) => {
      const raw = counts[l.id] ?? ''
      const counted = raw === '' ? null : Number(raw)
      const variance = counted === null ? null : counted - l.expected_quantity
      return { ...l, counted, variance, value: variance === null ? 0 : variance * Number(l.unit_cost) }
    })
  }, [current, counts])

  const shown = liveLines.filter((l) => filter === 'all' || (filter === 'uncounted' ? l.counted === null : (l.variance ?? 0) !== 0))
  const countedN = liveLines.filter((l) => l.counted !== null).length
  const netValue = liveLines.reduce((a, l) => a + l.value, 0)
  const editable = current?.status === 'in_progress'

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      {info && <div className="alert-success">{info}</div>}
      {!current ? (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Stock takes &amp; cycle counts</div>
            <button type="button" className="btn btn-primary" onClick={() => { setNewWh(String(warehouses.find((w) => w.is_active)?.id ?? '')); setNewOpen(true) }}>
              <Plus size={15} /> Start stock take
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Count</th><th>Warehouse</th><th>Status</th><th>Started</th><th className="text-right">Progress</th><th className="text-right">Variance units</th><th className="text-right">Variance value</th><th></th></tr></thead>
              <tbody>
                {takes.map((t) => (
                  <tr key={t.id}>
                    <td className="mono">{t.take_number}</td>
                    <td>{t.warehouse_name}</td>
                    <td><Badge tone={statusTone(t.status)}>{t.status.replace('_', ' ')}</Badge></td>
                    <td>{new Date(t.created_at).toLocaleString()}</td>
                    <td className="text-right">{t.counted_lines}/{t.total_lines}</td>
                    <td className="text-right">{t.variance_units > 0 ? '+' : ''}{t.variance_units}</td>
                    <td className="text-right">{formatMoney(t.variance_value, currency)}</td>
                    <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => void openTake(t.id)}><ClipboardList size={13} /> {t.status === 'in_progress' ? 'Count' : 'View'}</button></td>
                  </tr>
                ))}
                {takes.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No stock takes yet. Start one to reconcile physical stock.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-left">
              <button type="button" className="btn btn-secondary" onClick={() => { setCurrent(null); setInfo(''); setError('') }}>Back to list</button>
              <strong>{current.take_number}</strong> · {current.warehouse_name}
              <Badge tone={statusTone(current.status)}>{current.status.replace('_', ' ')}</Badge>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={() => downloadCsv(`${current.take_number}.csv`, ['SKU', 'Barcode', 'Product', 'Expected', 'Counted', 'Variance', 'Variance value'],
                liveLines.map((l) => [l.product_sku, l.product_barcode, l.product_name, l.expected_quantity, l.counted ?? '', l.variance ?? '', l.value.toFixed(2)]))}>Export</button>
              {editable && <button type="button" className="btn btn-secondary" disabled={saving || dirty.length === 0} onClick={() => void runAction('save')}><Save size={15} /> Save counts</button>}
              {editable && canPost && <button type="button" className="btn btn-danger" disabled={saving} onClick={() => void runAction('cancel')}><XCircle size={15} /> Cancel</button>}
              {editable && canPost && <button type="button" className="btn btn-primary" disabled={saving || countedN === 0} onClick={() => void runAction('complete')}><CheckCircle2 size={15} /> Post variances</button>}
            </div>
          </div>
          <div className="grid-kpis" style={{ marginBottom: 16 }}>
            <StatCard label="Counted" value={`${countedN}/${liveLines.length}`} sub={`${Math.round((countedN / Math.max(1, liveLines.length)) * 100)}% complete`} />
            <StatCard label="Lines with variance" value={liveLines.filter((l) => (l.variance ?? 0) !== 0).length} />
            <StatCard label="Net variance value" value={formatMoney(netValue, currency)} sub="At cost price" />
          </div>
          <div className="card">
            <div className="card-header">
              {editable ? (
                <div className="pos-scan" style={{ flex: 1, margin: 0 }}>
                  <ScanBarcode size={18} />
                  <input className="input" autoFocus placeholder="Scan barcode to add +1 to its count" value={scan}
                    onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleScan() }} />
                </div>
              ) : <div className="card-title">Count results</div>}
              <div className="tabs" style={{ margin: 0 }}>
                {(['all', 'uncounted', 'variance'] as const).map((f) => (
                  <button type="button" key={f} className={`tab-btn ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>{f}</button>
                ))}
              </div>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>SKU</th><th>Product</th><th className="text-right">Expected</th><th style={{ width: 120 }}>Counted</th><th className="text-right">Variance</th><th className="text-right">Value</th></tr></thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id}>
                      <td className="mono">{l.product_sku}</td>
                      <td>{l.product_name}</td>
                      <td className="text-right">{l.expected_quantity}</td>
                      <td>
                        {editable ? (
                          <input className="input" type="number" min={0} value={counts[l.id] ?? ''} placeholder="-"
                            onChange={(e) => setCounts((c) => ({ ...c, [l.id]: e.target.value === '' ? '' : String(Math.max(0, Number(e.target.value))) }))} />
                        ) : (l.counted ?? '-')}
                      </td>
                      <td className="text-right" style={{ color: (l.variance ?? 0) < 0 ? 'var(--danger)' : (l.variance ?? 0) > 0 ? 'var(--success)' : undefined, fontWeight: 600 }}>
                        {l.variance === null ? '' : `${l.variance > 0 ? '+' : ''}${l.variance}`}
                      </td>
                      <td className="text-right">{l.variance ? formatMoney(l.value, currency) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal
        open={newOpen}
        title="Start stock take"
        onClose={() => setNewOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setNewOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !newWh} onClick={createTake}>Start counting</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Warehouse</label>
            <select className="select" value={newWh} onChange={(e) => setNewWh(e.target.value)}>
              {warehouses.filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Scope</label>
            <select className="select" value={newCat} onChange={(e) => setNewCat(e.target.value)}>
              <option value="">Full count (all categories)</option>
              {categories.map((c) => <option key={c.id} value={c.id}>Cycle count: {c.name}</option>)}
            </select>
          </div>
          <div className="form-group full">
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={newZero} onChange={(e) => setNewZero(e.target.checked)} /> Include products with zero expected stock
            </label>
          </div>
          <div className="form-group full">
            <label className="form-label">Notes</label>
            <input className="input" value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder="e.g. Month-end count, aisle A-C" />
          </div>
        </div>
        <p style={{ color: 'var(--text-muted)', marginTop: 10 }}>Expected quantities are frozen when the count starts. Sales during counting are still accounted for when you post.</p>
      </Modal>
    </div>
  )
}
