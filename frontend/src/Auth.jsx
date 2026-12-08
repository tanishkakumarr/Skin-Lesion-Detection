
import { useState } from 'react'
import {
  Activity,
  LockKeyhole,
  Mail,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  ScanFace,
  Microscope,
  Sparkles
} from 'lucide-react'
import './Auth.css'

const API = 'http://127.0.0.1:8000'

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')

    try {
      const response = await fetch(
        `${API}/api/auth/${mode === 'login' ? 'login' : 'register'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'login'
              ? { email, password }
              : { name, email, password }
          )
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Authentication failed.')
      }

      onLogin(data)
    } catch (err) {
      setError(
        err.message.includes('fetch')
          ? 'Cannot connect to the server. Check that the backend is running.'
          : err.message
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-shell">

        <div className="auth-visual">
          <div className="visual-top">
            <div className="auth-logo">
              <div className="logo-icon">
                <Activity size={25} />
              </div>
              <div>
                <h2>DermaLens</h2>
                <span>AI SKIN RESEARCH PLATFORM</span>
              </div>
            </div>

            <div className="secure-tag">
              <ShieldCheck size={15} />
              Secure workspace
            </div>
          </div>

          <div className="visual-content">
            <div className="visual-eyebrow">
              <Sparkles size={15} />
              INTELLIGENCE MEETS SKIN SCIENCE
            </div>

            <h1>
              See beyond
              <br />
              the <span>surface.</span>
            </h1>

            <p>
              Explore AI-powered skin lesion analysis through
              intelligent image classification and deep learning.
            </p>

            <div className="scan-card">
              <div className="scan-heading">
                <div>
                  <span className="scan-label">DERMALENS AI</span>
                  <h3>Image intelligence</h3>
                </div>
                <ScanFace size={27} />
              </div>

              <div className="scan-visual">
                <div className="scan-ring ring-one"></div>
                <div className="scan-ring ring-two"></div>
                <div className="scan-ring ring-three"></div>
                <div className="scan-center">
                  <Microscope size={43} />
                </div>
                <div className="scan-dot dot-one"></div>
                <div className="scan-dot dot-two"></div>
                <div className="scan-dot dot-three"></div>
              </div>

              <div className="scan-footer">
                <span><span className="status-dot"></span> Research environment</span>
                <span>AI / ML</span>
              </div>
            </div>
          </div>

          <div className="visual-bottom">
            <span>BUILT FOR LEARNING & RESEARCH</span>
            <span>DERMALENS © 2026</span>
          </div>
        </div>

        <div className="auth-form-panel">
          <div className="mobile-brand">
            <div className="logo-icon">
              <Activity size={23} />
            </div>
            <strong>DermaLens</strong>
          </div>

          <div className="form-content">
            <div className="welcome-tag">
              <span></span>
              YOUR RESEARCH WORKSPACE
            </div>

            <h2>
              {mode === 'login' ? 'Welcome back.' : 'Join DermaLens.'}
            </h2>

            <p className="form-subtitle">
              {mode === 'login'
                ? 'Sign in to continue your research journey.'
                : 'Create your account to explore intelligent skin analysis.'}
            </p>

            <form onSubmit={submit}>
              {mode === 'register' && (
                <div className="field-group">
                  <label>Full name</label>
                  <div className="field-input">
                    <User size={18} />
                    <input
                      type="text"
                      placeholder="Enter your full name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      minLength={2}
                      maxLength={100}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="field-group">
                <label>Email address</label>
                <div className="field-input">
                  <Mail size={18} />
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <div className="password-label">
                  <label>Password</label>
                </div>

                <div className="field-input">
                  <LockKeyhole size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter your password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    minLength={mode === 'register' ? 8 : 1}
                    maxLength={128}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button
                className="auth-submit"
                type="submit"
                disabled={busy}
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign in to workspace'
                    : 'Create your account'}
                {!busy && <ArrowRight size={18} />}
              </button>
            </form>

            <div className="auth-switch">
              {mode === 'login'
                ? "New to DermaLens? "
                : 'Already have an account? '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login')
                  setError('')
                }}
              >
                {mode === 'login' ? 'Create account' : 'Sign in'}
              </button>
            </div>

            <div className="form-security">
              <ShieldCheck size={17} />
              <span>Your account is protected by secure authentication.</span>
            </div>
          </div>

          <div className="form-bottom">
            <span>EDUCATIONAL RESEARCH PROTOTYPE</span>
            <span>NOT FOR CLINICAL DIAGNOSIS</span>
          </div>
        </div>
      </section>
    </main>
  )
}
