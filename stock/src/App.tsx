import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  RefreshCw,
  ShoppingBag,
  Truck,
  Users,
  Warehouse as WarehouseIcon,
} from 'lucide-react'
import { apiRequest, getToken, setToken } from './api'
import { BrandMark } from './components/BrandMark'
import { Badge } from './components/UI'
import { CompanyPage } from './pages/CompanyPage'
import { DashboardPage } from './pages/DashboardPage'
import { FinancePage } from './pages/FinancePage'
import { InventoryPage } from './pages/InventoryPage'
import { type InitialSetupPayload, LandingPage } from './pages/LandingPage'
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
  StockMovement,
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
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])
  const [loadingData, setLoadingData] = useState(false)
  const [globalError, setGlobalError] = useState('')

  // Login & Setup state
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [otpChallenge, setOtpChallenge] = useState<{ challenge_token: string; destination: string } | null>(null)
  const [otpCode, setOtpCode] = useState('')

  // Domain state
  const [company, setCompany] = useState<CompanyProfile | null>(null)
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [transfers, setTransfers] = useState<WarehouseTransfer[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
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
      const res = await apiRequest<{ challenge_token: string; destination: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: uName, password: pwd }),
      })
      setOtpChallenge(res)
      setOtpCode('')
      setPassword('')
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

  if (!authChecked) {
    return (
      <div className="login-shell">
        <div className="login-card" style={{ textAlign: 'center' }}>
          Connecting to Murumba Wholesale ERP...
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <>
        {loginError && (
          <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 24px', textAlign: 'center', fontSize: 13.5 }}>
            {loginError}
          </div>
        )}
        <LandingPage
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
      </>
    )
  }

  const currency = company?.currency || 'USD'
  const canSeeFinance = user.role === 'admin' || user.role === 'manager'

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; section: string; hidden?: boolean }> = [
    { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard, section: 'Operations' },
    { id: 'inventory', label: 'Stock & Products', icon: Boxes, section: 'Operations' },
    { id: 'warehouses', label: 'Warehouses & Transfers', icon: WarehouseIcon, section: 'Operations' },
    { id: 'procurement', label: 'Suppliers & POs', icon: Truck, section: 'Supply & Sales' },
    { id: 'sales', label: 'Customers & Sales', icon: ShoppingBag, section: 'Supply & Sales' },
    { id: 'finance', label: 'Expenses & P&L', icon: BarChart3, section: 'Company & Finance', hidden: !canSeeFinance },
    { id: 'company', label: user.role === 'admin' ? 'Team, Audit & Settings' : 'Team & Departments', icon: Users, section: 'Company & Finance' },
  ]

  const visibleNav = navItems.filter((n) => !n.hidden)
  const sections = ['Operations', 'Supply & Sales', 'Company & Finance']
  const pageTitle = visibleNav.find((n) => n.id === activeTab)?.label || 'Dashboard'

  return (
    <div className="erp-shell">
      {menuOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside id="erp-navigation" className={`erp-sidebar ${menuOpen ? 'is-open' : ''}`}>
        <div className="sidebar-heading">
        <div className="brand-box">
          <BrandMark className="brand-mark brand-mark-sidebar" />
          <div>
            <div className="brand-title">{company?.name || 'Murumba Company Ltd'}</div>
            <div className="brand-sub">Wholesale &amp; Distribution</div>
          </div>
        </div>
        <button type="button" className="sidebar-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><X size={20} /></button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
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
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    onClick={() => { setActiveTab(item.id); setMenuOpen(false) }}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
          </div>
        ))}
        </nav>

        <div className="sidebar-account">
          <div className="sidebar-account-info">
            <span className="sidebar-avatar" aria-hidden="true">{user.full_name.charAt(0).toUpperCase()}</span>
            <div><strong>{user.full_name}</strong><span>{user.role}</span></div>
          </div>
          <button type="button" className="nav-btn" onClick={handleLogout}>
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div>
            <h2 style={{ fontSize: 17 }}>{pageTitle}</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {company?.name || 'Murumba Company Ltd'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loadingData}
              onClick={() => void loadAll(user)}
            >
              <RefreshCw size={14} /> {loadingData ? 'Syncing...' : 'Refresh'}
            </button>
            <div style={{ textAlign: 'right' }}>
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
              company={company}
              departments={departments}
              employees={employees}
              users={users}
              auditLogs={auditLogs}
              currency={currency}
              role={user.role}
              onReload={() => loadAll(user)}
            />
          )}
        </main>
      </div>
      <nav className="mobile-menu-bar" aria-label="Mobile navigation">
        {([
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'inventory', label: 'Stock', icon: Boxes },
          { id: 'sales', label: 'Sales', icon: ShoppingBag },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={activeTab === id ? 'is-active' : ''} aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => { setActiveTab(id); setMenuOpen(false); window.scrollTo({ top: 0 }) }}>
            <Icon size={21} /><span>{label}</span>
          </button>
        ))}
        <button type="button" className={menuOpen || !['dashboard', 'inventory', 'sales'].includes(activeTab) ? 'is-active' : ''}
          aria-label="More navigation options" aria-expanded={menuOpen} aria-controls="erp-navigation" onClick={() => setMenuOpen(!menuOpen)}>
          <Menu size={21} /><span>More</span>
        </button>
      </nav>
    </div>
  )
}

export default App
