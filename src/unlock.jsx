import { useState } from 'react'
import { LockKeyhole, ArrowRight, Eye, EyeOff, ShieldCheck, AlertCircle } from 'lucide-react'
import { unlock } from './session'
import './unlock.css'

function BrandPanel() {
  return (
    <div className="art">
      <div className="wordmark">
        <img alt="" src="/static/mark.svg" /> Atlas
      </div>
      <svg
        className="contours"
        viewBox="0 0 400 457"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mount" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#7ebfff" />
            <stop offset="1" stopColor="#3d64ff" />
          </linearGradient>
          <linearGradient id="darkMount" x1=".08" y1="0" x2=".85" y2="1">
            <stop stopColor="#4079ff" />
            <stop offset="1" stopColor="#152999" />
          </linearGradient>
        </defs>
        <g stroke="#718add" opacity=".23" strokeWidth=".85">
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d={'M' + i * 40 + ' 0V457 M0 ' + (i * 40 + 17) + 'H400'} />
          ))}
        </g>
        <circle cx="268" cy="153" r="58" fill="#739cff" opacity=".5" />
        <circle cx="268" cy="153" r="45" fill="#d9eeff" />
        <path d="M0 270 L76 224 L140 260 L236 143 L344 255 L400 202V457H0Z" fill="url(#mount)" />
        <path d="M236 143L219 292L340 310L400 207L400 457H0V320Z" fill="#2658de" />
        <path d="M0 324L123 193L248 312L346 235L400 267V457H0Z" fill="url(#darkMount)" />
        <path d="M0 340L123 193L105 318L0 399Z" fill="#659aff" />
        <path d="M-20 302L87 272L178 345L282 246L409 323V457H-20Z" fill="#1938a3" />
        <path d="M0 354L96 311L145 360L282 246L263 339L403 360V457H0Z" fill="#132d88" />
        <path d="M0 389L139 316L188 350L401 276V457H0Z" fill="#0d1f62" />
        <path
          d="M-4 298L93 243L160 271L248 195L312 225L405 142"
          fill="none"
          stroke="#ecf6ff"
          strokeWidth="1.9"
        />
        {[
          [93, 243],
          [160, 271],
          [248, 195],
          [312, 225],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="4.3" fill="#fff" stroke="#528bff" strokeWidth="1.5" />
        ))}
      </svg>
      <div className="viewer-label">
        <ShieldCheck />
        Private workspace
      </div>
    </div>
  )
}
export function Unlock({ children }) {
  const [open, setOpen] = useState(false),
    [code, set] = useState(''),
    [busy, wait] = useState(''),
    [error, err] = useState(''),
    [visible, reveal] = useState(false)
  async function enter(e) {
    e.preventDefault()
    if (busy) return
    err('')
    wait('Checking code…')
    try {
      await unlock(code, wait)
      set('')
      setOpen(true)
    } catch (e) {
      err(e.message)
      wait('')
    }
  }
  if (open) return children
  return (
    <main className="gate">
      <section className="unlock">
        <BrandPanel />
        <form onSubmit={enter} autoComplete="off">
          <h1>Open shared workbook</h1>
          <p>Enter the access code you received from the person who shared this link.</p>
          <label htmlFor="unlock-code">Access code</label>
          <div className="credential">
            <LockKeyhole />
            <input
              autoComplete="off"
              autoCapitalize="off"
              spellCheck="false"
              id="unlock-code"
              disabled={!!busy}
              placeholder="Paste your code"
              value={code}
              onChange={(e) => {
                set(e.target.value)
                err('')
              }}
              type={visible ? 'text' : 'password'}
            />
            <button
              type="button"
              className="ico"
              onClick={() => reveal(!visible)}
              aria-label={visible ? 'Hide code' : 'Show code'}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {error && (
            <div role="alert" className="gateError">
              <AlertCircle />
              {error}
            </div>
          )}
          <button className="primary enter" type="submit" disabled={!code.trim() || !!busy}>
            {busy || 'Open workbook'}
            {!busy && <ArrowRight />}
          </button>
          <small>Read-only access. This tab locks after 30 minutes of inactivity.</small>
        </form>
      </section>
    </main>
  )
}
