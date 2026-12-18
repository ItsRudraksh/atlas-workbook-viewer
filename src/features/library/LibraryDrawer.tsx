import * as React from 'react'
import { toast } from 'sonner'
import {
  Database,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  User,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useFormatters } from '@/hooks/useFormatters'
import { getFeatureFlags } from '@/lib/featureTier'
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
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { EmptyState } from '@/components/ui/EmptyState'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function LibraryDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const workbooks = useAtlasStore((s) => s.workbooks)
  const activeSheetIds = useAtlasStore((s) => s.activeSheetIds)
  const toggleWorkbook = useAtlasStore((s) => s.toggleWorkbook)
  const setActiveSheetIds = useAtlasStore((s) => s.setActiveSheetIds)
  const deleteWorkbook = useAtlasStore((s) => s.deleteWorkbook)
  const refreshWorkbooks = useAtlasStore((s) => s.refreshWorkbooks)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)
  const fmt = useFormatters()

  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null)
  const [refreshing, setRefreshing] = React.useState(false)

  const allSelected = workbooks.length > 0 && activeSheetIds.length === workbooks.length

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await refreshWorkbooks()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to refresh library.')
    } finally {
      setRefreshing(false)
    }
  }

  const handleToggle = async (id: string) => {
    setBusyId(id)
    try {
      await toggleWorkbook(id)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to toggle workbook.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (id: string, name: string) => {
    setBusyId(id)
    try {
      await deleteWorkbook(id)
      setConfirmDeleteId(null)
      toast.success(`Deleted ${name} from shared library.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete workbook.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirmDeleteId(null)
        onOpenChange(next)
      }}
    >
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <div className="flex items-center justify-between gap-2">
            <div>
              <SheetTitle className="text-sm font-semibold">Shared Dataset Library</SheetTitle>
              <SheetDescription className="text-xs">
                Server-side workbooks shared across your team. Toggle active datasets for queries.
              </SheetDescription>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              aria-label="Refresh workbooks"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            </Button>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="p-4">
            {workbooks.length === 0 ? (
              <EmptyState
                icon={<Database className="h-5 w-5" />}
                title="No shared workbooks loaded"
                description={
                  flags.upload
                    ? 'Upload an .xlsx or .csv trade workbook to start analyzing with your team.'
                    : 'No trade workbooks have been uploaded yet. Contact an admin or analyst to upload data.'
                }
              />
            ) : (
              <div className="space-y-2.5">
                {workbooks.map((wb) => {
                  const isBusy = busyId === wb.id
                  const active = wb.active
                  return (
                    <div
                      key={wb.id}
                      className={cn(
                        'rounded-xl border p-3.5 atlas-transition',
                        active
                          ? 'border-brand/45 bg-brand-soft/20'
                          : 'border-border bg-surface opacity-75',
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div className="pt-0.5">
                          <Switch
                            size="sm"
                            checked={active}
                            disabled={isBusy}
                            onCheckedChange={() => void handleToggle(wb.id)}
                            aria-label={`Toggle ${wb.displayName || wb.originalFilename}`}
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-brand-text" />
                            <span className="truncate text-xs font-semibold text-ink">
                              {wb.displayName || wb.originalFilename}
                            </span>
                            <Badge variant="outline" className="text-[10px] tabular-nums">
                              {wb.sheetCount} {wb.sheetCount === 1 ? 'sheet' : 'sheets'}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted tabular-nums">
                            <span>{fmt.formatInt(wb.rowCount)} rows</span>
                            <span>{formatBytes(wb.sizeBytes)}</span>
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3 w-3 shrink-0" />
                              {wb.uploadedByName}
                            </span>
                            <span>{fmt.formatDate(wb.uploadedAt)}</span>
                          </div>

                          {wb.sheets && wb.sheets.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {wb.sheets.map((s) => (
                                <Badge
                                  key={s.name}
                                  variant="secondary"
                                  className="bg-surface-subtle px-1.5 py-0 text-[10px] font-normal text-ink-secondary tabular-nums"
                                >
                                  {s.name} ({fmt.formatInt(s.rowCount)})
                                </Badge>
                              ))}
                            </div>
                          )}

                          {confirmDeleteId === wb.id && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-soft px-2.5 py-2 text-[11px]">
                              <span className="font-medium text-danger">
                                Delete permanently for all team members?
                              </span>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  size="xs"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleDelete(wb.id, wb.displayName || wb.originalFilename)
                                  }
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    'Delete'
                                  )}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>

                        {wb.canDelete && confirmDeleteId !== wb.id && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={isBusy}
                            aria-label={`Delete ${wb.displayName || wb.originalFilename}`}
                            title="Delete shared workbook"
                            onClick={() => setConfirmDeleteId(wb.id)}
                            className="text-ink-muted hover:text-danger"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </ScrollArea>

        <SheetFooter className="border-t border-border bg-muted/30 px-4 py-3">
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={workbooks.length === 0}
              onClick={() =>
                setActiveSheetIds(allSelected ? [] : workbooks.map((wb) => wb.id))
              }
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </Button>
            {flags.upload && (
              <Button variant="default" size="sm" onClick={() => setDrawer('upload')}>
                <Upload className="h-3.5 w-3.5" />
                Upload Workbook
              </Button>
            )}
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
