import * as React from 'react'
import { toast } from 'sonner'
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  Users,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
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
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'

const MAX_UPLOAD_BYTES = 250 * 1024 * 1024 // 250 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function UploadDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const uploadServerWorkbook = useAtlasStore((s) => s.uploadServerWorkbook)
  const uploadProgress = useAtlasStore((s) => s.uploadProgress)
  const fmt = useFormatters()

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const [file, setFile] = React.useState<File | null>(null)
  const [uploading, setUploading] = React.useState(false)
  const [localError, setLocalError] = React.useState<string | null>(null)

  const resetState = () => {
    setFile(null)
    setLocalError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSelectFile = (incoming: File) => {
    setLocalError(null)
    if (incoming.size > MAX_UPLOAD_BYTES) {
      setLocalError(
        `File exceeds the 250 MB upload limit (${formatFileSize(incoming.size)}). Please split or compress the workbook.`,
      )
      setFile(null)
      return
    }
    setFile(incoming)
  }

  const handleUpload = async () => {
    if (!file || uploading) return
    setUploading(true)
    setLocalError(null)
    try {
      const wb = await uploadServerWorkbook(file)
      toast.success(
        `Uploaded ${wb.displayName || wb.originalFilename} (${fmt.formatInt(wb.rowCount)} rows) — shared with all team members.`,
      )
      resetState()
      onOpenChange(false)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Workbook upload failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !uploading) resetState()
        onOpenChange(next)
      }}
    >
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="text-sm font-semibold">Upload Shared Workbook</SheetTitle>
          <SheetDescription className="text-xs">
            Stream .xlsx or .csv trade workbooks up to 250 MB to the Atlas DuckDB server.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-4 p-4">
            {/* Team Sharing Banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-brand/25 bg-brand-soft/30 px-3.5 py-2.5 text-xs text-ink-secondary">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
              <p className="leading-relaxed">
                <span className="font-semibold text-ink">Shared across all team members.</span>{' '}
                Uploaded workbooks are indexed into columnar Parquet on the Atlas VPS and become
                immediately queryable by every authorized Sarv Biolabs user.
              </p>
            </div>

            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault()
                if (!uploading) setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                if (uploading) return
                const dropped = e.dataTransfer.files?.[0]
                if (dropped) handleSelectFile(dropped)
              }}
              onClick={() => {
                if (!uploading) fileInputRef.current?.click()
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                  e.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-8 text-center atlas-transition',
                uploading && 'pointer-events-none opacity-60',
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
                  if (f) handleSelectFile(f)
                }}
              />
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-brand-text">
                <Upload className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-ink">
                {file ? file.name : 'Drop an .xlsx or .csv workbook here'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Click to browse (up to 250 MB). Server automatically classifies raw trade sheets and skips summary tabs.
              </p>
            </div>

            {/* Selected File Preview */}
            {file && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-text">
                    <FileSpreadsheet className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-ink">{file.name}</div>
                    <div className="text-[11px] text-ink-muted tabular-nums">
                      {formatFileSize(file.size)} · Ready to stream to Atlas server
                    </div>
                  </div>
                </div>
                <Badge variant="secondary" className="bg-brand-soft text-[10px] text-brand-text">
                  Shared
                </Badge>
              </div>
            )}

            {/* Live SSE Ingestion Progress */}
            {uploadProgress?.active && (
              <div className="space-y-2 rounded-xl border border-brand/30 bg-surface-subtle/60 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-ink">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-text" />
                    {uploadProgress.stage || 'Ingesting'}
                  </span>
                  <span className="tabular-nums font-semibold text-brand-text">
                    {Math.round(uploadProgress.pct)}%
                  </span>
                </div>
                <Progress value={Math.min(100, Math.max(0, uploadProgress.pct))} />
                {uploadProgress.message && (
                  <p className="text-[11px] text-ink-secondary">{uploadProgress.message}</p>
                )}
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
          </div>
        </ScrollArea>

        <SheetFooter className="border-t border-border bg-muted/30 px-4 py-3">
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={resetState}
              disabled={!file || uploading}
            >
              Clear Selection
            </Button>
            <Button
              variant="default"
              size="sm"
              disabled={!file || uploading}
              onClick={() => void handleUpload()}
              className="gap-1.5"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading &amp; Indexing…
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Upload &amp; Share with Team
                </>
              )}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
