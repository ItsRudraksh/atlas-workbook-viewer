import { useEffect } from 'react'
import { useAtlasStore } from '@/store'

/**
 * Synchronizes session lock state across tabs via BroadcastChannel('atlas-session-v4')
 * and enforces wall-clock idle auto-lock (including on visibilitychange wakeups, F-05).
 */
export function useCrossTabSync(): void {
  const status = useAtlasStore((s) => s.status)
  const idleMinutes = useAtlasStore((s) => s.idleMinutes)
  const lock = useAtlasStore((s) => s.lock)
  const touchActivity = useAtlasStore((s) => s.touchActivity)

  // Cross-tab lock listener
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('atlas-session-v4')

    const onMessage = (ev: MessageEvent<{ type?: string }>) => {
      if (ev.data?.type === 'LOCKED' && useAtlasStore.getState().status === 'ready') {
        void lock('Locked from another tab', false)
      }
    }

    channel.addEventListener('message', onMessage)
    return () => {
      channel.removeEventListener('message', onMessage)
      channel.close()
    }
  }, [lock])

  // Wall-clock idle timeout + throttled activity tracking
  useEffect(() => {
    if (status !== 'ready') return

    const idleMs = Math.max(1, idleMinutes) * 60_000
    let lastTouch = Date.now()

    const checkIdle = () => {
      const state = useAtlasStore.getState()
      if (state.status !== 'ready') return
      if (Date.now() - state.lastActivityAt >= idleMs) {
        void lock('Session locked due to inactivity', true)
      }
    }

    const onActivity = () => {
      const now = Date.now()
      if (now - lastTouch >= 15_000) {
        lastTouch = now
        touchActivity()
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkIdle()
      }
    }

    const timer = window.setInterval(checkIdle, 30_000)
    window.addEventListener('pointerdown', onActivity, { passive: true })
    window.addEventListener('keydown', onActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pointerdown', onActivity)
      window.removeEventListener('keydown', onActivity)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [status, idleMinutes, lock, touchActivity])
}
