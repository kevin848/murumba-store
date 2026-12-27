const TOKEN_KEY = 'murumba_erp_token'
// Production builds call /api same-origin, which Cloudflare Pages Functions
// proxy to the Render backend (functions/api/[[path]].js). VITE_API_BASE_URL
// is only honored in local dev.
const API_BASE_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/$/, '')
  : ''

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken()
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const data = await res.json()
      if (typeof data?.detail === 'string') {
        message = data.detail
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((d: { msg?: string }) => d.msg || JSON.stringify(d)).join(', ')
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message)
  }

  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}

export function formatMoney(val: string | number | null | undefined, currency = 'USD'): string {
  const num = Number(val ?? 0)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)
}

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  const s = status.toLowerCase()
  if (['active', 'received', 'delivered', 'paid', 'completed', 'approved', 'receive', 'transfer_in', 'in_stock', 'complete', 'return'].includes(s)) {
    return 'success'
  }
  if (['ordered', 'confirmed', 'packed', 'shipped', 'in_transit', 'distributor', 'internal_use'].includes(s)) {
    return 'info'
  }
  if (['partial', 'pending', 'on_leave', 'draft', 'adjustment', 'wholesale', 'low_stock'].includes(s)) {
    return 'warning'
  }
  if (['cancelled', 'rejected', 'inactive', 'terminated', 'overdue', 'unpaid', 'dispatch', 'transfer_out', 'out_of_stock', 'damaged', 'damaged_receipt', 'return_discard'].includes(s)) {
    return 'danger'
  }
  return 'neutral'
}

export function movementLabel(type: string): string {
  const map: Record<string, string> = {
    receive: 'Stock In',
    damaged_receipt: 'Damaged Delivery',
    dispatch: 'Stock Out (Sale)',
    internal_use: 'Internal Use',
    return: 'Return (Resell)',
    return_discard: 'Return (Damaged)',
    transfer_out: 'Transfer Out',
    transfer_in: 'Transfer In',
    adjustment: 'Count Adjustment',
  }
  return map[type] || type.replace(/_/g, ' ')
}

export function reasonLabel(reason: string): string {
  const map: Record<string, string> = {
    counting_error: 'Counting error',
    damaged: 'Damaged',
    expired: 'Expired',
    theft: 'Theft / Missing',
    found_stock: 'Found extra stock',
    spoiled: 'Spoiled',
    other: 'Other',
    internal_use: 'Internal / Office use',
    supplier_delivery: 'Supplier delivery',
    supplier_damage: 'Damaged on arrival',
    customer_return: 'Customer return',
    customer_return_resell: 'Returned (good to resell)',
    customer_return_damaged: 'Returned (damaged / discard)',
    order_cancelled: 'Order cancelled',
  }
  return map[reason] || reason.replace(/_/g, ' ')
}

export function stockStatusLabel(status: string): string {
  if (status === 'out_of_stock') return 'Out of Stock'
  if (status === 'low_stock') return 'Low Stock'
  return 'In Stock'
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (cell: string | number | null | undefined) => {
    const str = String(cell ?? '')
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
