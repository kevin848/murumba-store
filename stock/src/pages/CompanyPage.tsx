import { useState } from 'react'
import { Edit3, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { apiRequest, formatMoney, statusTone } from '../api'
import { Badge, Modal, PasswordInput } from '../components/UI'
import type { AuditLog, CompanyProfile, Department, Employee, User, UserRole } from '../types'

export function CompanyPage({
  company,
  departments,
  employees,
  users,
  auditLogs,
  currency,
  role,
  onReload,
  defaultSubTab = 'employees',
}: {
  company: CompanyProfile | null
  departments: Department[]
  employees: Employee[]
  users: User[]
  auditLogs: AuditLog[]
  currency: string
  role: UserRole
  onReload: () => Promise<void>
  defaultSubTab?: 'employees' | 'departments' | 'audit' | 'users' | 'profile'
}) {
  const isAdmin = role === 'admin'
  const canManageTeam = role === 'admin' || role === 'manager'
  const [subTab, setSubTab] = useState<'employees' | 'departments' | 'audit' | 'users' | 'profile'>(defaultSubTab)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  // Employee modal
  const [empOpen, setEmpOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null)
  const [empName, setEmpName] = useState('')
  const [empEmail, setEmpEmail] = useState('')
  const [empPhone, setEmpPhone] = useState('')
  const [empTitle, setEmpTitle] = useState('')
  const [empDeptId, setEmpDeptId] = useState(departments[0] ? String(departments[0].id) : '')
  const [empSalary, setEmpSalary] = useState('4500')
  const [empStatus, setEmpStatus] = useState<'active' | 'on_leave' | 'terminated'>('active')

  // Department modal
  const [deptOpen, setDeptOpen] = useState(false)
  const [editingDept, setEditingDept] = useState<Department | null>(null)
  const [deptCode, setDeptCode] = useState('')
  const [deptName, setDeptName] = useState('')
  const [deptDesc, setDeptDesc] = useState('')
  const [deptBudget, setDeptBudget] = useState('25000')

  // User modal (admin only)
  const [userOpen, setUserOpen] = useState(false)
  const [uUsername, setUUsername] = useState('')
  const [uFullName, setUFullName] = useState('')
  const [uEmail, setUEmail] = useState('')
  const [uPassword, setUPassword] = useState('')
  const [uRole, setURole] = useState<UserRole>('staff')
  const [uEmpId, setUEmpId] = useState('')

  // Company profile form
  const [compName, setCompName] = useState(company?.name || '')
  const [compLegal, setCompLegal] = useState(company?.legal_name || '')
  const [compTaxId, setCompTaxId] = useState(company?.tax_id || '')
  const [compEmail, setCompEmail] = useState(company?.email || '')
  const [compPhone, setCompPhone] = useState(company?.phone || '')
  const [compAddress, setCompAddress] = useState(company?.address || '')
  const [compCurrency, setCompCurrency] = useState(company?.currency || 'USD')
  const [compTaxRate, setCompTaxRate] = useState(String(company?.default_tax_rate ?? 8))

  const openCreateEmployee = () => {
    setEditingEmp(null)
    setEmpName('')
    setEmpEmail('')
    setEmpPhone('')
    setEmpTitle('')
    setEmpDeptId(departments[0] ? String(departments[0].id) : '')
    setEmpSalary('4500')
    setEmpStatus('active')
    setError('')
    setEmpOpen(true)
  }

  const openEditEmployee = (e: Employee) => {
    setEditingEmp(e)
    setEmpName(e.full_name)
    setEmpEmail(e.email)
    setEmpPhone(e.phone)
    setEmpTitle(e.job_title)
    setEmpDeptId(e.department_id ? String(e.department_id) : '')
    setEmpSalary(String(e.salary ?? 0))
    setEmpStatus(e.status)
    setError('')
    setEmpOpen(true)
  }

  const handleSaveEmployee = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {
        full_name: empName,
        email: empEmail,
        phone: empPhone,
        job_title: empTitle,
        department_id: empDeptId ? Number(empDeptId) : null,
        salary: Number(empSalary),
        ...(editingEmp ? { status: empStatus } : {}),
      }
      if (editingEmp) {
        await apiRequest(`/api/employees/${editingEmp.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      } else {
        await apiRequest('/api/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }
      setEmpOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save employee')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteEmployee = async (e: Employee) => {
    if (!window.confirm(`Delete employee "${e.full_name}" (${e.employee_code})?`)) return
    setError('')
    try {
      await apiRequest(`/api/employees/${e.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete employee')
    }
  }

  const openCreateDepartment = () => {
    setEditingDept(null)
    setDeptCode('')
    setDeptName('')
    setDeptDesc('')
    setDeptBudget('25000')
    setError('')
    setDeptOpen(true)
  }

  const openEditDepartment = (d: Department) => {
    setEditingDept(d)
    setDeptCode(d.code)
    setDeptName(d.name)
    setDeptDesc(d.description)
    setDeptBudget(String(d.budget))
    setError('')
    setDeptOpen(true)
  }

  const handleSaveDepartment = async () => {
    setSaving(true)
    setError('')
    try {
      if (editingDept) {
        await apiRequest(`/api/departments/${editingDept.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: deptName,
            description: deptDesc,
            budget: Number(deptBudget),
          }),
        })
      } else {
        await apiRequest('/api/departments', {
          method: 'POST',
          body: JSON.stringify({
            code: deptCode,
            name: deptName,
            description: deptDesc,
            budget: Number(deptBudget),
          }),
        })
      }
      setDeptOpen(false)
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save department')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteDepartment = async (d: Department) => {
    if (!window.confirm(`Delete department "${d.name}" (${d.code})?`)) return
    setError('')
    try {
      await apiRequest(`/api/departments/${d.id}`, { method: 'DELETE' })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete department')
    }
  }

  const handleCreateUser = async () => {
    setSaving(true)
    setError('')
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: uUsername,
          full_name: uFullName,
          email: uEmail,
          password: uPassword,
          role: uRole,
          employee_id: uEmpId ? Number(uEmpId) : null,
        }),
      })
      setUserOpen(false)
      setUUsername('')
      setUFullName('')
      setUEmail('')
      setUPassword('')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user account')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleUser = async (u: User) => {
    setError('')
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      })
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user')
    }
  }

  const handleSaveProfile = async () => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await apiRequest('/api/company', {
        method: 'PUT',
        body: JSON.stringify({
          name: compName,
          legal_name: compLegal,
          tax_id: compTaxId,
          email: compEmail,
          phone: compPhone,
          address: compAddress,
          currency: compCurrency,
          fiscal_year_start: company?.fiscal_year_start || 'January',
          default_tax_rate: Number(compTaxRate),
        }),
      })
      setMessage('Company profile saved to PostgreSQL.')
      await onReload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update company profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {error && <div className="alert-error">{error}</div>}
      {message && <div className="alert-info">{message}</div>}

      <div className="toolbar">
        <div className="tabs">
          <button type="button" className={`tab-btn ${subTab === 'employees' ? 'active' : ''}`} onClick={() => setSubTab('employees')}>
            Employees ({employees.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'departments' ? 'active' : ''}`} onClick={() => setSubTab('departments')}>
            Departments ({departments.length})
          </button>
          {canManageTeam && (
            <button type="button" className={`tab-btn ${subTab === 'audit' ? 'active' : ''}`} onClick={() => setSubTab('audit')}>
              Activity Audit Logs
            </button>
          )}
          {isAdmin && (
            <>
              <button type="button" className={`tab-btn ${subTab === 'users' ? 'active' : ''}`} onClick={() => setSubTab('users')}>
                System Users &amp; Roles
              </button>
              <button type="button" className={`tab-btn ${subTab === 'profile' ? 'active' : ''}`} onClick={() => setSubTab('profile')}>
                Company Profile
              </button>
            </>
          )}
        </div>

        <div className="toolbar-left">
          {subTab === 'employees' && canManageTeam && (
            <button type="button" className="btn btn-primary" onClick={openCreateEmployee}>
              <Plus size={15} /> Add Employee
            </button>
          )}
          {subTab === 'departments' && canManageTeam && (
            <button type="button" className="btn btn-primary" onClick={openCreateDepartment}>
              <Plus size={15} /> Add Department
            </button>
          )}
          {subTab === 'users' && isAdmin && (
            <button type="button" className="btn btn-primary" onClick={() => setUserOpen(true)}>
              <Plus size={15} /> Add User Account
            </button>
          )}
        </div>
      </div>

      {subTab === 'employees' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Job Title</th>
                  <th>Department</th>
                  <th>Email &amp; Phone</th>
                  <th>Hire Date</th>
                  {canManageTeam && <th className="text-right">Monthly Salary</th>}
                  <th>Status</th>
                  {canManageTeam && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">{e.employee_code}</td>
                    <td style={{ fontWeight: 600 }}>{e.full_name}</td>
                    <td>{e.job_title}</td>
                    <td>{e.department_name || '—'}</td>
                    <td>
                      <div>{e.email}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.phone}</div>
                    </td>
                    <td>{e.hire_date}</td>
                    {canManageTeam && <td className="text-right">{formatMoney(e.salary, currency)}</td>}
                    <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
                    {canManageTeam && (
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditEmployee(e)} title="Edit employee">
                            <Edit3 size={12} />
                          </button>
                          {isAdmin && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteEmployee(e)} title="Delete employee">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'departments' && (
        <div className="grid-2">
          {departments.map((d) => (
            <div className="card" key={d.id}>
              <div className="card-header">
                <div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 700 }}>{d.code}</div>
                  <h3 className="card-title">{d.name}</h3>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Badge tone="info">{d.employee_count} Staff</Badge>
                  {canManageTeam && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditDepartment(d)} title="Edit department">
                      <Edit3 size={12} />
                    </button>
                  )}
                  {isAdmin && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteDepartment(d)} title="Delete department">
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>{d.description}</p>
              {canManageTeam && (
                <div style={{ fontSize: 13 }}>
                  Allocated Budget: <strong>{formatMoney(d.budget, currency)}</strong>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'audit' && canManageTeam && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>User</th>
                  <th>Role</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="mono">{log.username}</td>
                    <td><Badge tone="neutral">{log.user_role}</Badge></td>
                    <td><Badge tone={statusTone(log.action)}>{log.action}</Badge></td>
                    <td className="mono" style={{ fontSize: 12 }}>{log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}</td>
                    <td>{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'users' && isAdmin && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Full Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Last Login</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{u.username}</td>
                    <td>{u.full_name}</td>
                    <td>{u.email}</td>
                    <td>
                      <Badge tone={u.role === 'admin' ? 'danger' : u.role === 'manager' ? 'info' : 'neutral'}>
                        <ShieldCheck size={11} /> {u.role}
                      </Badge>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}
                    </td>
                    <td><Badge tone={u.is_active ? 'success' : 'danger'}>{u.is_active ? 'Active' : 'Disabled'}</Badge></td>
                    <td className="text-right">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleUser(u)}>
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'profile' && isAdmin && (
        <div className="card" style={{ maxWidth: 760 }}>
          <div className="card-header">
            <h3 className="card-title">Company Information &amp; Billing Defaults</h3>
          </div>
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Display Name</label>
              <input className="input" value={compName} onChange={(e) => setCompName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Registered Legal Name</label>
              <input className="input" value={compLegal} onChange={(e) => setCompLegal(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Tax ID / Registration #</label>
              <input className="input" value={compTaxId} onChange={(e) => setCompTaxId(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Company Email</label>
              <input className="input" value={compEmail} onChange={(e) => setCompEmail(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input className="input" value={compPhone} onChange={(e) => setCompPhone(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Currency</label>
              <select className="select" value={compCurrency} onChange={(e) => setCompCurrency(e.target.value)}>
                <option value="RWF">RWF</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="KES">KES</option>
                <option value="UGX">UGX</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Default Sales Tax (%)</label>
              <input className="input" type="number" step="0.1" value={compTaxRate} onChange={(e) => setCompTaxRate(e.target.value)} />
            </div>
            <div className="form-group full">
              <label className="form-label">Headquarters Address</label>
              <input className="input" value={compAddress} onChange={(e) => setCompAddress(e.target.value)} />
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSaveProfile}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save Company Settings'}
            </button>
          </div>
        </div>
      )}

      {/* Employee Modal */}
      <Modal
        open={empOpen}
        title={editingEmp ? `Edit Employee (${editingEmp.employee_code})` : 'Add Employee'}
        onClose={() => setEmpOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEmpOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !empName || !empEmail || !empTitle} onClick={handleSaveEmployee}>
              Save Employee
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="input" value={empName} onChange={(e) => setEmpName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Work Email</label>
            <input className="input" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Job Title</label>
            <input className="input" value={empTitle} onChange={(e) => setEmpTitle(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Department</label>
            <select className="select" value={empDeptId} onChange={(e) => setEmpDeptId(e.target.value)}>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Phone</label>
            <input className="input" value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Monthly Salary</label>
            <input className="input" type="number" value={empSalary} onChange={(e) => setEmpSalary(e.target.value)} />
          </div>
          {editingEmp && (
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={empStatus} onChange={(e) => setEmpStatus(e.target.value as 'active' | 'on_leave' | 'terminated')}>
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>
          )}
        </div>
      </Modal>

      {/* Department Modal */}
      <Modal
        open={deptOpen}
        title={editingDept ? `Edit Department (${editingDept.code})` : 'Create Department'}
        onClose={() => setDeptOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDeptOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !deptCode || !deptName} onClick={handleSaveDepartment}>
              {editingDept ? 'Save' : 'Create'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Code</label>
            <input className="input" disabled={Boolean(editingDept)} value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="e.g. FLEET" />
          </div>
          <div className="form-group">
            <label className="form-label">Department Name</label>
            <input className="input" value={deptName} onChange={(e) => setDeptName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Annual / Period Budget</label>
            <input className="input" type="number" value={deptBudget} onChange={(e) => setDeptBudget(e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Description</label>
            <input className="input" value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} />
          </div>
        </div>
      </Modal>

      {/* User Account Modal */}
      <Modal
        open={userOpen}
        title="Create System User Account"
        onClose={() => setUserOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setUserOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving || !uUsername || !uPassword} onClick={handleCreateUser}>
              Create User
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Username</label>
            <input className="input" value={uUsername} onChange={(e) => setUUsername(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Role</label>
            <select className="select" value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
              <option value="staff">Staff (Inventory &amp; Orders)</option>
              <option value="manager">Manager (Operations &amp; Reports)</option>
              <option value="admin">Admin (Full System Control)</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="input" value={uFullName} onChange={(e) => setUFullName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input className="input" value={uEmail} onChange={(e) => setUEmail(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Initial Password</label>
            <PasswordInput value={uPassword} onChange={(e) => setUPassword(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Link Employee Record (Optional)</label>
            <select className="select" value={uEmpId} onChange={(e) => setUEmpId(e.target.value)}>
              <option value="">None</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
          </div>
        </div>
      </Modal>
    </div>
  )
}
