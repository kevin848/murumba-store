import { useState } from 'react'
import { Download, Edit3, Plus, Trash2 } from 'lucide-react'
import { apiRequest, downloadCsv, formatMoney, statusTone } from '../api'
import { Badge, Modal, StatCard } from '../components/UI'
import type { Department, Expense, FinancialReport, Warehouse } from '../types'

export function FinancePage({
  expenses,
  report,
  departments,
  warehouses,
  currency,
  onReload,
}: {
  expenses: Expense[]
  report: FinancialReport | null
  departments: Department[]
  warehouses: Warehouse[]
  currency: string
  onReload: () => Promise<void>
}) {
  const [subTab, setSubTab] = useState<'pnl' | 'expenses'>('pnl')
  const [expOpen, setExpOpen] = useState(false)
  const [editingExp, setEditingExp] = useState<Expense | null>(null)
  const [category, setCategory] = useState('logistics')
  const [vendor, setVendor] = useState('')
  const [amount, setAmount] = useState('')
  const [deptId, setDeptId] = useState('')
  const [whId, setWhId] = useState('')
  const [method, setMethod] = useState('bank_transfer')
  const [expStatus, setExpStatus] = useState<'paid' | 'pending' | 'approved'>('paid')
  const [refNo, setRefNo] = useState('')
  const [desc, setDesc] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const openCreateExpense = () => {
    setEditingExp(null)
    setCategory('logistics')
    setVendor('')
    setAmount('')
    setDeptId('')
    setWhId('')
    setMethod('bank_transfer')
    setExpStatus('paid')
    setRefNo('')
    setDesc('')
    setError('')
    setExpOpen(true)
  }

  const openEditExpense = (e: Expense) => {
    setEditingExp(e)
    setCategory(e.category)
    setVendor(e.vendor_or_payee)
    setAmount(String(e.amount))
    setDeptId(e.department_id ? String(e.department_id) : '')
    setWhId(e.warehouse_id ? String(e.warehouse_id) : '')
    setMethod(e.payment_method)
    setExpStatus(e.status)
    setRefNo(e.reference_no)
    setDesc(e.description)
    setError('')
    setExpOpen(true)
  }

  const handleSaveExpense = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {
        category,
        vendor_or_payee: vendor,
        amount: Number(amount),
        department_id: deptId ? Number(deptId) : null,
        warehouse_id: whId ? Number(whId) : null,
        payment_method: method,
        reference_no: refNo,
        description: desc,
        status: expStatus,
      }
      if (editingExp) {
        await apiRequest(`/api/expenses/${editingExp.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      } else {
        await apiRequest('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }
      setExpOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteExpense = async (e: Expense) => {
    if (!window.confirm(`Delete expense ${e.expense_number} (${e.vendor_or_payee})?`)) return
    setError('')
    try {
      await apiRequest(`/api/expenses/${e.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense')
    }
  }

  const handleMarkPaid = async (id: number) => {
    setError('')
    try {
      await apiRequest(`/api/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paid' }),
      })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update expense')
    }
  }

  const exportExpensesCsv = () => {
    downloadCsv(
      'murumba-expenses.csv',
      ['Expense #', 'Date', 'Category', 'Vendor / Payee', 'Department', 'Warehouse', 'Amount', 'Method', 'Status'],
      expenses.map((e) => [
        e.expense_number,
        e.expense_date,
        e.category,
        e.vendor_or_payee,
        e.department_name || '',
        e.warehouse_name || '',
        e.amount,
        e.payment_method,
        e.status,
      ]),
    )
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'pnl' ? 'active' : ''}`} onClick={() => setSubTab('pnl')}>
            Profit &amp; Loss / Cash Flow
          </button>
          <button type="button" className={`tab-btn ${subTab === 'expenses' ? 'active' : ''}`} onClick={() => setSubTab('expenses')}>
            Expenses Ledger ({expenses.length})
          </button>
        </div>

        <div className="toolbar-left">
          <button type="button" className="btn btn-secondary" onClick={exportExpensesCsv}>
            <Download size={15} /> Export Expenses
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateExpense}>
            <Plus size={15} /> Record Expense
          </button>
        </div>
      </div>

      {subTab === 'pnl' && report && (
        <>
          <div className="grid-kpis">
            <StatCard
              label="Gross Sales Revenue"
              value={formatMoney(report.summary.gross_revenue, currency)}
              sub={`COGS: ${formatMoney(report.summary.cogs, currency)}`}
            />
            <StatCard
              label="Gross Profit"
              value={formatMoney(report.summary.gross_profit, currency)}
              sub={`Gross Margin: ${report.summary.gross_margin_pct}%`}
            />
            <StatCard
              label="Operating Expenses"
              value={formatMoney(report.summary.operating_expenses, currency)}
              sub="Excludes direct inventory purchases"
            />
            <StatCard
              label="Net Profit"
              value={formatMoney(report.summary.net_profit, currency)}
              sub={`Net Margin: ${report.summary.net_margin_pct}%`}
            />
            <StatCard
              label="Cash Collected"
              value={formatMoney(report.summary.cash_collected, currency)}
              sub={`Accounts Receivable: ${formatMoney(report.summary.accounts_receivable, currency)}`}
            />
            <StatCard
              label="Inventory Asset Value"
              value={formatMoney(report.summary.inventory_cost_value, currency)}
              sub={`Wholesale upside: +${formatMoney(report.summary.potential_gross_upside, currency)}`}
            />
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Monthly Revenue vs COGS &amp; Expenses</h3>
              </div>
              {report.monthly_cashflow.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No monthly transactions yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th className="text-right">Revenue</th>
                        <th className="text-right">COGS</th>
                        <th className="text-right">OpEx</th>
                        <th className="text-right">Net Contribution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.monthly_cashflow.map((m) => {
                        const net = m.revenue - m.cogs - m.expenses
                        return (
                          <tr key={m.month}>
                            <td className="mono">{m.month}</td>
                            <td className="text-right">{formatMoney(m.revenue, currency)}</td>
                            <td className="text-right">{formatMoney(m.cogs, currency)}</td>
                            <td className="text-right">{formatMoney(m.expenses, currency)}</td>
                            <td className="text-right" style={{ fontWeight: 700, color: net >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                              {formatMoney(net, currency)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Expenses by Category</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.expenses_by_category.map((row) => {
                  const maxVal = Math.max(...report.expenses_by_category.map((x) => x.amount), 1)
                  const pct = Math.round((row.amount / maxVal) * 100)
                  return (
                    <div key={row.category}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ textTransform: 'capitalize', fontWeight: 500 }}>{row.category}</span>
                        <strong>{formatMoney(row.amount, currency)}</strong>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%`, background: '#2563eb' }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {subTab === 'expenses' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Expense #</th>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Vendor / Payee</th>
                  <th>Dept / Warehouse</th>
                  <th>Method</th>
                  <th className="text-right">Amount</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">{e.expense_number}</td>
                    <td>{e.expense_date}</td>
                    <td><Badge tone="neutral">{e.category}</Badge></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.vendor_or_payee}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.description}</div>
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {e.department_name || 'General'} {e.warehouse_name ? `· ${e.warehouse_name}` : ''}
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{e.payment_method.replace('_', ' ')}</td>
                    <td className="text-right" style={{ fontWeight: 600 }}>{formatMoney(e.amount, currency)}</td>
                    <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {e.status !== 'paid' && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleMarkPaid(e.id)}>
                            Mark Paid
                          </button>
                        )}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditExpense(e)} title="Edit expense">
                          <Edit3 size={12} />
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteExpense(e)} title="Delete expense">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={expOpen}
        title={editingExp ? `Edit Expense ${editingExp.expense_number}` : 'Record Company Expense'}
        onClose={() => setExpOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setExpOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !vendor || !amount} onClick={handleSaveExpense}>Save Expense</button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Category</label>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="rent">Rent &amp; Leases</option>
              <option value="utilities">Utilities</option>
              <option value="payroll">Payroll</option>
              <option value="logistics">Logistics &amp; Freight</option>
              <option value="maintenance">Maintenance</option>
              <option value="marketing">Marketing</option>
              <option value="procurement">Procurement</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Amount</label>
            <input className="input" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Vendor / Payee</label>
            <input className="input" value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Department</label>
            <select className="select" value={deptId} onChange={(e) => setDeptId(e.target.value)}>
              <option value="">Company-wide</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Warehouse (Optional)</label>
            <select className="select" value={whId} onChange={(e) => setWhId(e.target.value)}>
              <option value="">None</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Payment Method</label>
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Corporate Card</option>
              <option value="cash">Cash</option>
              <option value="check">Check</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Reference / Receipt #</label>
            <input className="input" value={refNo} onChange={(e) => setRefNo(e.target.value)} />
          </div>
          {editingExp && (
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={expStatus} onChange={(e) => setExpStatus(e.target.value as 'paid' | 'pending' | 'approved')}>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
              </select>
            </div>
          )}
          <div className="form-group full">
            <label className="form-label">Description</label>
            <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
        </div>
      </Modal>
    </div>
  )
}
