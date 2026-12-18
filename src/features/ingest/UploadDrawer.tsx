import * as React from 'react'
import { toast } from 'sonner'
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type { IngestSheetPreview } from '@/types/atlas'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'

const CLASSIFICATION_META: Record<
  IngestSheetPreview['classification'],
  { label: string; className: string; variant: 'secondary' | 'outline' }
> = {
  raw_export: {
    label: 'Raw Export',
    variant: 'secondary',
    className: 'bg-brand-soft text-brand-text',
  },
  raw_import: {
    label: 'Raw Import',
    variant: 'secondary',
    className: 'bg-success-soft text-success',
  },
  working_summary: {
    label: 'Working Summary — Auto-Skipped',
    variant: 'secondary',
    className: 'bg-warning-soft text-warning',
  },
  scratchpad: {
    label: 'Scratchpad — Auto-Skipped',
    variant: 'outline',
    className: '',
  },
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
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !committing) resetState()
        onOpenChange(next)
      }}
    >
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="text-sm font-semibold">Upload Workbook</SheetTitle>
          <SheetDescription className="text-xs">
            Inspect and import .xlsx or .csv trade sheets. Encrypted locally on your device.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-4 p-4">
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
                'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-8 text-center atlas-transition',
                dragging
                  ? 'border-brand bg-brand-soft/40'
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
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-brand-text">
                <Upload className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">
                {file ? file.name : 'Drop an .xlsx or .csv workbook here'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Click to browse (up to 200 MB). Working summaries and scratchpad tabs are automatically skipped.
              </p>
            </div>

            {uploadProgress?.active && (
              <div className="space-y-2 rounded-lg border border-border bg-surface-subtle/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{uploadProgress.stage}</span>
                  <span className="tabular-nums text-ink-muted">
                    {Math.round(uploadProgress.pct)}%
                  </span>
                </div>
                <Progress value={Math.min(100, Math.max(0, uploadProgress.pct))} />
              </div>
            )}

            {scanning && (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle/50 px-3 py-3 text-xs text-ink-secondary">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-text" />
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
                          'flex cursor-pointer items-start gap-3 rounded-xl border p-3 atlas-transition',
                          checked
                            ? 'border-brand/50 bg-brand-soft/30'
                            : 'border-border bg-surface hover:bg-surface-subtle/40',
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleSheetName(sheet.sheetName)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                            <span className="truncate text-xs font-semibold text-ink">
                              {sheet.sheetName}
                            </span>
                            <Badge variant={meta.variant} className={meta.className}>
                              {meta.label}
                            </Badge>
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
        </ScrollArea>

        {file && previews.length > 0 && (
          <SheetFooter className="border-t border-border bg-muted/30 px-4 py-3">
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={resetState} disabled={committing}>
                Choose Another File
              </Button>
              <Button
                variant="default"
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
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
