import * as React from 'react'
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Moon, ShieldCheck, Sun } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { BorderBeam } from '@/components/ui/border-beam'

export function UnlockGate() {
  // F-01: Strictly uncontrolled input ref so the access code is never stored in React state.
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [showCode, setShowCode] = React.useState(false)

  const status = useAtlasStore((s) => s.status)
  const error = useAtlasStore((s) => s.error)
  const unlock = useAtlasStore((s) => s.unlock)
  const theme = useAtlasStore((s) => s.theme)
  const setTheme = useAtlasStore((s) => s.setTheme)

  const isUnlocking = status === 'unlocking'

  React.useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const raw = inputRef.current?.value ?? ''
    if (!raw.trim() || isUnlocking) return
    await unlock(raw)
    if (inputRef.current) {
      inputRef.current.value = ''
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
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <Card className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface py-6 shadow-sm ring-0 sm:py-8">
        <BorderBeam
          size={140}
          duration={8}
          colorFrom="var(--accent-primary)"
          colorTo="var(--status-success)"
          borderWidth={1.5}
        />

        <CardHeader className="px-6 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-subtle">
              <img src="/mark.svg" alt="Atlas" className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold tracking-tight text-ink">
                Atlas Platform
              </CardTitle>
              <CardDescription className="text-xs text-ink-muted">
                Pharmaceutical Trade Intelligence Workbench
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-6 sm:px-8">
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div className="space-y-1.5">
              <label
                htmlFor="atlas-access-code"
                className="block text-xs font-medium text-ink-secondary"
              >
                Workspace Access Code
              </label>
              <div className="relative">
                <Input
                  ref={inputRef}
                  id="atlas-access-code"
                  name="atlas-access-code"
                  type={showCode ? 'text' : 'password'}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={isUnlocking}
                  placeholder="Enter access code to decrypt"
                  className="h-10 pr-10 text-sm"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  tabIndex={-1}
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={showCode ? 'Hide access code' : 'Show access code'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                >
                  {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
              disabled={isUnlocking}
              className="w-full"
            >
              {isUnlocking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Decrypting dataset locally...
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Unlock Workbench
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-border/80 bg-surface-subtle/60 px-3 py-2.5 text-[11px] leading-4 text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <p>
              Zero-knowledge local decryption. Trade snapshots and uploaded workbooks are decrypted
              inside an isolated browser worker and never leave your device.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
