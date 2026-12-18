import * as React from 'react'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  Bookmark,
  Download,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  History,
  Keyboard,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useRowDetail } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import { getFeatureFlags, isAdminRole, isSuperAdmin } from '@/lib/featureTier'
import type {
  AuditTrailEntry,
  CanonicalTradeRow,
  ExecutiveReportFormat,
  FilterCondition,
} from '@/types/atlas'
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
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { UploadDrawer } from '@/features/ingest/UploadDrawer'
import { LibraryDrawer } from '@/features/library/LibraryDrawer'
import { AccessControlDrawer } from '@/components/admin/AccessControlDrawer'
import { FeatureGatesDrawer } from '@/components/admin/FeatureGatesDrawer'

const FILTER_FIELDS: { value: keyof CanonicalTradeRow; label: string }[] = [
  { value: 'productDesc', label: 'Product Description' },
  { value: 'indianParty', label: 'Indian Party' },
  { value: 'foreignParty', label: 'Foreign Party' },
  { value: 'partnerCountry', label: 'Partner Country' },
  { value: 'hsCode', label: 'HS Code' },
  { value: 'billNo', label: 'Bill No.' },
  { value: 'indianState', label: 'Indian State' },
  { value: 'indianPort', label: 'Indian Port' },
  { value: 'foreignPort', label: 'Foreign Port' },
  { value: 'mode', label: 'Mode' },
  { value: 'unit', label: 'Unit' },
  { value: 'invoiceCurrency', label: 'Invoice Currency' },
  { value: 'qtyKg', label: 'Qty (kg)' },
  { value: 'totalValueInr', label: 'Total Value (INR)' },
  { value: 'totalValueUsd', label: 'Total Value (USD)' },
  { value: 'unitRateInr', label: 'Unit Rate (INR)' },
  { value: 'unitRateUsd', label: 'Unit Rate (USD)' },
]

const FILTER_OPS: { value: FilterCondition['op']; label: string }[] = [
  { value: 'contains', label: 'Contains' },
  { value: 'equals', label: 'Equals' },
  { value: 'not_equals', label: 'Not equals' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
  { value: 'is_blank', label: 'Is blank' },
  { value: 'not_blank', label: 'Not blank' },
]

const ALL_COLUMNS: { key: keyof CanonicalTradeRow; label: string }[] = [
  { key: 'productDesc', label: 'Product Description' },
  { key: 'direction', label: 'Direction' },
  { key: 'materialClass', label: 'Material Class' },
  { key: 'date', label: 'Date' },
  { key: 'indianParty', label: 'Indian Party' },
  { key: 'foreignParty', label: 'Foreign Party' },
  { key: 'partnerCountry', label: 'Partner Country' },
  { key: 'qtyKg', label: 'Qty (kg)' },
  { key: 'quantity', label: 'Raw Qty & Unit' },
  { key: 'unitRateInr', label: 'Rate (INR)' },
  { key: 'unitRateUsd', label: 'Rate (USD)' },
  { key: 'totalValueInr', label: 'Total INR' },
  { key: 'totalValueUsd', label: 'Total USD' },
  { key: 'hsCode', label: 'HS Code' },
  { key: 'billNo', label: 'Bill No.' },
  { key: 'indianState', label: 'Indian State' },
  { key: 'indianPort', label: 'Indian Port' },
  { key: 'mode', label: 'Mode' },
  { key: 'chapter', label: 'Chapter' },
  { key: 'invoiceCurrency', label: 'Invoice Currency' },
]

export function DrawerHost() {
  const drawer = useAtlasStore((s) => s.drawer)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)
  const canManageUsers = isAdminRole(user)
  const canManageFeatures = isSuperAdmin(user)
  const setDrawer = useAtlasStore((s) => s.setDrawer)

  const close = (open: boolean) => {
    if (!open) setDrawer(null)
  }

  return (
    <>
      <FiltersDrawer open={drawer === 'filters'} onOpenChange={close} />
      <ColumnsDrawer open={drawer === 'columns'} onOpenChange={close} />
      <RowDetailDrawer open={drawer === 'row'} onOpenChange={close} />
      {flags.library && <LibraryDrawer open={drawer === 'library'} onOpenChange={close} />}
      {flags.upload && <UploadDrawer open={drawer === 'upload'} onOpenChange={close} />}
      {flags.exports && <ExportDrawer open={drawer === 'export'} onOpenChange={close} />}
      {flags.auditTrail && <AuditTrailDrawer open={drawer === 'audit'} onOpenChange={close} />}
      {flags.savedViews && <ViewsDrawer open={drawer === 'views'} onOpenChange={close} />}
      {canManageUsers && <AccessControlDrawer open={drawer === 'access'} onOpenChange={close} />}
      {canManageFeatures && <FeatureGatesDrawer open={drawer === 'features'} onOpenChange={close} />}
      <HelpDrawer open={drawer === 'help'} onOpenChange={close} />
    </>
  )
}

