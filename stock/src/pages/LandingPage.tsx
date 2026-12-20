import { useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  Database,
  Lock,
  Menu,
  Rocket,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react'
import { apiRequest } from '../api'
import { BrandMark } from '../components/BrandMark'
import { Modal } from '../components/UI'
import type { SetupStatus } from '../types'

export interface InitialSetupPayload {
  company_name: string
  legal_name: string
  tax_id: string
  company_email: string
  company_phone: string
  company_address: string
  currency: string
  default_tax_rate: number
  admin_full_name: string
  admin_username: string
  admin_email: string
  admin_password: string
}

export function LandingPage({
  setupStatus,
  username,
  password,
  otpChallenge,
  otpCode,
  loginError,
  loggingIn,
  onUsernameChange,
  onPasswordChange,
  onOtpCodeChange,
  onSubmitLogin,
  onSubmitOtp,
  onCancelOtp,
  onSubmitSetup,
}: {
  setupStatus: SetupStatus | null
  username: string
  password: string
  otpChallenge: { challenge_token: string; destination: string; test_code?: string | null } | null
  otpCode: string
  loginError: string
  loggingIn: boolean
  onUsernameChange: (val: string) => void
  onPasswordChange: (val: string) => void
  onOtpCodeChange: (val: string) => void
  onSubmitLogin: () => Promise<void>
  onSubmitOtp: () => Promise<void>
  onCancelOtp: () => void
  onSubmitSetup: (payload: InitialSetupPayload) => Promise<void>
}) {
  const [loginOpen, setLoginOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get('reset_token') || '')
  const [resetOpen, setResetOpen] = useState(() => Boolean(new URLSearchParams(window.location.search).get('reset_token')))
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoveryMessage, setRecoveryMessage] = useState('')
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [newPassword, setNewPassword] = useState('')

  // First-time company setup form
  const [companyName, setCompanyName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [taxId, setTaxId] = useState('')
  const [companyEmail, setCompanyEmail] = useState('')
  const [companyPhone, setCompanyPhone] = useState('')
  const [companyAddress, setCompanyAddress] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [taxRate, setTaxRate] = useState('8')
  const [adminFullName, setAdminFullName] = useState('')
  const [adminUsername, setAdminUsername] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')

  const needsSetup = setupStatus?.needs_setup ?? false
  const brandName = setupStatus?.company_name && setupStatus.company_name !== 'Murumba Company Ltd'
    ? setupStatus.company_name
    : 'Murumba Company Ltd'

  const requestPasswordReset = async () => {
    setRecoveryBusy(true)
    setRecoveryError('')
    setRecoveryMessage('')
    try {
      const result = await apiRequest<{ message: string }>('/api/auth/password/forgot', {
        method: 'POST',
        body: JSON.stringify({ email: recoveryEmail }),
      })
      setRecoveryMessage(result.message)
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : 'Unable to request a password reset')
    } finally {
      setRecoveryBusy(false)
    }
  }

  const submitPasswordReset = async () => {
    setRecoveryBusy(true)
    setRecoveryError('')
    setRecoveryMessage('')
    try {
      const result = await apiRequest<{ message: string }>('/api/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, new_password: newPassword }),
      })
      setRecoveryMessage(result.message)
      setNewPassword('')
      setResetToken('')
      setResetOpen(false)
      setLoginOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : 'Unable to reset your password')
    } finally {
      setRecoveryBusy(false)
    }
  }

  const counts = setupStatus?.counts ?? {
    skus: 0,
    warehouses: 0,
    orders: 0,
    suppliers: 0,
    customers: 0,
  }

  const modules = [
    {
      icon: Boxes,
      title: 'Wholesale Stock & SKU Control',
      desc: 'Store SKUs, barcodes, case packs, cost vs. wholesale/retail pricing, reorder levels, and cycle-count adjustments directly in PostgreSQL.',
      highlights: ['Multi-warehouse balances', 'Low-stock reorder queue', 'Instant CSV exports'],
    },
    {
      icon: Warehouse,
      title: 'Multi-Warehouse & Bin Logistics',
      desc: 'Create your own warehouses and bin locations (zone, aisle, rack, shelf), and record transfers with full movement history.',
      highlights: ['Storage bin mapping', 'Capacity utilization tracking', 'Immutable movement ledger'],
    },
    {
      icon: Truck,
      title: 'Suppliers & Purchase Orders',
      desc: 'Store supplier directories, lead times, payment terms, and multi-line POs. Receiving stock updates inventory balances atomically.',
      highlights: ['Partial & full receiving', 'Auto-updated unit cost', 'Optional procurement expense sync'],
    },
    {
      icon: ShoppingBag,
      title: 'B2B Sales Orders & Invoicing',
      desc: 'Register wholesale customers, reserve stock on order confirmation, deduct on dispatch with COGS snapshots, and print invoices.',
      highlights: ['Automatic stock reservation', 'Payment & A/R tracking', 'Print-ready B2B invoices'],
    },
    {
      icon: BarChart3,
      title: 'Expenses, Cash Flow & P&L',
      desc: 'Log real operating expenses by department or warehouse and monitor live revenue, COGS, net profit margins, and cash flow.',
      highlights: ['Live P&L statement', 'Monthly cash flow table', 'Category expense breakdown'],
    },
    {
      icon: Users,
      title: 'Team, Departments & Audit Trail',
      desc: 'Manage departments, employee records, salaries, and role-based user accounts backed by an immutable PostgreSQL audit log.',
      highlights: ['Salary masking for staff', 'Department budget control', 'Full action traceability'],
    },
  ]

  const workflowSteps = [
    {
      step: '01',
      title: 'Configure Company',
      desc: 'Register your company profile, currency, tax rate, warehouses, and staff accounts in PostgreSQL.',
    },
    {
      step: '02',
      title: 'Stock & Procure',
      desc: 'Add your real SKUs, suppliers, and purchase orders — every receipt updates warehouse balances live.',
    },
    {
      step: '03',
      title: 'Sell & Fulfill',
      desc: 'Create customer sales orders with automatic stock reservation, dispatch tracking, and invoice payments.',
    },
    {
      step: '04',
      title: 'Track P&L & Audit',
      desc: 'Analyze real sales, stock-in/stock-out distributions, operating expenses, and full user audit logs.',
    },
  ]

  return (
    <div className="landing-page">
      {/* Sticky Navigation */}
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <div className="landing-brand">
            <BrandMark className="brand-mark" />
            <div>
              <div className="landing-brand-name">{brandName}</div>
              <div className="landing-brand-tag">Stock &amp; Company Management</div>
            </div>
          </div>

          <nav className="landing-links">
            <a href="#modules">Modules</a>
            <a href="#workflow">Workflow</a>
            <a href="#roles">Roles</a>
            <a href="#architecture">Database</a>
          </nav>

          <details className="landing-mobile-nav">
            <summary aria-label="Page navigation"><Menu size={20} /></summary>
            <nav aria-label="Page sections">
              <a href="#modules" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Modules</a>
              <a href="#workflow" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Workflow</a>
              <a href="#roles" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Roles</a>
              <a href="#architecture" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>Database</a>
            </nav>
          </details>

          <div className="landing-nav-actions">
            {needsSetup ? (
              <button type="button" className="btn btn-primary" onClick={() => setSetupOpen(true)}>
                <Rocket size={15} /> Set Up Company Workspace
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setLoginOpen(true)}>
                <Lock size={14} /> Sign In <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="landing-hero">
        <div className="landing-container landing-hero-grid">
          <div>
            <div className="landing-eyebrow">
              <Sparkles size={14} /> Real-Time PostgreSQL Stock &amp; Company System
            </div>
            <h1 className="landing-h1">
              One command center for your <span>stock, operations, and company finances.</span>
            </h1>
            <p className="landing-lead">
              Every product, warehouse bin, supplier, purchase order, customer invoice, expense,
              and employee record is stored directly in your live PostgreSQL database as you insert it.
            </p>

            <div className="landing-hero-cta">
              {needsSetup ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary landing-cta-lg"
                    onClick={() => setSetupOpen(true)}
                  >
                    Initialize Your Company <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary landing-cta-lg"
                    onClick={() => setLoginOpen(true)}
                  >
                    Sign In (Existing Account)
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary landing-cta-lg"
                  onClick={() => setLoginOpen(true)}
                >
                  Sign In to Workspace <ArrowRight size={16} />
                </button>
              )}
            </div>

            <div className="landing-trust-row">
              <span><CheckCircle2 size={15} /> Supabase PostgreSQL Persistence</span>
              <span><CheckCircle2 size={15} /> Role-Based Access (Admin / Manager / Staff)</span>
              <span><CheckCircle2 size={15} /> Full Audit Logging</span>
            </div>
          </div>

          {/* Live Database Status Card */}
          <div className="landing-preview-shell">
            <div className="landing-preview-bar">
              <div className="landing-dots">
                <span />
                <span />
                <span />
              </div>
              <span className="mono" style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Live PostgreSQL Workspace Status
              </span>
            </div>
            <div className="landing-preview-body">
              <div className="landing-preview-kpis">
                <div className="preview-kpi">
                  <span>Stored SKUs</span>
                  <strong>{counts.skus.toLocaleString()}</strong>
                  <small>Real catalog items</small>
                </div>
                <div className="preview-kpi">
                  <span>Warehouses</span>
                  <strong style={{ color: '#10b981' }}>{counts.warehouses.toLocaleString()}</strong>
                  <small>Active storage hubs</small>
                </div>
                <div className="preview-kpi">
                  <span>Orders Logged</span>
                  <strong>{counts.orders.toLocaleString()}</strong>
                  <small>Purchase &amp; sales orders</small>
                </div>
                <div className="preview-kpi">
                  <span>Partners</span>
                  <strong>{(counts.suppliers + counts.customers).toLocaleString()}</strong>
                  <small>{counts.suppliers} suppliers · {counts.customers} customers</small>
                </div>
              </div>

              <div className="preview-panel">
                <div className="preview-panel-title">
                  <span>Workspace State</span>
                  <span className={`badge ${needsSetup ? 'badge-warning' : 'badge-success'}`}>
                    {needsSetup ? 'Awaiting Company Setup' : 'Active & Persisting'}
                  </span>
                </div>
                <p style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.55 }}>
                  {needsSetup
                    ? 'Your PostgreSQL schema is clean and ready. Click "Initialize Your Company" to register your company profile and primary Administrator account.'
                    : `Connected to ${brandName}. Sign in with your assigned username and password to manage stock, orders, finances, and staff.`}
                </p>
              </div>

              <div className="preview-ledger">
                <div className="preview-ledger-row">
                  <span className="badge badge-success">POSTGRESQL</span>
                  <span className="mono">18 Tables</span>
                  <span>Direct transactional persistence</span>
                </div>
                <div className="preview-ledger-row">
                  <span className="badge badge-info">RBAC</span>
                  <span className="mono">JWT + bcrypt</span>
                  <span>Admin, Manager &amp; Staff roles</span>
                </div>
                <div className="preview-ledger-row">
                  <span className="badge badge-neutral">AUDIT</span>
                  <span className="mono">Immutable Log</span>
                  <span>Every stock &amp; financial action recorded</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Highlights Strip */}
      <section className="landing-strip">
        <div className="landing-container landing-strip-grid">
          <div>
            <strong>Zero Fake Data</strong>
            <span>Clean database that stores only what your team inserts</span>
          </div>
          <div>
            <strong>Atomic Stock</strong>
            <span>Reserved vs. on-hand balances prevent overselling</span>
          </div>
          <div>
            <strong>End-to-End ERP</strong>
            <span>Warehouses, procurement, sales, expenses &amp; HR</span>
          </div>
          <div>
            <strong>Export Ready</strong>
            <span>One-click CSV reports &amp; printable B2B invoices</span>
          </div>
        </div>
      </section>

      {/* Modules Grid */}
      <section id="modules" className="landing-section">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-kicker">COMPLETE COMPANY SUITE</span>
            <h2>Every operational &amp; financial module your company needs</h2>
            <p>
              Manage products, bins, vendors, B2B buyers, expenses, staff, and compliance from one
              cohesive platform backed by PostgreSQL.
            </p>
          </div>

          <div className="landing-modules-grid">
            {modules.map((mod) => {
              const Icon = mod.icon
              return (
                <div className="landing-module-card" key={mod.title}>
                  <div className="landing-module-icon">
                    <Icon size={20} />
                  </div>
                  <h3>{mod.title}</h3>
                  <p>{mod.desc}</p>
                  <ul>
                    {mod.highlights.map((h) => (
                      <li key={h}>
                        <CheckCircle2 size={14} /> {h}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow" className="landing-section landing-section-alt">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-kicker">OPERATIONAL FLOW</span>
            <h2>Built around real wholesale &amp; company workflows</h2>
            <p>
              Every stock receipt, warehouse transfer, and sales shipment writes an auditable
              movement record and updates financial metrics automatically.
            </p>
          </div>

          <div className="landing-workflow-grid">
            {workflowSteps.map((w) => (
              <div className="landing-step-card" key={w.step}>
                <div className="landing-step-num mono">{w.step}</div>
                <h3>{w.title}</h3>
                <p>{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles & Access Control Section */}
      <section id="roles" className="landing-section">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-kicker">SECURITY &amp; GOVERNANCE</span>
            <h2>Role-based access tailored to every team member</h2>
            <p>
              Administrators create accounts in Company Settings and assign each employee the exact
              level of access they need.
            </p>
          </div>

          <div className="grid-3">
            <div className="landing-role-card">
              <div className="landing-role-top">
                <span className="badge badge-danger">Admin</span>
                <ShieldCheck size={18} color="#dc2626" />
              </div>
              <h3>Company Administrator</h3>
              <p>
                Full control over company profile, user accounts, roles, payroll &amp; salaries,
                P&amp;L analytics, warehouses, and immutable audit logs.
              </p>
            </div>

            <div className="landing-role-card">
              <div className="landing-role-top">
                <span className="badge badge-info">Manager</span>
                <Building2 size={18} color="#2563eb" />
              </div>
              <h3>Operations &amp; Supply Manager</h3>
              <p>
                Manage SKUs, suppliers, purchase orders, wholesale customers, sales invoices,
                warehouse transfers, expenses, and financial reports.
              </p>
            </div>

            <div className="landing-role-card">
              <div className="landing-role-top">
                <span className="badge badge-neutral">Staff</span>
                <Boxes size={18} color="#475569" />
              </div>
              <h3>Warehouse &amp; Fulfillment Staff</h3>
              <p>
                Focused workspace for stock counts, receiving POs, packing/shipping sales orders,
                and warehouse transfers — with salaries and P&amp;L restricted.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture / Bottom CTA */}
      <section id="architecture" className="landing-bottom-cta">
        <div className="landing-container landing-bottom-cta-inner">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, color: '#34d399', fontSize: 13, fontWeight: 600 }}>
              <Database size={16} /> Python FastAPI + PostgreSQL + React TypeScript
            </div>
            <h2>{needsSetup ? 'Initialize your company database now' : 'Sign in to manage your operations'}</h2>
            <p>
              All records you enter are immediately saved and queried from your live PostgreSQL database.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {needsSetup ? (
              <button type="button" className="btn btn-primary landing-cta-lg" onClick={() => setSetupOpen(true)}>
                <Rocket size={16} /> Set Up Company Workspace
              </button>
            ) : (
              <button type="button" className="btn btn-primary landing-cta-lg" onClick={() => setLoginOpen(true)}>
                Sign In Now <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <span>© 2026 {brandName}. All rights reserved.</span>
          <span className="mono" style={{ fontSize: 12 }}>Powered by Python · PostgreSQL · React</span>
        </div>
      </footer>

      {/* Sign In Modal */}
      <Modal
        open={loginOpen}
        title="Sign In to Your Workspace"
        onClose={() => {
          setLoginOpen(false)
          setRecoveryMessage('')
          setRecoveryError('')
        }}
      >
        {loginError && <div className="alert-error">{loginError}</div>}
        {recoveryMessage && <div className="alert-success">{recoveryMessage}</div>}
        {otpChallenge ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void onSubmitOtp()
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {otpChallenge.test_code ? (
              <div className="alert-info" role="status">
                Test mode: email could not be delivered. Your sign-in code is <strong className="mono">{otpChallenge.test_code}</strong>
              </div>
            ) : (
              <div className="alert-info" role="status">A sign-in code was sent to {otpChallenge.destination}.</div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="login-otp">Six-digit code</label>
              <input
                id="login-otp"
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={otpCode}
                onChange={(event) => onOtpCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loggingIn || otpCode.length !== 6}>
              {loggingIn ? 'Verifying...' : 'Verify and sign in'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancelOtp}>
              Back to password
            </button>
          </form>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void onSubmitLogin()
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div className="form-group">
              <label className="form-label">Username</label>
              <input
                className="input"
                value={username}
                onChange={(event) => onUsernameChange(event.target.value)}
                placeholder="Enter your username"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input
                className="input"
                type="password"
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
                placeholder="Enter your password"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loggingIn}>
              {loggingIn ? 'Signing in...' : 'Continue'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setLoginOpen(false)
                setRecoveryMessage('')
                setRecoveryError('')
                setForgotOpen(true)
              }}
            >
              Forgot password?
            </button>
          </form>
        )}
      </Modal>

      <Modal open={forgotOpen} title="Reset Your Password" onClose={() => setForgotOpen(false)}>
        {recoveryMessage && <div className="alert-success">{recoveryMessage}</div>}
        {recoveryError && <div className="alert-error">{recoveryError}</div>}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void requestPasswordReset()
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="form-group">
            <label className="form-label">Account email</label>
            <input
              className="input"
              type="email"
              autoComplete="email"
              value={recoveryEmail}
              onChange={(event) => setRecoveryEmail(event.target.value)}
              placeholder="you@company.com"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={recoveryBusy}>
            {recoveryBusy ? 'Sending...' : 'Send reset link'}
          </button>
        </form>
      </Modal>

      <Modal
        open={resetOpen}
        title="Choose a New Password"
        onClose={() => {
          setResetOpen(false)
          setResetToken('')
          window.history.replaceState({}, '', window.location.pathname)
        }}
      >
        {recoveryError && <div className="alert-error">{recoveryError}</div>}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void submitPasswordReset()
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="form-group">
            <label className="form-label">New password (min 6 characters)</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={6}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={recoveryBusy}>
            {recoveryBusy ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </Modal>

      {/* Initial Company & Admin Setup Modal */}
      <Modal
        open={setupOpen}
        wide
        title="First-Time Company & Administrator Setup"
        onClose={() => setSetupOpen(false)}
      >
        {loginError && <div className="alert-error">{loginError}</div>}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void onSubmitSetup({
              company_name: companyName,
              legal_name: legalName || companyName,
              tax_id: taxId,
              company_email: companyEmail || adminEmail,
              company_phone: companyPhone,
              company_address: companyAddress,
              currency,
              default_tax_rate: Number(taxRate) || 0,
              admin_full_name: adminFullName,
              admin_username: adminUsername,
              admin_email: adminEmail,
              admin_password: adminPassword,
            })
          }}
        >
          <h4 style={{ marginBottom: 10, fontSize: 13.5, color: 'var(--primary)' }}>1. Company Details</h4>
          <div className="form-grid" style={{ marginBottom: 18 }}>
            <div className="form-group">
              <label className="form-label">Company Display Name *</label>
              <input className="input" required value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Murumba Distribution Ltd" />
            </div>
            <div className="form-group">
              <label className="form-label">Registered Legal Name</label>
              <input className="input" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Optional legal entity name" />
            </div>
            <div className="form-group">
              <label className="form-label">Tax ID / TIN</label>
              <input className="input" value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="Tax registration number" />
            </div>
            <div className="form-group">
              <label className="form-label">Company Email</label>
              <input className="input" type="email" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} placeholder="info@company.com" />
            </div>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input className="input" value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} placeholder="+1 555 000 0000" />
            </div>
            <div className="form-group">
              <label className="form-label">Currency &amp; Default Tax (%)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="KES">KES</option>
                  <option value="UGX">UGX</option>
                  <option value="RWF">RWF</option>
                  <option value="TZS">TZS</option>
                </select>
                <input className="input" type="number" min={0} max={100} step="0.1" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
              </div>
            </div>
            <div className="form-group full">
              <label className="form-label">Headquarters Address</label>
              <input className="input" value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} placeholder="Street, City, Country" />
            </div>
          </div>

          <h4 style={{ marginBottom: 10, fontSize: 13.5, color: 'var(--primary)' }}>2. Primary Administrator Account</h4>
          <div className="form-grid" style={{ marginBottom: 18 }}>
            <div className="form-group">
              <label className="form-label">Admin Full Name *</label>
              <input className="input" required value={adminFullName} onChange={(e) => setAdminFullName(e.target.value)} placeholder="Full name" />
            </div>
            <div className="form-group">
              <label className="form-label">Admin Username *</label>
              <input className="input" required minLength={3} value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="e.g. admin" />
            </div>
            <div className="form-group">
              <label className="form-label">Admin Email *</label>
              <input className="input" type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@company.com" />
            </div>
            <div className="form-group">
              <label className="form-label">Password (min 6 chars) *</label>
              <input className="input" type="password" required minLength={6} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setSetupOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loggingIn}>
              {loggingIn ? 'Creating Workspace...' : 'Create Company & Sign In'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
