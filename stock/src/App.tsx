import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Boxes,
  Building2,
  LayoutDashboard,
  LogOut,
  KeyRound,
  Menu,
  RefreshCw,
  ShoppingBag,
  Truck,
  UserPlus,
  Users,
  Warehouse as WarehouseIcon,
} from 'lucide-react'
import { apiRequest, getToken, setToken } from './api'
import { BrandMark } from './components/BrandMark'
import { Badge, Modal, PasswordInput } from './components/UI'
import { CompanyPage } from './pages/CompanyPage'
import { DashboardPage } from './pages/DashboardPage'
import { FinancePage } from './pages/FinancePage'
import { InventoryPage } from './pages/InventoryPage'
import { type InitialSetupPayload, AuthPage } from './pages/AuthPage'
import { ProcurementPage } from './pages/ProcurementPage'
import { SalesPage } from './pages/SalesPage'
import { WarehousesPage } from './pages/WarehousesPage'
import type {
  AuditLog,
  Category,
  CompanyProfile,
  Customer,
  DashboardData,
  Department,
  Employee,
  Expense,
  FinancialReport,
  Product,
  PurchaseOrder,
  SalesOrder,
  SetupStatus,
  StockAdjustment,
  StockMovement,
  StockReturn,
  Supplier,
  User,
  Warehouse,
  WarehouseTransfer,
} from './types'

type NavTab =
  | 'dashboard'
  | 'inventory'
  | 'warehouses'
  | 'procurement'
  | 'sales'
  | 'finance'
  | 'company'