function SheetShell({
  open,
  onOpenChange,
  title,
  description,
  widthClassName,
  footer,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  widthClassName?: string
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          'flex w-full flex-col gap-0 p-0 sm:max-w-lg',
          widthClassName,
        )}
      >
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-12">
          <SheetTitle className="text-sm font-semibold">{title}</SheetTitle>
          {description && (
            <SheetDescription className="text-xs">{description}</SheetDescription>
          )}
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="p-4">{children}</div>
        </ScrollArea>
        {footer && (
          <SheetFooter className="border-t border-border bg-muted/30 px-4 py-3">
            {footer}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

function FiltersDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const query = useAtlasStore((s) => s.query)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const addFilter = useAtlasStore((s) => s.addFilter)
  const updateFilter = useAtlasStore((s) => s.updateFilter)
  const removeFilter = useAtlasStore((s) => s.removeFilter)
  const clearFilters = useAtlasStore((s) => s.clearFilters)

  const handleAdd = () => {
    addFilter({
      id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      field: 'productDesc',
      op: 'contains',
      value: '',
    })
  }

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Advanced Filters"
      description="Filter by date range, deduplication, and multi-condition rules."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear Conditions
          </Button>
          <Button variant="default" size="sm" onClick={() => onOpenChange(false)}>
            Apply
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Date Range */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Date Range
          </h4>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-ink-muted">From</label>
              <Input
                type="date"
                value={query.dateStart}
                onChange={(e) => setQuery({ dateStart: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-ink-muted">To</label>
              <Input
                type="date"
                value={query.dateEnd}
                onChange={(e) => setQuery({ dateEnd: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>

        <Separator />

        {/* Deduplication toggle */}
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-surface-subtle/50 px-3 py-2.5">
          <div>
            <div className="text-xs font-medium text-ink">Exclude Duplicate Shipments</div>
            <div className="text-[11px] text-ink-muted">
              Removes duplicate bill/item entries from totals and grids
            </div>
          </div>
          <Checkbox
            checked={query.excludeDuplicates}
            onCheckedChange={(checked) => setQuery({ excludeDuplicates: Boolean(checked) })}
          />
        </label>

        <Separator />

        {/* Condition Builder */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Custom Conditions
            </h4>
            <div className="flex items-center gap-1.5">
              <Select
                value={query.filterLogic}
                onValueChange={(val) => {
                  if (val) setQuery({ filterLogic: val as 'AND' | 'OR' })
                }}
              >
                <SelectTrigger size="sm" className="w-36 text-xs" aria-label="Filter logic">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AND">Match ALL (AND)</SelectItem>
                  <SelectItem value="OR">Match ANY (OR)</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="xs" onClick={handleAdd}>
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </div>

          {query.filters.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-ink-muted">
              No custom conditions added yet. Click &ldquo;Add&rdquo; to filter by any field.
            </div>
          ) : (
            <div className="space-y-2">
              {query.filters.map((flt) => {
                const needsValue = flt.op !== 'is_blank' && flt.op !== 'not_blank'
                const fieldLabel =
                  FILTER_FIELDS.find((f) => f.value === flt.field)?.label ?? flt.field
                const opLabel = FILTER_OPS.find((o) => o.value === flt.op)?.label ?? flt.op
                return (
                  <div
                    key={flt.id}
                    className="space-y-2 rounded-lg border border-border bg-surface-subtle/35 p-2.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={flt.field}
                        onValueChange={(val) => {
                          if (val) {
                            updateFilter(flt.id, {
                              field: val as keyof CanonicalTradeRow,
                            })
                          }
                        }}
                      >
                        <SelectTrigger size="sm" className="flex-1 text-xs" aria-label="Filter field">
                          <SelectValue>{fieldLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {FILTER_FIELDS.map((f) => (
                            <SelectItem key={f.value} value={f.value}>
                              {f.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={flt.op}
                        onValueChange={(val) => {
                          if (val) {
                            updateFilter(flt.id, {
                              op: val as FilterCondition['op'],
                            })
                          }
                        }}
                      >
                        <SelectTrigger size="sm" className="w-28 text-xs" aria-label="Filter operator">
                          <SelectValue>{opLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {FILTER_OPS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove condition"
                        onClick={() => removeFilter(flt.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-ink-muted hover:text-danger" />
                      </Button>
                    </div>
                    {needsValue && (
                      <Input
                        value={flt.value}
                        onChange={(e) => updateFilter(flt.id, { value: e.target.value })}
                        placeholder="Value..."
                        className="h-8 text-xs"
                      />
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </SheetShell>
  )
}

function ColumnsDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const visibleColumns = useAtlasStore((s) => s.visibleColumns)
  const toggleColumn = useAtlasStore((s) => s.toggleColumn)
  const resetColumns = useAtlasStore((s) => s.resetColumns)

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Explorer Columns"
      description="Choose which columns appear in the Explorer data grid."
      footer={
        <div className="flex w-full items-center justify-between">
          <Button variant="ghost" size="sm" onClick={resetColumns}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </Button>
          <Button variant="default" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-1.5">
        {ALL_COLUMNS.map((col) => {
          const checked = visibleColumns.includes(col.key)
          return (
            <label
              key={col.key}
              className="flex cursor-pointer items-center justify-between rounded-lg border border-border/80 bg-surface px-3 py-2 text-xs hover:bg-surface-subtle/50"
            >
              <span className="font-medium text-ink">{col.label}</span>
              <Checkbox checked={checked} onCheckedChange={() => toggleColumn(col.key)} />
            </label>
          )
        })}
      </div>
    </SheetShell>
  )
}

function RowDetailDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const selectedRowId = useAtlasStore((s) => s.selectedRowId)
  const { data: row, loading, error } = useRowDetail(open ? selectedRowId : null)
  const fmt = useFormatters()

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Shipment Inspector"
      description={
        row ? `Bill ${row.billNo || '—'} · Source row #${row.sourceRow}` : 'Full record details'
      }
      widthClassName="sm:max-w-xl"
    >
      {loading && !row ? (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
          {error}
        </div>
      ) : !row ? (
        <div className="py-8 text-center text-xs text-ink-muted">No shipment selected.</div>
      ) : (
        <div className="space-y-4 text-xs">
          {/* Header summary */}
          <div className="space-y-2 rounded-xl border border-border bg-surface-subtle/50 p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="secondary"
                className={
                  row.direction === 'EXPORT'
                    ? 'bg-brand-soft text-brand-text'
                    : 'bg-success-soft text-success'
                }
              >
                {row.direction}
              </Badge>
              <Badge variant="outline">Ch. {row.chapter}</Badge>
              <Badge variant="secondary">{row.materialClass}</Badge>
              {row.isBuyerWithheld && (
                <Badge variant="secondary" className="bg-warning-soft text-warning">
                  Buyer Withheld
                </Badge>
              )}
            </div>
            <div className="text-sm font-semibold text-ink">{row.productDesc || '—'}</div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-secondary tabular-nums">
              <span>Date: {fmt.formatDate(row.date)}</span>
              <span>HS: {row.hsCode || '—'}</span>
              <span className="inline-flex items-center gap-1">
                <CountryFlag country={row.partnerCountry} />
                {row.partnerCountry || '—'}
              </span>
            </div>
          </div>

          <DetailSection title="Quantities & Valuation">
            <DetailRow
              label="Normalized Qty (kg)"
              value={row.qtyKg != null ? fmt.formatQtyKg(row.qtyKg) : '—'}
            />
            <DetailRow
              label="Raw Quantity & Unit"
              value={row.quantity != null ? fmt.formatQty(row.quantity, row.unit) : '—'}
            />
            <DetailRow
              label="Total Value (INR)"
              value={row.totalValueInr != null ? fmt.formatInr(row.totalValueInr) : '—'}
            />
            <DetailRow
              label="Total Value (USD)"
              value={row.totalValueUsd != null ? fmt.formatUsd(row.totalValueUsd) : '—'}
            />
            <DetailRow
              label="Unit Rate (INR)"
              value={row.unitRateInr != null ? fmt.formatRateInr(row.unitRateInr) : '—'}
            />
            <DetailRow
              label="Unit Rate (USD)"
              value={row.unitRateUsd != null ? fmt.formatRateUsd(row.unitRateUsd) : '—'}
            />
            <DetailRow label="Invoice Currency" value={row.invoiceCurrency || 'N/A'} />
            <DetailRow
              label="Unit Rate (FC)"
              value={row.unitRateFc != null ? String(row.unitRateFc) : '—'}
            />
            <DetailRow
              label="Total Value (FC)"
              value={row.totalValueFc != null ? String(row.totalValueFc) : '—'}
            />
            <DetailRow
              label="Exchange Rate (USD)"
              value={row.exchangeRateUsd != null ? String(row.exchangeRateUsd) : '—'}
            />
            <DetailRow
              label="Drawback"
              value={row.drawback != null ? fmt.formatInr(row.drawback) : '—'}
            />
          </DetailSection>

          <DetailSection title="Parties & Addresses">
            <DetailRow label="Indian Party" value={row.indianParty || '—'} />
            <DetailRow label="Foreign Party" value={row.foreignParty || '—'} />
            <DetailRow label="Exporter (Raw)" value={row.exporterName || '—'} />
            <DetailRow label="Exporter (Canonical)" value={row.exporterCanonical || '—'} />
            <DetailRow label="Exporter Address" value={row.exporterAddress || '—'} />
            <DetailRow label="Importer (Raw)" value={row.importerName || '—'} />
            <DetailRow label="Importer (Canonical)" value={row.importerCanonical || '—'} />
            <DetailRow label="Importer Address" value={row.importerAddress || '—'} />
            <DetailRow label="Indian State" value={row.indianState || '—'} />
          </DetailSection>

          <DetailSection title="Logistics & Filing">
            <DetailRow label="Bill No." value={row.billNo || '—'} />
            <DetailRow label="Invoice No." value={row.invoiceNo || '—'} />
            <DetailRow label="Indian Port" value={row.indianPort || '—'} />
            <DetailRow label="Foreign Port" value={row.foreignPort || '—'} />
            <DetailRow label="Region" value={row.region || '—'} />
            <DetailRow label="Mode" value={row.mode || '—'} />
            <DetailRow label="CHA Name" value={row.chaName || '—'} />
            <DetailRow
              label="HS4 / Month / Year"
              value={`${row.hs4 || '—'} · ${row.month || '—'} · ${row.year ?? '—'}`}
            />
            <DetailRow
              label="Sheet ID / Row #"
              value={`${row.sheetId} · #${row.sourceRow}`}
            />
          </DetailSection>
        </div>
      )}
    </SheetShell>
  )
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {title}
      </h4>
      <div className="divide-y divide-border/60 rounded-xl border border-border bg-surface">
        {children}
      </div>
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 px-3 py-2">
      <span className="shrink-0 text-ink-muted">{label}</span>
      <span className="break-words text-right font-medium text-ink tabular-nums">{value}</span>
    </div>
  )
}

function ExportDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const query = useAtlasStore((s) => s.query)
  const exporting = useAtlasStore((s) => s.exporting)
  const exportCsv = useAtlasStore((s) => s.exportCsv)
  const exportDirectoryCsv = useAtlasStore((s) => s.exportDirectoryCsv)
  const exportPivotCsv = useAtlasStore((s) => s.exportPivotCsv)
  const generateExecutiveReport = useAtlasStore((s) => s.generateExecutiveReport)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)

  const defaultTitle = React.useMemo(() => {
    if (query.q.trim()) return `Atlas Brief — ${query.q.trim()}`
    if (query.countryFilter) return `Atlas Brief — ${query.countryFilter}`
    return 'Atlas Trade Intelligence Brief'
  }, [query.q, query.countryFilter])

  const [reportTitle, setReportTitle] = React.useState('')
  const [generatingFormat, setGeneratingFormat] = React.useState<ExecutiveReportFormat | null>(null)

  const handleExecutiveReport = async (format: ExecutiveReportFormat, formatLabel: string) => {
    setGeneratingFormat(format)
    try {
      const titleToUse = reportTitle.trim() || defaultTitle
      const entry = await generateExecutiveReport(format, titleToUse)
      const shortHash = entry?.queryHash ? entry.queryHash.slice(0, 8) : ''
      toast.success(
        shortHash
          ? `Generated ${formatLabel} · Audit #${shortHash}`
          : `Generated ${formatLabel}`,
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to generate ${formatLabel}`)
    } finally {
      setGeneratingFormat(null)
    }
  }

  const runExport = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn()
      toast.success(`Exported ${label}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to export ${label}`)
    }
  }

  const busy = exporting || generatingFormat !== null

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title={flags.reportStudio ? 'Executive Report Studio' : 'Export CSV Data'}
      description={
        flags.reportStudio
          ? 'Generate board-ready Word, PDF, and styled Excel briefs or raw RFC-4180 CSV snapshots locally.'
          : 'Export filtered or full RFC-4180 CSV snapshots locally.'
      }
      widthClassName="sm:max-w-xl"
    >
      <div className="space-y-5">
        {flags.reportStudio && (
          <>
        {/* Optional Report Title */}
        <div className="space-y-1.5">
          <label
            htmlFor="atlas-report-title"
            className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
          >
            Report Title (Optional)
          </label>
          <Input
            id="atlas-report-title"
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            placeholder={defaultTitle}
            className="h-9 text-xs"
            disabled={busy}
          />
          <p className="text-[11px] text-ink-muted">
            Every executive export is automatically stamped with a SHA-256 query fingerprint and
            recorded in the Audit Trail.
          </p>
        </div>

        {/* 1-Click Executive Reports */}
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            1-Click Executive Briefs
          </h4>

          <ReportStudioCard
            icon={<FileText className="h-4 w-4 shrink-0 text-brand-text" />}
            badge=".DOCX"
            title="Word Executive Memo"
            description="Sarv Biolabs formatted memo with KPI summary, top countries, parties, leading molecules, and SHA-256 audit hash."
            loading={generatingFormat === 'docx'}
            disabled={busy}
            onClick={() => void handleExecutiveReport('docx', 'Word Executive Memo (.docx)')}
          />

          <ReportStudioCard
            icon={<FileText className="h-4 w-4 shrink-0 text-brand-text" />}
            badge=".PDF"
            title="Vector PDF Brief"
            description="Print-ready A4 multi-page trade intelligence brief with crisp vector tables, margins, and audit footers."
            loading={generatingFormat === 'pdf'}
            disabled={busy}
            onClick={() => void handleExecutiveReport('pdf', 'Vector PDF Brief (.pdf)')}
          />

          <ReportStudioCard
            icon={<FileSpreadsheet className="h-4 w-4 shrink-0 text-brand-text" />}
            badge=".XLSX"
            title="Styled Multi-Sheet Excel"
            description="4 formatted tabs (Executive Summary, Country Summary, Product Breakdown, Filtered Shipments) with formula-injection protection."
            loading={generatingFormat === 'xlsx'}
            disabled={busy}
            onClick={() => void handleExecutiveReport('xlsx', 'Styled Multi-Sheet Excel (.xlsx)')}
          />
        </div>

        <Separator />
          </>
        )}

        {/* Fast Raw CSV Snapshots */}
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Raw CSV Snapshots
          </h4>
          <ExportActionCard
            title="Filtered Rows CSV"
            description="Exports all canonical trade rows matching your current search and filter scope."
            disabled={busy}
            onClick={() => void runExport('filtered shipments CSV', () => exportCsv('filtered'))}
          />
          <ExportActionCard
            title="Current Directory CSV"
            description="Exports the grouped Directory breakdown with quantities, values, and top products."
            disabled={busy}
            onClick={() => void runExport('directory summary CSV', () => exportDirectoryCsv())}
          />
          <ExportActionCard
            title="Pivot Table CSV"
            description="Exports the active Pivot Builder aggregation with rate ranges."
            disabled={busy}
            onClick={() => void runExport('pivot table CSV', () => exportPivotCsv())}
          />
          <ExportActionCard
            title="Full Active Dataset CSV"
            description="Exports every row across all enabled sheets in the Dataset Library."
            disabled={busy}
            onClick={() => void runExport('full dataset CSV', () => exportCsv('all'))}
          />
        </div>
      </div>
    </SheetShell>
  )
}

function ReportStudioCard({
  icon,
  badge,
  title,
  description,
  loading,
  disabled,
  onClick,
}: {
  icon: React.ReactNode
  badge: string
  title: string
  description: string
  loading: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-brand/25 bg-brand-soft/30 p-3.5 atlas-transition hover:border-brand/45 hover:bg-brand-soft/45">
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-surface">
          {icon}
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-ink">{title}</span>
            <Badge
              variant="secondary"
              className="bg-brand-soft px-1.5 text-[10px] font-semibold text-brand-text"
            >
              {badge}
            </Badge>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-secondary">{description}</p>
        </div>
      </div>
      <Button
        variant="default"
        size="xs"
        disabled={disabled}
        onClick={onClick}
        className="shrink-0 bg-brand text-brand-foreground hover:bg-brand-hover atlas-press"
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Building
          </>
        ) : (
          <>
            <Download className="h-3.5 w-3.5" />
            Generate
          </>
        )}
      </Button>
    </div>
  )
}

function ExportActionCard({
  title,
  description,
  disabled,
  onClick,
}: {
  title: string
  description: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-3">
      <div className="space-y-0.5">
        <div className="text-xs font-semibold text-ink">{title}</div>
        <p className="text-[11px] text-ink-muted">{description}</p>
      </div>
      <Button
        variant="outline"
        size="xs"
        disabled={disabled}
        onClick={onClick}
        className="shrink-0 atlas-press"
      >
        <Download className="h-3.5 w-3.5" />
        CSV
      </Button>
    </div>
  )
}

const AUDIT_ACTION_META: Record<
  AuditTrailEntry['action'],
  { label: string; className: string }
> = {
  report_docx: { label: 'DOCX', className: 'bg-brand-soft text-brand-text' },
  report_pdf: { label: 'PDF', className: 'bg-brand-soft text-brand-text' },
  report_xlsx: { label: 'XLSX', className: 'bg-brand-soft text-brand-text' },
  export_csv: { label: 'CSV', className: 'bg-surface-subtle text-ink-secondary' },
  reconcile: { label: 'RECONCILE', className: 'bg-success-soft text-success' },
  upload: { label: 'UPLOAD', className: 'bg-warning-soft text-warning' },
  query: { label: 'QUERY', className: 'bg-surface-subtle text-ink-muted' },
}

function formatAuditTimestamp(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d)
  } catch {
    return iso
  }
}

function AuditTrailDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const auditTrail = useAtlasStore((s) => s.auditTrail)
  const clearAuditTrail = useAtlasStore((s) => s.clearAuditTrail)
  const restoreFromAudit = useAtlasStore((s) => s.restoreFromAudit)
  const fmt = useFormatters()
  const [clearing, setClearing] = React.useState(false)

  const entries = React.useMemo(() => {
    const list = auditTrail ?? []
    return [...list].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
  }, [auditTrail])

  const handleClear = async () => {
    if (entries.length === 0 || clearing) return
    setClearing(true)
    try {
      await clearAuditTrail()
      toast.success('Cleared audit trail history')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear audit trail')
    } finally {
      setClearing(false)
    }
  }

  const handleInspect = (entry: AuditTrailEntry) => {
    restoreFromAudit(entry.id)
    onOpenChange(false)
    toast.success(`Restored query scope for "${entry.label}"`)
  }

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Click-Through Audit Trail"
      description="Cryptographic SHA-256 lineage for every report, CSV export, upload, and reconciliation."
      widthClassName="sm:max-w-xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[11px] text-ink-muted tabular-nums">
            {fmt.formatInt(entries.length)} {fmt.pluralize(entries.length, 'entry', 'entries')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={entries.length === 0 || clearing}
            onClick={() => void handleClear()}
            className="text-ink-muted hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Trail
          </Button>
        </div>
      }
    >
      {entries.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/40 px-5 py-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-brand-text">
            <History className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-ink">No audit entries recorded yet</h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
            Every executive report (DOCX, PDF, XLSX), CSV export, workbook upload, and billing
            reconciliation is automatically logged here with a verifiable SHA-256 query fingerprint.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const meta = AUDIT_ACTION_META[entry.action] ?? AUDIT_ACTION_META.query
            const shortHash = entry.queryHash ? entry.queryHash.slice(0, 10) : '—'
            return (
              <div
                key={entry.id}
                className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5 atlas-transition hover:border-border-strong"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="secondary"
                        className={cn('px-1.5 text-[10px] font-semibold', meta.className)}
                      >
                        {meta.label}
                      </Badge>
                      <span className="truncate text-xs font-semibold text-ink">
                        {entry.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                      <span className="tabular-nums">{formatAuditTimestamp(entry.timestamp)}</span>
                      <span
                        title={`SHA-256 query fingerprint: ${entry.queryHash}`}
                        className="inline-flex items-center gap-1 rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary"
                      >
                        <Fingerprint className="h-3 w-3 shrink-0 text-brand-text" />
                        {shortHash}
                      </span>
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => handleInspect(entry)}
                    className="shrink-0 border-brand/30 text-brand-text hover:bg-brand-soft/60 atlas-press"
                  >
                    <span>Inspect Backing Rows</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                  </Button>
                </div>

                {/* Metrics & Sheet Lineage */}
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-surface-subtle/50 px-2.5 py-2 text-[11px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-ink-muted">Matched</div>
                    <div className="font-semibold text-ink">
                      {fmt.formatInt(entry.matchedRows)}{' '}
                      {fmt.pluralize(entry.matchedRows, 'row')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-ink-muted">Total Qty</div>
                    <div
                      className="font-semibold text-ink"
                      title={fmt.formatQtyKg(entry.totalKg)}
                    >
                      {fmt.formatQtyKgCompact(entry.totalKg)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-ink-muted">Total INR</div>
                    <div
                      className="font-semibold text-ink"
                      title={fmt.formatInr(entry.totalInr)}
                    >
                      {fmt.formatInr(entry.totalInr, true)}
                    </div>
                  </div>
                </div>

                {entry.activeSheetNames.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 text-[10px] text-ink-muted">
                    <span>Sheets:</span>
                    {entry.activeSheetNames.slice(0, 3).map((name) => (
                      <Badge
                        key={name}
                        variant="outline"
                        className="max-w-[180px] truncate px-1.5 text-[10px]"
                      >
                        {name}
                      </Badge>
                    ))}
                    {entry.activeSheetNames.length > 3 && (
                      <span>+{entry.activeSheetNames.length - 3} more</span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </SheetShell>
  )
}

function ViewsDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const savedViews = useAtlasStore((s) => s.savedViews)
  const saveCurrentView = useAtlasStore((s) => s.saveCurrentView)
  const applySavedView = useAtlasStore((s) => s.applySavedView)
  const deleteSavedView = useAtlasStore((s) => s.deleteSavedView)

  const [name, setName] = React.useState('')

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    saveCurrentView(trimmed)
    setName('')
    toast.success(`Saved view "${trimmed}"`)
  }

  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Saved Views"
      description="Store and recall encrypted filter & view presets locally."
    >
      <div className="space-y-4">
        <form onSubmit={handleSave} className="flex items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name current view (e.g. Colchicine EU Exports)"
            className="h-8 text-xs"
          />
          <Button type="submit" variant="default" size="sm" disabled={!name.trim()}>
            <Bookmark className="h-3.5 w-3.5" />
            Save
          </Button>
        </form>

        {savedViews.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-ink-muted">
            No saved views yet. Apply filters and save a preset above.
          </div>
        ) : (
          <div className="space-y-2">
            {savedViews.map((sv) => (
              <div
                key={sv.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-ink">{sv.name}</div>
                  <div className="text-[11px] text-ink-muted">
                    View: {sv.view} {sv.query.q ? `· "${sv.query.q}"` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      applySavedView(sv.id)
                      onOpenChange(false)
                      toast.success(`Applied "${sv.name}"`)
                    }}
                  >
                    Apply
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${sv.name}`}
                    onClick={() => deleteSavedView(sv.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-ink-muted hover:text-danger" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SheetShell>
  )
}

function HelpDrawer({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title="Shortcuts & Search Guide"
      description="Keyboard navigation and query syntax for Atlas Workbench."
    >
      <div className="space-y-5 text-xs">
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <Keyboard className="h-3.5 w-3.5" />
            Keyboard Shortcuts
          </h4>
          <div className="divide-y divide-border/70 rounded-xl border border-border bg-surface">
            {[
              ['Cmd / Ctrl + K', 'Open Command Palette'],
              ['/', 'Focus search bar'],
              ['1 – 7', 'Switch across Directory, Portfolio, Competitors, Explorer, Overview, Pivot, Quality'],
              ['Escape', 'Close active sheet or command palette'],
            ].map(([keys, desc]) => (
              <div key={keys} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-ink-secondary">{desc}</span>
                <kbd className="shrink-0 rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink">
                  {keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Search Modes
          </h4>
          <div className="space-y-1.5 text-ink-secondary">
            <p>
              <strong className="text-ink">Smart:</strong> Ranked multi-term match with automatic
              alias &amp; typo tolerance.
            </p>
            <p>
              <strong className="text-ink">All / Any:</strong> Require every whitespace token (AND)
              or any token (OR).
            </p>
            <p>
              <strong className="text-ink">Phrase / Exact:</strong> Contiguous phrase substring or
              strict full-field equality.
            </p>
            <p>
              <strong className="text-ink">Fuzzy:</strong> Tolerates spelling variations across
              pharmaceutical molecule names.
            </p>
            <p>
              <strong className="text-ink">Regex:</strong> Linear-time RE2 regular expression
              matching (ReDoS-safe).
            </p>
          </div>
        </div>
      </div>
    </SheetShell>
  )
}
