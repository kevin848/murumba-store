import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { apiRequest, downloadCsv } from '../api'
import { Modal } from './UI'

const COLUMNS = [
  'sku', 'name', 'barcode', 'category', 'unit_of_measure', 'units_per_case', 'cost_price',
  'wholesale_price', 'retail_price', 'tax_rate', 'reorder_level', 'reorder_quantity',
  'warehouse_code', 'opening_quantity',
] as const
const NUMERIC = new Set(['units_per_case', 'cost_price', 'wholesale_price', 'retail_price', 'tax_rate', 'reorder_level', 'reorder_quantity', 'opening_quantity'])

type ImportRow = Record<string, string | number | null>
interface ImportResult { created: number; updated: number; skipped: number; errors: Array<{ row: number; sku: string; error: string }> }

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

export function ImportProductsModal({ onClose, onImported }: { onClose: () => void; onImported: () => Promise<void> }) {
  const [rows, setRows] = useState<ImportRow[]>([])
  const [fileName, setFileName] = useState('')
  const [updateExisting, setUpdateExisting] = useState(true)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [saving, setSaving] = useState(false)

  const handleFile = async (file: File) => {
    setError('')
    setResult(null)
    setFileName(file.name)
    const parsed = parseCsv(await file.text())
    if (parsed.length < 2) {
      setRows([])
      setError('The file needs a header row and at least one product row.')
      return
    }
    const headers = parsed[0].map(normalizeHeader)
    if (!headers.includes('name') && !headers.includes('sku')) {
      setRows([])
      setError('The header row must include at least a "sku" or "name" column.')
      return
    }
    setRows(
      parsed.slice(1).map((cells) => {
        const r: ImportRow = {}
        headers.forEach((h, i) => {
          if (!(COLUMNS as readonly string[]).includes(h)) return
          const raw = (cells[i] ?? '').trim()
          r[h] = NUMERIC.has(h) ? (raw === '' ? null : Number(raw)) : raw
        })
        return r
      }),
    )
  }

  const invalidNumbers = rows.some((r) => Object.entries(r).some(([k, v]) => NUMERIC.has(k) && v !== null && Number.isNaN(v)))

  const submit = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await apiRequest<ImportResult>('/api/products/import', {
        method: 'POST',
        body: JSON.stringify({ rows, update_existing: updateExisting }),
      })
      setResult(res)
      await onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      wide
      title="Import Products from CSV"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>{result ? 'Done' : 'Cancel'}</button>
          {!result && (
            <button type="button" className="btn btn-primary" disabled={saving || rows.length === 0 || invalidNumbers} onClick={submit}>
              <Upload size={15} /> {saving ? 'Importing...' : `Import ${rows.length} row${rows.length === 1 ? '' : 's'}`}
            </button>
          )}
        </>
      }
    >
      {error && <div className="alert-error">{error}</div>}
      {invalidNumbers && <div className="alert-error">Some numeric columns contain text. Fix the file and upload it again.</div>}
      {result ? (
        <div>
          <div className="alert-success">
            {result.created} created, {result.updated} updated, {result.skipped} skipped, {result.errors.length} with errors.
          </div>
          {result.errors.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Row</th><th>SKU</th><th>Problem</th></tr></thead>
                <tbody>
                  {result.errors.map((e) => (
                    <tr key={e.row}><td>{e.row}</td><td className="mono">{e.sku || '-'}</td><td>{e.error}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <p style={{ color: 'var(--text-muted)', marginBottom: 12 }}>
            Existing SKUs are updated, new SKUs are created. Unknown categories are created automatically.
            Opening stock needs a valid warehouse code.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => downloadCsv('product-import-template.csv', [...COLUMNS], [
                ['BEV-2001', 'Sparkling Water 12x330ml', '6001234567890', 'Beverages', 'case', 12, 5.5, 8, 11, 18, 40, 120, 'WH-01', 100],
              ])}
            >
              <Download size={15} /> Download template
            </button>
            <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> Choose CSV file
              <input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f) }} />
            </label>
            {fileName && <span className="mono">{fileName}</span>}
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
              Update existing SKUs
            </label>
          </div>
          {rows.length > 0 && (
            <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
              <table className="table">
                <thead><tr><th>#</th><th>SKU</th><th>Name</th><th>Category</th><th className="text-right">Cost</th><th className="text-right">Retail</th><th>Warehouse</th><th className="text-right">Opening qty</th></tr></thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td className="mono">{r.sku || <em>auto</em>}</td>
                      <td>{r.name}</td>
                      <td>{r.category}</td>
                      <td className="text-right">{r.cost_price ?? ''}</td>
                      <td className="text-right">{r.retail_price ?? ''}</td>
                      <td>{r.warehouse_code}</td>
                      <td className="text-right">{r.opening_quantity ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 200 && <div style={{ padding: 8, color: 'var(--text-muted)' }}>Showing first 200 of {rows.length} rows.</div>}
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
