import * as React from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { useAtlasStore } from '@/store'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppShell } from '@/app/AppShell'

function ThemeSync() {
  const theme = useAtlasStore((s) => s.theme)

  React.useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: dark)')

    const apply = () => {
      const isDark = theme === 'dark' || (theme === 'system' && mq.matches)
      root.classList.toggle('dark', isDark)
    }

    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])

  return null
}

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <TooltipProvider delay={200}>
        <ThemeSync />
        <AppShell />
      </TooltipProvider>
    </React.StrictMode>,
  )
}
