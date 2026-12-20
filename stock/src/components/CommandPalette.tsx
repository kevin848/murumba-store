import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Search } from 'lucide-react'
import { apiRequest } from '../api'
import type { SearchResult } from '../types'

export interface PaletteNavItem {
  id: string
  label: string
}

type Entry = { key: string; title: string; subtitle: string; badge: string; target: string }

const TYPE_LABELS: Record<string, string> = {
  product: 'Product',
  customer: 'Customer',
  supplier: 'Supplier',
  sales_order: 'Sales order',
  purchase_order: 'Purchase order',
  warehouse: 'Warehouse',
}

export function CommandPalette({ navItems, onNavigate, onClose }: {
  navItems: PaletteNavItem[]
  onNavigate: (target: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [remote, setRemote] = useState<{ q: string; items: SearchResult[] }>({ q: '', items: [] })
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return
    const timer = window.setTimeout(() => {
      apiRequest<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`)
        .then((items) => setRemote({ q, items }))
        .catch(() => setRemote({ q, items: [] }))
    }, 180)
    return () => window.clearTimeout(timer)
  }, [query])

  const entries: Entry[] = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pages = navItems
      .filter((n) => !q || n.label.toLowerCase().includes(q))
      .map((n) => ({ key: `nav-${n.id}`, title: n.label, subtitle: 'Go to page', badge: 'Page', target: n.id }))
    const records = q.length >= 2 && remote.q === query.trim()
      ? remote.items.map((r) => ({
          key: `${r.type}-${r.id}`,
          title: r.title,
          subtitle: r.subtitle,
          badge: TYPE_LABELS[r.type] ?? r.type,
          target: r.target,
        }))
      : []
    return [...pages, ...records]
  }, [navItems, query, remote])

  const choose = (entry: Entry | undefined) => {
    if (!entry) return
    onNavigate(entry.target)
    onClose()
  }

  return (
    <div className="modal-backdrop palette-backdrop" onClick={onClose}>
      <div className="palette" role="dialog" aria-label="Search" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Search products, customers, orders, suppliers or pages..."
            onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, entries.length - 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
              else if (e.key === 'Enter') choose(entries[active])
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list">
          {entries.length === 0 && <div className="notif-empty">No matches for "{query}".</div>}
          {entries.map((entry, i) => (
            <button
              type="button"
              key={entry.key}
              className={`palette-item ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(entry)}
            >
              <span className="badge badge-neutral">{entry.badge}</span>
              <span className="palette-text">
                <strong>{entry.title}</strong>
                <small>{entry.subtitle}</small>
              </span>
              {i === active && <CornerDownLeft size={14} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
