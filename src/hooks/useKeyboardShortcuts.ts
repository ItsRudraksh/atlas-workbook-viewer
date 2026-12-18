import { useEffect } from 'react'
import { useAtlasStore } from '@/store'
import type { AppView } from '@/types/atlas'

const VIEW_BY_DIGIT: Record<string, AppView> = {
  '1': 'directory',
  '2': 'explorer',
  '3': 'overview',
  '4': 'pivot',
  '5': 'quality',
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return false
}

/**
 * Registers global Atlas keyboard shortcuts:
 * - Cmd/Ctrl+K: Toggle Command Palette
 * - /: Focus global search bar
 * - Escape: Close command palette or drawer
 * - 1-5: Switch primary views (directory, explorer, overview, pivot, quality)
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useAtlasStore.getState()
      if (state.status !== 'ready') return

      // Cmd/Ctrl + K (V1+)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (state.featureTier < 1) return
        e.preventDefault()
        state.setCommandPaletteOpen(!state.commandPaletteOpen)
        return
      }

      // Escape closes overlays in priority order
      if (e.key === 'Escape') {
        if (state.commandPaletteOpen) {
          e.preventDefault()
          state.setCommandPaletteOpen(false)
          return
        }
        if (state.drawer !== null) {
          e.preventDefault()
          state.setDrawer(null)
          if (state.selectedRowId !== null) state.setSelectedRowId(null)
          return
        }
      }

      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return
      }

      // "/" focuses search input
      if (e.key === '/') {
        const input =
          document.querySelector<HTMLInputElement>('[data-atlas-search]') ??
          document.getElementById('atlas-search-input')
        if (input instanceof HTMLInputElement) {
          e.preventDefault()
          input.focus()
          input.select()
        }
        return
      }

      // 1-5 view switching
      const nextView = VIEW_BY_DIGIT[e.key]
      if (nextView) {
        e.preventDefault()
        state.setView(nextView)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
