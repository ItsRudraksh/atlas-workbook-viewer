import * as React from 'react'
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { BorderBeam } from '@/components/ui/border-beam'

export function LoginGate() {
  const [identifier, setIdentifier] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const identifierRef = React.useRef<HTMLInputElement | null>(null)

  const status = useAtlasStore((s) => s.status)
  const error = useAtlasStore((s) => s.error)
  const login = useAtlasStore((s) => s.login)
  const theme = useAtlasStore((s) => s.theme)
  const setTheme = useAtlasStore((s) => s.setTheme)

  const isChecking = status === 'checking'
  const isSubmitting = status === 'unlocking'

  React.useEffect(() => {
    if (!isChecking) {
      identifierRef.current?.focus()
    }
  }, [isChecking])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!identifier.trim() || !password || isSubmitting) return
    try {
      await login(identifier.trim(), password)
      setPassword('')
    } catch {
      // Error message is captured in store.error
    }
  }

  const cycleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-bg px-4 py-10 text-ink">
      <div className="absolute right-4 top-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={cycleTheme}
          aria-label="Toggle theme"
          title="Toggle light or dark theme"
          className="atlas-press"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <Card className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface py-6 shadow-sm ring-0 sm:py-8">
        <BorderBeam
          size={140}
          duration={8}
          colorFrom="var(--brand)"
          colorTo="var(--status-success)"
          borderWidth={1.5}
        />

        <CardHeader className="px-6 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-subtle">
              <img src="/mark.svg" alt="Atlas" className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold tracking-tight text-ink">
                Atlas Platform
              </CardTitle>
              <CardDescription className="text-xs text-ink-muted">
                Sarv Biolabs · Pharmaceutical Trade Intelligence
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-6 sm:px-8">
          {isChecking ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-brand-text" />
              <p className="text-xs text-ink-muted">Verifying your Atlas session…</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="atlas-login-identifier"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Email or Username
                </label>
                <Input
                  ref={identifierRef}
                  id="atlas-login-identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={isSubmitting}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@sarvbiolabs.com or username"
                  className="h-10 text-sm"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="atlas-login-password"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="atlas-login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-10 pr-10 text-sm"
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="default"
                size="lg"
                disabled={isSubmitting || !identifier.trim() || !password}
                className="w-full atlas-press"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In to Atlas
                  </>
                )}
              </Button>
            </form>
          )}

          <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-border/80 bg-surface-subtle/60 px-3 py-2.5 text-[11px] leading-4 text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
            <p>
              Protected Sarv Biolabs workspace. Role-based access, shared team workbooks, and
              server-side DuckDB analytics secured with HTTP-only sessions.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
