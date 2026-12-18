import { AlertTriangle, Database, Trash2, Upload } from 'lucide-react'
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
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { EmptyState } from '@/components/ui/EmptyState'

export function LibraryDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const sheets = useAtlasStore((s) => s.sheets)
  const activeSheetIds = useAtlasStore((s) => s.activeSheetIds)
  const toggleSheet = useAtlasStore((s) => s.toggleSheet)
  const setActiveSheetIds = useAtlasStore((s) => s.setActiveSheetIds)
  const removeSheet = useAtlasStore((s) => s.removeSheet)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const fmt = useFormatters()

  const allSelected = sheets.length > 0 && activeSheetIds.length === sheets.length

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="text-sm font-semibold">Dataset Library</SheetTitle>
          <SheetDescription className="text-xs">
            Toggle active workbooks included in queries or remove uploaded sheets.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="p-4">
            {sheets.length === 0 ? (
              <EmptyState
                icon={<Database className="h-5 w-5" />}
                title="No dataset sheets loaded"
                description="Upload an .xlsx or .csv trade workbook to start analyzing."
              />
            ) : (
              <div className="space-y-2.5">
                {sheets.map((sheet) => {
                  const active = activeSheetIds.includes(sheet.id)
                  return (
                    <div
                      key={sheet.id}
                      className={cn(
                        'rounded-xl border p-3 atlas-transition',
                        active
                          ? 'border-brand/45 bg-brand-soft/25'
                          : 'border-border bg-surface opacity-75',
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <Checkbox
                          checked={active}
                          onCheckedChange={() => toggleSheet(sheet.id)}
                          aria-label={`Toggle ${sheet.fileName} ${sheet.sheetName}`}
                          className="mt-0.5"
                        />

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-ink">
                              {sheet.fileName}
                            </span>
                            <Badge
                              variant="secondary"
                              className={
                                sheet.direction === 'EXPORT'
                                  ? 'bg-brand-soft text-brand-text'
                                  : 'bg-success-soft text-success'
                              }
                            >
                              {sheet.direction}
                            </Badge>
                            <Badge variant="outline">Ch. {sheet.chapter}</Badge>
                            <Badge variant="secondary">
                              {sheet.sourceType === 'snapshot' ? 'Snapshot' : 'Uploaded'}
                            </Badge>
                          </div>

                          <div className="text-[11px] text-ink-secondary">
                            Sheet: <span className="font-medium text-ink">{sheet.sheetName}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted tabular-nums">
                            <span>{fmt.formatInt(sheet.rows)} rows</span>
                            {sheet.dateMin && sheet.dateMax && (
                              <span>
                                {fmt.formatDate(sheet.dateMin)} – {fmt.formatDate(sheet.dateMax)}
                              </span>
                            )}
                          </div>

                          {sheet.warnings.length > 0 && (
                            <div className="flex items-center gap-1 text-[11px] text-warning">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>{sheet.warnings.length} ingestion warning(s)</span>
                            </div>
                          )}
                        </div>

                        {sheet.sourceType === 'upload' && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${sheet.fileName}`}
                            title="Delete uploaded sheet"
                            onClick={() => removeSheet(sheet.id)}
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
              disabled={sheets.length === 0}
              onClick={() => setActiveSheetIds(allSelected ? [] : sheets.map((s) => s.id))}
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </Button>
            <Button variant="default" size="sm" onClick={() => setDrawer('upload')}>
              <Upload className="h-3.5 w-3.5" />
              Upload Workbook
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
