import { useState } from 'react'
import {
  ArrowRight,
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
  otpChallenge: { challenge_token: string; destination: string } | null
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
  const [loginOpen, setLoginOpen] = useState(true)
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

  return (
    <main className="signin-screen">
      <section className="signin-panel" aria-label="Murumba workspace">
        <div className="signin-brand">
          <BrandMark className="brand-mark" />
          <div>
            <strong>{brandName}</strong>
            <span>Stock &amp; Company Management</span>
          </div>
        </div>
        <div className="signin-intro">
          <p className="signin-kicker">WORKSPACE ACCESS</p>
          <h1>{needsSetup ? 'Set up your workspace' : 'Welcome back'}</h1>
          <p>{needsSetup ? 'Create your company workspace to get started.' : 'Sign in to access your company workspace.'}</p>
        </div>
        {needsSetup && (
          <button type="button" className="btn btn-primary signin-action" onClick={() => setSetupOpen(true)}>
            Set Up Company Workspace <ArrowRight size={16} />
          </button>
        )}
        {!needsSetup && !loginOpen && !forgotOpen && !resetOpen && (
          <button type="button" className="btn btn-primary signin-action" onClick={() => setLoginOpen(true)}>
            Sign In <ArrowRight size={16} />
          </button>
        )}
      </section>

      {/* Sign In Modal */}
      <Modal
        open={loginOpen && !needsSetup}
        presentation="page"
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
            <div className="alert-info" role="status">A sign-in code was sent to {otpChallenge.destination}.</div>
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
    </main>
  )
}