export function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authChecked, setAuthChecked] = useState(() => !getToken())
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard')
  const [loadingData, setLoadingData] = useState(false)
  const [globalError, setGlobalError] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Login & Setup state
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [otpChallenge, setOtpChallenge] = useState<{ challenge_token: string; destination: string } | null>(null)
  const [otpCode, setOtpCode] = useState('')

  // Change password & company sub-tab state
  const [pwOpen, setPwOpen] = useState(false)
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')
  const [companySubTab, setCompanySubTab] = useState<'employees' | 'departments' | 'audit' | 'users' | 'profile'>('employees')

  // Domain state
  const [company, setCompany] = useState<CompanyProfile | null>(null)
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [transfers, setTransfers] = useState<WarehouseTransfer[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([])
  const [stockReturns, setStockReturns] = useState<StockReturn[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [financialReport, setFinancialReport] = useState<FinancialReport | null>(null)
  const [departments, setDepartments] = useState<Department[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])

  const loadAll = useCallback(async (currentUser: User) => {
    setLoadingData(true)
    setGlobalError('')
    try {
      const isManagerOrAdmin = currentUser.role === 'admin' || currentUser.role === 'manager'
      const isAdmin = currentUser.role === 'admin'

      const [
        compRes,
        dashRes,
        prodRes,
        catRes,
        whRes,
        trRes,
        movRes,
        adjRes,
        retRes,
        supRes,
        poRes,
        custRes,
        soRes,
        deptRes,
        empRes,
        expRes,
        finRes,
        auditRes,
        usersRes,
      ] = await Promise.all([
        apiRequest<CompanyProfile>('/api/company'),
        apiRequest<DashboardData>('/api/dashboard'),
        apiRequest<Product[]>('/api/products'),
        apiRequest<Category[]>('/api/categories'),
        apiRequest<Warehouse[]>('/api/warehouses'),
        apiRequest<WarehouseTransfer[]>('/api/transfers'),
        apiRequest<StockMovement[]>('/api/stock-movements?limit=120'),
        apiRequest<StockAdjustment[]>('/api/inventory/adjustments'),
        apiRequest<StockReturn[]>('/api/inventory/returns'),
        apiRequest<Supplier[]>('/api/suppliers'),
        apiRequest<PurchaseOrder[]>('/api/purchase-orders'),
        apiRequest<Customer[]>('/api/customers'),
        apiRequest<SalesOrder[]>('/api/sales-orders'),
        apiRequest<Department[]>('/api/departments'),
        apiRequest<Employee[]>('/api/employees'),
        isManagerOrAdmin ? apiRequest<Expense[]>('/api/expenses') : Promise.resolve([]),
        isManagerOrAdmin ? apiRequest<FinancialReport>('/api/reports/financials') : Promise.resolve(null),
        isManagerOrAdmin ? apiRequest<AuditLog[]>('/api/audit-logs?limit=100') : Promise.resolve([]),
        isAdmin ? apiRequest<User[]>('/api/users') : Promise.resolve([]),
      ])

      setCompany(compRes)
      setDashboard(dashRes)
      setProducts(prodRes)
      setCategories(catRes)
      setWarehouses(whRes)
      setTransfers(trRes)
      setMovements(movRes)
      setAdjustments(adjRes)
      setStockReturns(retRes)
      setSuppliers(supRes)
      setPurchaseOrders(poRes)
      setCustomers(custRes)
      setSalesOrders(soRes)
      setDepartments(deptRes)
      setEmployees(empRes)
      setExpenses(expRes)
      setFinancialReport(finRes)
      setAuditLogs(auditRes)
      setUsers(usersRes)
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to load company data')
    } finally {
      setLoadingData(false)
    }
  }, [])

  const fetchSetupStatus = useCallback(async () => {
    try {
      const s = await apiRequest<SetupStatus>('/api/auth/setup-status')
      setSetupStatus(s)
    } catch {
      // ignore if backend not reachable yet
    }
  }, [])

  useEffect(() => {
    void fetchSetupStatus()
    const token = getToken()
    if (!token) {
      return
    }
    apiRequest<User>('/api/auth/me')
      .then((u) => {
        setUser(u)
        return loadAll(u)
      })
      .catch(() => {
        setToken(null)
        setUser(null)
      })
      .finally(() => setAuthChecked(true))
  }, [fetchSetupStatus, loadAll])

  const performLogin = async (uName: string, pwd: string) => {
    setLoggingIn(true)
    setLoginError('')
    try {
      const res = await apiRequest<{ access_token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: uName, password: pwd }),
      })
      setToken(res.access_token)
      setUser(res.user)
      setActiveTab('dashboard')
      await loadAll(res.user)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setLoggingIn(false)
    }
  }

  const performOtpVerification = async () => {
    if (!otpChallenge) return
    setLoggingIn(true)
    setLoginError('')
    try {
      const res = await apiRequest<{ access_token: string; user: User }>('/api/auth/login/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ challenge_token: otpChallenge.challenge_token, code: otpCode }),
      })
      setToken(res.access_token)
      setUser(res.user)
      setOtpChallenge(null)
      setOtpCode('')
      setActiveTab('dashboard')
      await loadAll(res.user)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setLoggingIn(false)
    }
  }

  const performSetup = async (payload: InitialSetupPayload) => {
    setLoggingIn(true)
    setLoginError('')
    try {
      const res = await apiRequest<{ access_token: string; user: User }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      setToken(res.access_token)
      setUser(res.user)
      setActiveTab('dashboard')
      await loadAll(res.user)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Company setup failed')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleLogout = () => {
    setToken(null)
    setUser(null)
    setDashboard(null)
    void fetchSetupStatus()
  }

  const openChangePassword = () => {
    setPwCurrent('')
    setPwNew('')
    setPwConfirm('')
    setPwError('')
    setPwSuccess('')
    setPwOpen(true)
  }

  const handleChangePassword = async () => {
    setPwError('')
    setPwSuccess('')
    if (pwNew.length < 6) {
      setPwError('New password must be at least 6 characters')
      return
    }
    if (pwNew !== pwConfirm) {
      setPwError('New passwords do not match')
      return
    }
    setPwSaving(true)
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: pwCurrent, new_password: pwNew }),
      })
      setPwSuccess(res.message || 'Password updated')
      setPwCurrent('')
      setPwNew('')
      setPwConfirm('')
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to change password')
    } finally {
      setPwSaving(false)
    }
  }

  if (!authChecked) {
    return (
      <div className="login-shell">
        <div className="erp-loading-overlay">
          <div className="erp-loader">
            <div className="erp-loader-ring" />
            <BrandMark className="erp-loader-logo" />
          </div>
          <div className="erp-loader-title">Murumba's Company Ltd</div>
          <div className="erp-loader-sub">
            Connecting to your workspace
            <span className="erp-dots">
              <i /><i /><i />
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <AuthPage
        setupStatus={setupStatus}
        username={username}
        password={password}
        otpChallenge={otpChallenge}
        otpCode={otpCode}
        loginError={loginError}
        loggingIn={loggingIn}
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
        onOtpCodeChange={setOtpCode}
        onSubmitLogin={() => performLogin(username, password)}
        onSubmitOtp={performOtpVerification}
        onCancelOtp={() => {
          setOtpChallenge(null)
          setOtpCode('')
          setLoginError('')
        }}
        onSubmitSetup={performSetup}
      />
    )
  }

  const currency = company?.currency || 'USD'
  const canSeeFinance = user.role === 'admin' || user.role === 'manager'

  const pendingCount = adjustments.filter((a) => a.status === 'pending').length

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; section: string; hidden?: boolean; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'Daily Stock Work' },
    { id: 'inventory', label: 'Catalog & Counts', icon: Boxes, section: 'Daily Stock Work', badge: pendingCount || undefined },
    { id: 'procurement', label: 'Stock In (Suppliers)', icon: Truck, section: 'Daily Stock Work' },
    { id: 'sales', label: 'Stock Out (Sales)', icon: ShoppingBag, section: 'Daily Stock Work' },
    { id: 'warehouses', label: 'Locations & History', icon: WarehouseIcon, section: 'Daily Stock Work' },
    { id: 'finance', label: 'Money & Reports', icon: BarChart3, section: 'Management', hidden: !canSeeFinance },
    { id: 'company', label: user.role === 'admin' ? 'Team & Settings' : 'Team', icon: Users, section: 'Management' },
  ]

  const visibleNav = navItems.filter((n) => !n.hidden)
  const sections = ['Daily Stock Work', 'Management']
  const pageTitle = visibleNav.find((n) => n.id === activeTab)?.label || 'Dashboard'

  return (
    <div className="erp-shell">
      {loadingData && !company && (
        <div className="erp-loading-overlay">
          <div className="erp-loader">
            <div className="erp-loader-ring" />
            <BrandMark className="erp-loader-logo" />
          </div>
          <div className="erp-loader-title">{user?.full_name || "Murumba's Company Ltd"}</div>
          <div className="erp-loader-sub">
            Loading your workspace
            <span className="erp-dots">
              <i /><i /><i />
            </span>
          </div>
        </div>
      )}
      {mobileNavOpen && (
        <button
          type="button"
          className="erp-nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`erp-sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}>
        <div className="brand-box">
          <BrandMark className="brand-mark brand-mark-sidebar" />
          <div>
            <div className="brand-title">{company?.name || "Murumba's Company Ltd"}</div>
            <div className="brand-sub">Wholesale &amp; Distribution</div>
          </div>
        </div>

        {sections.map((section) => (
          <div key={section}>
            <div className="nav-section-label">{section}</div>
            {visibleNav
              .filter((item) => item.section === section)
              .map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-btn ${activeTab === item.id ? 'active' : ''}`}
                    onClick={() => {
                      if (item.id === 'company') setCompanySubTab('employees')
                      setActiveTab(item.id)
                      setMobileNavOpen(false)
                    }}
                  >
                    <Icon size={17} />
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {item.badge ? (
                      <span
                        style={{
                          background: '#f59e0b',
                          color: '#0f172a',
                          fontSize: 11,
                          fontWeight: 700,
                          borderRadius: 999,
                          padding: '1px 7px',
                        }}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                )
              })}
          </div>
        ))}

        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8, paddingInline: 6 }}>
            <Building2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            PostgreSQL + FastAPI
          </div>
          <button
            type="button"
            className="nav-btn"
            onClick={() => {
              setMobileNavOpen(false)
              handleLogout()
            }}
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="erp-main">
        {loadingData && <div className="erp-loading-bar" />}
        <header className="erp-topbar">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open navigation"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="topbar-title">
            <h2 style={{ fontSize: 17 }}>{pageTitle}</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {company?.name || "Murumba's Company Ltd"}
            </div>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              title="Change password"
              onClick={openChangePassword}
            >
              <KeyRound size={14} /> Password
            </button>
            {user.role === 'admin' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                title="Add user account"
                onClick={() => {
                  setCompanySubTab('users')
                  setActiveTab('company')
                  setMobileNavOpen(false)
                }}
              >
                <UserPlus size={14} /> Add User
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loadingData}
              onClick={() => void loadAll(user)}
            >
              <RefreshCw size={14} /> {loadingData ? 'Syncing...' : 'Refresh'}
            </button>
            <div className="topbar-user">
              <div style={{ fontWeight: 600, fontSize: 13 }}>{user.full_name}</div>
              <Badge tone={user.role === 'admin' ? 'danger' : user.role === 'manager' ? 'info' : 'neutral'}>
                {user.role}
              </Badge>
            </div>
          </div>
        </header>

        <main className="erp-content">
          {globalError && <div className="alert-error">{globalError}</div>}

          {activeTab === 'dashboard' && (
            <DashboardPage
              data={dashboard}
              currency={currency}
              role={user.role}
              onNavigate={(tab) => setActiveTab(tab as NavTab)}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPage
              products={products}
              categories={categories}
              warehouses={warehouses}
              adjustments={adjustments}
              stockReturns={stockReturns}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
            />
          )}

          {activeTab === 'warehouses' && (
            <WarehousesPage
              warehouses={warehouses}
              products={products}
              transfers={transfers}
              movements={movements}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
            />
          )}

          {activeTab === 'procurement' && (
            <ProcurementPage
              suppliers={suppliers}
              purchaseOrders={purchaseOrders}
              products={products}
              warehouses={warehouses}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
            />
          )}

          {activeTab === 'sales' && (
            <SalesPage
              customers={customers}
              salesOrders={salesOrders}
              stockReturns={stockReturns}
              products={products}
              warehouses={warehouses}
              company={company}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
            />
          )}

          {activeTab === 'finance' && canSeeFinance && (
            <FinancePage
              expenses={expenses}
              report={financialReport}
              departments={departments}
              warehouses={warehouses}
              currency={currency}
              onReload={() => loadAll(user)}
            />
          )}

          {activeTab === 'company' && (
            <CompanyPage
              key={companySubTab}
              company={company}
              departments={departments}
              employees={employees}
              users={users}
              auditLogs={auditLogs}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
              defaultSubTab={companySubTab}
            />
          )}
        </main>
      </div>

      <Modal
        open={pwOpen}
        title="Change Password"
        onClose={() => setPwOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPwOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pwSaving || !pwCurrent || !pwNew || !pwConfirm}
              onClick={() => void handleChangePassword()}
            >
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Signed in as <strong>{user.username}</strong>. Enter your current password and choose a new one.
          </p>
          {pwError && <div className="alert-error">{pwError}</div>}
          {pwSuccess && <div className="alert-success">{pwSuccess}</div>}
          <div>
            <label className="form-label">Current Password</label>
            <PasswordInput
              autoComplete="current-password"
              value={pwCurrent}
              onChange={(e) => setPwCurrent(e.target.value)}
            />
          </div>
          <div>
            <label className="form-label">New Password</label>
            <PasswordInput
              autoComplete="new-password"
              value={pwNew}
              onChange={(e) => setPwNew(e.target.value)}
            />
          </div>
          <div>
            <label className="form-label">Confirm New Password</label>
            <PasswordInput
              autoComplete="new-password"
              value={pwConfirm}
              onChange={(e) => setPwConfirm(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default App
