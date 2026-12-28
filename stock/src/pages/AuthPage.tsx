import { useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  User,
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

export function AuthPage({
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
  const [setupOpen, setSetupOpen] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get('reset_token') || '')
  const [resetOpen, setResetOpen] = useState(() => Boolean(new URLSearchParams(window.location.search).get('reset_token')))
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoveryMessage, setRecoveryMessage] = useState('')
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [newPassword, setNewPassword] = useState('')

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
  const cardRef = useRef<HTMLDivElement>(null)

  const handleCardTilt = (event: React.MouseEvent<HTMLDivElement>) => {
    const card = cardRef.current
    if (!card || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = card.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width - 0.5
    const py = (event.clientY - rect.top) / rect.height - 0.5
    card.style.setProperty('--rx', `${(-py * 5).toFixed(2)}deg`)
    card.style.setProperty('--ry', `${(px * 7).toFixed(2)}deg`)
    card.style.setProperty('--mx', `${((px + 0.5) * 100).toFixed(1)}%`)
    card.style.setProperty('--my', `${((py + 0.5) * 100).toFixed(1)}%`)
  }

  const resetCardTilt = () => {
    const card = cardRef.current
    if (!card) return
    card.style.setProperty('--rx', '0deg')
    card.style.setProperty('--ry', '0deg')
  }

  const needsSetup = setupStatus?.needs_setup ?? false
  const brandName = setupStatus?.company_name && setupStatus.company_name !== "Murumba's Company Ltd"
    ? setupStatus.company_name
    : "Murumba's Company Ltd"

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
      window.history.replaceState({}, '', window.location.pathname)
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : 'Unable to reset your password')
    } finally {
      setRecoveryBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand-panel" aria-label="Murumba stock management">
        <div className="auth-brand-ambient" aria-hidden="true">
          <span className="auth-orb auth-orb-1" />
          <span className="auth-orb auth-orb-2" />
          <span className="auth-orb auth-orb-3" />
          <span className="auth-grid-overlay" />
        </div>

        <div className="auth-brand auth-anim" style={{ '--anim-delay': '0ms' } as React.CSSProperties}>
          <BrandMark className="brand-mark auth-brand-mark" />
          <div>
            <div className="auth-brand-name">{brandName}</div>
            <div className="auth-brand-caption">Stock operations platform</div>
          </div>
        </div>

        <div className="auth-brand-content">
          <span className="auth-eyebrow auth-anim" style={{ '--anim-delay': '60ms' } as React.CSSProperties}>
            <span className="auth-pulse-dot" /> INVENTORY, UNDER CONTROL
          </span>
          <h1 className="auth-anim" style={{ '--anim-delay': '120ms' } as React.CSSProperties}>
            One clear view of your entire operation.
          </h1>
          <p className="auth-anim" style={{ '--anim-delay': '180ms' } as React.CSSProperties}>
            Manage stock, warehouses, purchasing and sales in one secure workspace built for growing distribution teams.
          </p>

          <div className="auth-feature-list">
            <div className="auth-feature auth-anim" style={{ '--anim-delay': '240ms' } as React.CSSProperties}>
              <span className="auth-feature-icon"><Boxes size={18} /></span>
              <span><strong>Inventory visibility</strong><small>Accurate stock levels and timely reorder alerts</small></span>
            </div>
            <div className="auth-feature auth-anim" style={{ '--anim-delay': '300ms' } as React.CSSProperties}>
              <span className="auth-feature-icon"><Warehouse size={18} /></span>
              <span><strong>Multi-warehouse control</strong><small>Track stock movement across every location</small></span>
            </div>
            <div className="auth-feature auth-anim" style={{ '--anim-delay': '360ms' } as React.CSSProperties}>
              <span className="auth-feature-icon"><ShieldCheck size={18} /></span>
              <span><strong>Secure by design</strong><small>Role-based access and full audit history</small></span>
            </div>
          </div>
        </div>

        <div className="auth-brand-footer auth-anim" style={{ '--anim-delay': '420ms' } as React.CSSProperties}>
          A smarter foundation for wholesale and distribution.
        </div>
      </section>

      <section className="auth-main-panel">
        <div className="auth-main-bg" aria-hidden="true" />
        <div className="auth-main-top auth-anim" style={{ '--anim-delay': '80ms' } as React.CSSProperties}>
          <span>WORKSPACE ACCESS</span>
          <span className="auth-secure-label"><LockKeyhole size={14} /> Secure sign in</span>
        </div>

        <div
          ref={cardRef}
          className="auth-card"
          onMouseMove={handleCardTilt}
          onMouseLeave={resetCardTilt}
        >
          <div className="auth-card-surface">
            <div className="auth-card-glare" aria-hidden="true" />
            <div className="auth-card-heading auth-anim" style={{ '--anim-delay': '120ms' } as React.CSSProperties}>
              <div className="auth-card-icon"><KeyRound size={20} /></div>
              <div className="auth-card-kicker">WELCOME TO {brandName.toUpperCase()}</div>
              <h2>{otpChallenge ? 'Verify it’s you' : 'Sign in to your workspace'}</h2>
              <p>{otpChallenge ? 'Enter the six-digit verification code sent to your email.' : 'Enter your credentials to continue to your operations dashboard.'}</p>
            </div>

            {loginError && (
              <div key={loginError} className="alert-error auth-alert-shake" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{loginError}</span>
              </div>
            )}
            {recoveryMessage && <div className="alert-success auth-anim" role="status">{recoveryMessage}</div>}

            {otpChallenge ? (
              <form
                key="otp-form"
                className="auth-form auth-step-enter"
                onSubmit={(event) => {
                  event.preventDefault()
                  void onSubmitOtp()
                }}
              >
                <div className="alert-info" role="status">A sign-in code was sent to {otpChallenge.destination}.</div>
                <div className="form-group">
                  <label className="form-label" htmlFor="login-otp">Verification code</label>
                  <input
                    id="login-otp"
                    className="input auth-input auth-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otpCode}
                    onChange={(event) => onOtpCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    required
                    autoFocus
                  />
                </div>
                <button type="submit" className="btn btn-primary auth-submit" disabled={loggingIn || otpCode.length !== 6}>
                  <span className="auth-submit-content">
                    {loggingIn ? (
                      <>
                        <Loader2 size={16} className="auth-spinner" aria-hidden="true" />
                        Verifying code...
                      </>
                    ) : (
                      <>
                        Verify and sign in
                        <ArrowRight size={16} className="auth-submit-arrow" aria-hidden="true" />
                      </>
                    )}
                  </span>
                </button>
                <button type="button" className="auth-text-button auth-back-btn" onClick={onCancelOtp}>Back to sign in</button>
              </form>
            ) : (
              <form
                key="login-form"
                className="auth-form auth-step-enter"
                onSubmit={(event) => {
                  event.preventDefault()
                  void onSubmitLogin()
                }}
              >
                <div className="form-group auth-anim" style={{ '--anim-delay': '180ms' } as React.CSSProperties}>
                  <label className="form-label" htmlFor="login-username">Username</label>
                  <div className="auth-input-wrap">
                    <User size={16} className="auth-input-icon" aria-hidden="true" />
                    <input
                      id="login-username"
                      className="input auth-input auth-input-with-icon"
                      autoComplete="username"
                      value={username}
                      onChange={(event) => onUsernameChange(event.target.value)}
                      placeholder="Enter your username"
                      required
                    />
                  </div>
                </div>
                <div className="form-group auth-anim" style={{ '--anim-delay': '240ms' } as React.CSSProperties}>
                  <div className="auth-password-label">
                    <label className="form-label" htmlFor="login-password">Password</label>
                    <button
                      type="button"
                      className="auth-text-button"
                      onClick={() => {
                        setRecoveryMessage('')
                        setRecoveryError('')
                        setForgotOpen(true)
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="auth-input-wrap">
                    <LockKeyhole size={16} className="auth-input-icon" aria-hidden="true" />
                    <input
                      id="login-password"
                      className="input auth-input auth-input-with-icon auth-input-with-toggle"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => onPasswordChange(event.target.value)}
                      onKeyUp={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
                      onKeyDown={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
                      onBlur={() => setCapsLockOn(false)}
                      placeholder="Enter your password"
                      required
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {capsLockOn && (
                    <div className="auth-caps-hint" role="status">Caps Lock is on</div>
                  )}
                </div>
                <button
                  type="submit"
                  className="btn btn-primary auth-submit auth-anim"
                  style={{ '--anim-delay': '300ms' } as React.CSSProperties}
                  disabled={loggingIn}
                >
                  <span className="auth-submit-content">
                    {loggingIn ? (
                      <>
                        <Loader2 size={16} className="auth-spinner" aria-hidden="true" />
                        Signing in...
                      </>
                    ) : (
                      <>
                        Sign in
                        <ArrowRight size={16} className="auth-submit-arrow" aria-hidden="true" />
                      </>
                    )}
                  </span>
                </button>
              </form>
            )}

            {needsSetup && (
              <div className="auth-setup-prompt auth-anim" style={{ '--anim-delay': '340ms' } as React.CSSProperties}>
                <span>Setting up Murumba for the first time?</span>
                <button type="button" className="auth-text-button" onClick={() => setSetupOpen(true)}>
                  Create company workspace
                </button>
              </div>
            )}

            <div className="auth-card-foot auth-anim" style={{ '--anim-delay': '380ms' } as React.CSSProperties}>
              <ShieldCheck size={15} /> Your company data is protected with secure access controls.
            </div>
          </div>
        </div>

        <footer className="auth-main-footer auth-anim" style={{ '--anim-delay': '420ms' } as React.CSSProperties}>
          <span>© 2026 {brandName}</span>
          <span>Stock &amp; Distribution Management</span>
        </footer>
      </section>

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
            <label className="form-label" htmlFor="recovery-email">Account email</label>
            <input
              id="recovery-email"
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
            <label className="form-label" htmlFor="new-password">New password (min 6 characters)</label>
            <input
              id="new-password"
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

      <Modal open={setupOpen} wide title="First-Time Company & Administrator Setup" onClose={() => setSetupOpen(false)}>
        {loginError && <div className="alert-error">{loginError}</div>}
        <form
          onSubmit={(event) => {
            event.preventDefault()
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
          <h4 className="auth-setup-heading">1. Company Details</h4>
          <div className="form-grid auth-setup-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="setup-company-name">Company Display Name *</label>
              <input id="setup-company-name" className="input" required value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="e.g. Murumba Distribution Ltd" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-legal-name">Registered Legal Name</label>
              <input id="setup-legal-name" className="input" value={legalName} onChange={(event) => setLegalName(event.target.value)} placeholder="Optional legal entity name" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-tax-id">Tax ID / TIN</label>
              <input id="setup-tax-id" className="input" value={taxId} onChange={(event) => setTaxId(event.target.value)} placeholder="Tax registration number" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-company-email">Company Email</label>
              <input id="setup-company-email" className="input" type="email" value={companyEmail} onChange={(event) => setCompanyEmail(event.target.value)} placeholder="info@company.com" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-phone">Phone</label>
              <input id="setup-phone" className="input" value={companyPhone} onChange={(event) => setCompanyPhone(event.target.value)} placeholder="+1 555 000 0000" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-currency">Currency &amp; Default Tax (%)</label>
              <div className="auth-currency-fields">
                <select id="setup-currency" className="select" value={currency} onChange={(event) => setCurrency(event.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="KES">KES</option>
                  <option value="UGX">UGX</option>
                  <option value="RWF">RWF</option>
                  <option value="TZS">TZS</option>
                </select>
                <input aria-label="Default tax rate" className="input" type="number" min={0} max={100} step="0.1" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} />
              </div>
            </div>
            <div className="form-group full">
              <label className="form-label" htmlFor="setup-address">Headquarters Address</label>
              <input id="setup-address" className="input" value={companyAddress} onChange={(event) => setCompanyAddress(event.target.value)} placeholder="Street, City, Country" />
            </div>
          </div>

          <h4 className="auth-setup-heading">2. Primary Administrator Account</h4>
          <div className="form-grid auth-setup-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="setup-admin-name">Admin Full Name *</label>
              <input id="setup-admin-name" className="input" required value={adminFullName} onChange={(event) => setAdminFullName(event.target.value)} placeholder="Full name" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-admin-username">Admin Username *</label>
              <input id="setup-admin-username" className="input" required minLength={3} value={adminUsername} onChange={(event) => setAdminUsername(event.target.value)} placeholder="e.g. admin" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-admin-email">Admin Email *</label>
              <input id="setup-admin-email" className="input" type="email" required value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} placeholder="admin@company.com" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="setup-admin-password">Password (min 6 chars) *</label>
              <input id="setup-admin-password" className="input" type="password" required minLength={6} value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} />
            </div>
          </div>

          <div className="auth-setup-actions">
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
