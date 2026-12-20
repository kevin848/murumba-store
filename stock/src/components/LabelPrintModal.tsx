import { useState } from 'react'
import { Printer } from 'lucide-react'
import { formatMoney } from '../api'
import type { Product } from '../types'
import { Barcode } from './Barcode'
import { Modal } from './UI'

type PriceField = 'retail_price' | 'wholesale_price' | 'none'

export function LabelPrintModal({ products, currency, onClose }: {
  products: Product[]
  currency: string
  onClose: () => void
}) {
  const [copies, setCopies] = useState<Record<number, string>>(() =>
    Object.fromEntries(products.map((p) => [p.id, '1'])),
  )
  const [priceField, setPriceField] = useState<PriceField>('retail_price')

  const labels = products.flatMap((p) =>
    Array.from({ length: Math.max(0, Math.min(500, Number(copies[p.id]) || 0)) }, (_, i) => ({ p, key: `${p.id}-${i}` })),
  )

  return (
    <Modal
      open
      wide
      title="Print Barcode Labels"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" disabled={labels.length === 0} onClick={() => window.print()}>
            <Printer size={15} /> Print {labels.length} label{labels.length === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="no-print" style={{ marginBottom: 14 }}>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Price on label</label>
            <select className="select" value={priceField} onChange={(e) => setPriceField(e.target.value as PriceField)}>
              <option value="retail_price">Retail price</option>
              <option value="wholesale_price">Wholesale price</option>
              <option value="none">No price</option>
            </select>
          </div>
        </div>
        <div className="table-wrap" style={{ marginTop: 10, maxHeight: 200, overflowY: 'auto' }}>
          <table className="table">
            <thead><tr><th>SKU</th><th>Product</th><th>Code</th><th style={{ width: 110 }}>Copies</th></tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td>
                  <td>{p.name}</td>
                  <td className="mono">{p.barcode || p.sku}</td>
                  <td>
                    <input className="input" type="number" min={0} max={500} value={copies[p.id] ?? '1'}
                      onChange={(e) => setCopies((c) => ({ ...c, [p.id]: e.target.value }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="label-sheet">
        {labels.map(({ p, key }) => (
          <div className="label-item" key={key}>
            <div className="label-name">{p.name}</div>
            <Barcode value={p.barcode || p.sku} height={40} moduleWidth={1.3} />
            <div className="label-meta">
              <span className="mono">{p.sku}</span>
              {priceField !== 'none' && <strong>{formatMoney(p[priceField], currency)}</strong>}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
