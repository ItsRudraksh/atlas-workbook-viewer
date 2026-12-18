import * as React from 'react'
import { toast } from 'sonner'
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type { IngestSheetPreview } from '@/types/atlas'
import { Drawer } from '@/components/ui/Drawer'
import { Button } from '@/components/ui/Button'
import { Badge, type BadgeVariant } from '@/components/ui/Badge'

const CLASSIFICATION_META: Record<
  IngestSheetPreview['classification'],
  { label: string; variant: BadgeVariant }
> = {
  raw_export: { label: 'Raw Export', variant: 'accent' },
  raw_import: { label: 'Raw Import', variant: 'success' },
  working_summary: { label: 'Working Summary — Auto-Skipped', variant: 'warning' },
  scratchpad: { label: 'Scratchpad — Auto-Skipped', variant: 'outline' },
}

export function UploadDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const previewWorkbook = useAtlasStore((s) => s.previewWorkbook)
  const commitWorkbook = useAtlasStore((s) => s.commitWorkbook)
  const uploadProgress = useAtlasStore((s) => s.uploadProgress)
  const fmt = useFormatters()

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const [file, setFile] = React.useState<File | null>(null)
  const [previews, setPreviews] = React.useState<IngestSheetPreview[]>([])
  const [selectedNames, setSelectedNames] = React.useState<Set<string>>(new Set())
  const [scanning, setScanning] = React.useState(false)
  const [committing, setCommitting] = React.useState(false)
  const [localError, setLocalError] = React.useState<string | null>(null)

  const resetState = () => {
    setFile(null)
    setPreviews([])
    setSelectedNames(new Set())
    setLocalError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleFile = async (incoming: File) => {
    setLocalError(null)
    setFile(incoming)
    setPreviews([])
    setSelectedNames(new Set())
    setScanning(true)

    try {
      const sheets = await previewWorkbook(incoming)
      setPreviews(sheets)
      const initial = new Set<string>()
      for (const s of sheets) {
        if (
          (s.classification === 'raw_export' || s.classification === 'raw_import') &&
          s.recommended &&
          !s.isDuplicate
        ) {
          initial.add(s.sheetName)
        }
      }
      setSelectedNames(initial)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to inspect workbook.')
    } finally {
      setScanning(false)
    }
  }

  const toggleSheetName = (name: string) => {
    setSelectedNames((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const handleCommit = async () => {
    if (!file || selectedNames.size === 0 || committing) return
    setCommitting(true)
    setLocalError(null)
    try {
      const result = await commitWorkbook(file, Array.from(selectedNames))
      toast.success(
        `Imported ${result.addedCount} sheet${result.addedCount === 1 ? '' : 's'} (${fmt.formatInt(result.totalRows)} rows)`,
      )
      resetState()
      onOpenChange(false)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Import failed.')
    } finally {
      setCommitting(false)
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next && !committing) resetState()
        onOpenChange(next)
      }}
      title="Upload Workbook"
      description="Inspect and import .xlsx or .csv trade sheets. Encrypted locally on your device."
      widthClassName="sm:max-w-xl"
      footer={
        file && previews.length > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={resetState} disabled={committing}>
              Choose Another File
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={selectedNames.size === 0 || committing}
              onClick={() => void handleCommit()}
            >
              {committing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Import Selected Sheets ({selectedNames.size})
                </>
              )}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const dropped = e.dataTransfer.files?.[0]
            if (dropped) void handleFile(dropped)
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className={cn(
            'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-8 text-center atlas-transition cursor-pointer',
            dragging
              ? 'border-accent bg-accent-soft/40'
              : 'border-border bg-surface-subtle/40 hover:border-border-strong hover:bg-surface-subtle/70',
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFile(f)
            }}
          />
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-accent">
            <Upload className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-ink">
            {file ? file.name : 'Drop an .xlsx or .csv workbook here'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Click to browse. Working summaries and scratchpad tabs are automatically skipped.
          </p>
        </div>

        {uploadProgress?.active && (
          <div className="space-y-1.5 rounded-lg border border-border bg-surface-subtle/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">{uploadProgress.stage}</span>
              <span className="tabular-nums text-ink-muted">{Math.round(uploadProgress.pct)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-accent atlas-transition"
                style={{ width: `${Math.min(100, Math.max(0, uploadProgress.pct))}%` }}
              />
            </div>
          </div>
        )}

        {scanning && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle/50 px-3 py-3 text-xs text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <span>Classifying workbook sheets in worker...</span>
          </div>
        )}

        {localError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        {previews.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Detected Sheets ({previews.length})
              </h4>
              <span className="text-[11px] text-ink-muted">
                Raw trade sheets pre-selected
              </span>
            </div>

            <div className="space-y-2">
              {previews.map((sheet) => {
                const checked = selectedNames.has(sheet.sheetName)
                const meta = CLASSIFICATION_META[sheet.classification]
                return (
                  <label
                    key={sheet.sheetName}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3 atlas-transition cursor-pointer',
                      checked
                        ? 'border-accent/50 bg-accent-soft/25'
                        : 'border-border bg-surface hover:bg-surface-subtle/40',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSheetName(sheet.sheetName)}
                      className="mt-1 h-4 w-4 rounded border-border accent-accent"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                        <span className="truncate text-xs font-semibold text-ink">
                          {sheet.sheetName}
                        </span>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        {sheet.isDuplicate && <Badge variant="destructive">Duplicate</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted tabular-nums">
                        <span>{fmt.formatInt(sheet.rowCount)} rows</span>
                        <span>{sheet.colCount} cols</span>
                        <span>
                          {sheet.detectedDirection} · Ch. {sheet.detectedChapter}
                        </span>
                      </div>
                      {sheet.reason && (
                        <p className="text-[11px] text-ink-secondary">{sheet.reason}</p>
                      )}
                    </div>
                  </label>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </Drawer>
  )
}
