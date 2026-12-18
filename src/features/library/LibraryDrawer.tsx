import { AlertTriangle, Database, Trash2, Upload } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import { Drawer } from '@/components/ui/Drawer'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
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
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="Dataset Library"
      description="Toggle active workbooks included in queries or remove uploaded sheets."
      widthClassName="sm:max-w-xl"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={sheets.length === 0}
            onClick={() =>
              setActiveSheetIds(allSelected ? [] : sheets.map((s) => s.id))
            }
          >
            {allSelected ? 'Deselect All' : 'Select All'}
          </Button>
          <Button variant="primary" size="sm" onClick={() => setDrawer('upload')}>
            <Upload className="h-3.5 w-3.5" />
            Upload Workbook
          </Button>
        </div>
      }
    >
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
                    ? 'border-accent/45 bg-accent-soft/20'
                    : 'border-border bg-surface opacity-75',
                )}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleSheet(sheet.id)}
                    aria-label={`Toggle ${sheet.fileName} ${sheet.sheetName}`}
                    className="mt-1 h-4 w-4 rounded border-border accent-accent cursor-pointer"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-ink">
                        {sheet.fileName}
                      </span>
                      <Badge variant={sheet.direction === 'EXPORT' ? 'accent' : 'success'}>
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
                      size="icon"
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
    </Drawer>
  )
}
