import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, Info, OctagonAlert } from 'lucide-react'
import { apiRequest } from '../api'
import type { NotificationFeed } from '../types'

const ICONS = { critical: OctagonAlert, warning: AlertTriangle, info: Info }

export function NotificationBell({ refreshKey, onNavigate }: { refreshKey: number; onNavigate: (target: string) => void }) {
  const [feed, setFeed] = useState<NotificationFeed | null>(null)
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const load = () => {
      apiRequest<NotificationFeed>('/api/notifications').then(setFeed).catch(() => undefined)
    }
    load()
    const timer = window.setInterval(load, 60_000)
    return () => window.clearInterval(timer)
  }, [refreshKey])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  const urgent = (feed?.counts.critical ?? 0) + (feed?.counts.warning ?? 0)

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn btn-secondary btn-sm icon-btn"
        aria-label={`Notifications (${feed?.total ?? 0})`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={16} />
        {urgent > 0 && <span className="notif-count">{urgent > 99 ? '99+' : urgent}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <strong>Alerts</strong>
            <span>{feed?.counts.critical ?? 0} critical · {feed?.counts.warning ?? 0} warnings · {feed?.counts.info ?? 0} info</span>
          </div>
          <div className="notif-list">
            {!feed || feed.items.length === 0 ? (
              <div className="notif-empty">You're all caught up.</div>
            ) : (
              feed.items.map((n) => {
                const Icon = ICONS[n.severity]
                return (
                  <button
                    type="button"
                    key={n.id}
                    className={`notif-item sev-${n.severity}`}
                    onClick={() => { setOpen(false); onNavigate(n.target) }}
                  >
                    <Icon size={16} />
                    <span>
                      <strong>{n.title}</strong>
                      <small>{n.message}</small>
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
