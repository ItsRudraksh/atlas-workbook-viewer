import * as React from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Loader2,
  MapPinOff,
  Scale,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { getFeatureFlags } from '@/lib/featureTier'
import { useQualityQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type { ReconciliationMatchRow, ReconciliationStatus } from '@/types/atlas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { EmptyState } from '@/components/ui/EmptyState'

type ReconcileFilter = 'all' | ReconciliationStatus

const STATUS_META: Record<
  ReconciliationStatus,
  { label: string; badgeClass: string }
> = {
  matched: {
    label: 'Matched',
    badgeClass: 'bg-success-soft text-success',
  },
  qty_variance: {
    label: 'Qty Variance',
    badgeClass: 'bg-warning-soft text-warning',
  },
  value_variance: {
    label: 'Value Variance',
    badgeClass: 'bg-warning-soft text-warning',
  },
  billing_only: {
    label: 'Billing Only',
    badgeClass: 'bg-brand-soft text-brand-text',
  },
  customs_only: {
    label: 'Customs Only',
    badgeClass: 'bg-danger-soft text-danger',
  },
}

export function QualityView() {
  const [activeTab, setActiveTab] = React.useState<'audit' | 'reconcile'>('audit')
  const reconciliationResult = useAtlasStore((s) => s.reconciliationResult)
  const features = useAtlasStore((s) => s.features)
  const user = useAtlasStore((s) => s.user)
  const flags = getFeatureFlags(features, user)

  if (!flags.reconciliation) {
    return (
      <div className="flex flex-col gap-4">
        <DataQualityAuditTab />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'audit' | 'reconcile')}
        className="w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Data Quality Audit</span>
            </TabsTrigger>
            <TabsTrigger value="reconcile" className="gap-1.5 text-xs">
              <Scale className="h-3.5 w-3.5 shrink-0" />
              <span>Billing vs. Customs Reconciliation</span>
              {reconciliationResult && (
                <Badge
                  variant="secondary"
                  className="ml-0.5 bg-brand-soft px-1.5 text-[10px] font-semibold text-brand-text tabular-nums"
                >
                  {reconciliationResult.rows.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="audit" className="mt-4">
          <DataQualityAuditTab />
        </TabsContent>

        <TabsContent value="reconcile" className="mt-4">
          <ReconciliationTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function DataQualityAuditTab() {
  const { data, loading, error } = useQualityQuery()
  const query = useAtlasStore((s) => s.query)
  const setQuery = useAtlasStore((s) => s.setQuery)
  const addFilter = useAtlasStore((s) => s.addFilter)
  const setView = useAtlasStore((s) => s.setView)
  const fmt = useFormatters()

  const handleFilterMissingCurrency = () => {
    addFilter({
      id: `missing-curr-${Date.now()}`,
      field: 'invoiceCurrency',
      op: 'equals',
      value: 'N/A',
    })
    setView('explorer')
  }

  const handleFilterUnknownState = () => {
    setQuery({ stateFilter: 'State unknown' })
    setView('explorer')
  }

  if (error) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
        Quality audit error: {error}
      </div>
    )
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    )
  }

  if (!data) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-5 w-5" />}
        title="No audit metrics available"
        description="Enable at least one dataset sheet in the Library to inspect data quality."
      />
    )
  }

  const totalRows = Math.max(1, data.stats.totalRows)

  return (
    <div className="flex flex-col gap-4">
      {/* Audit Callout Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Duplicates Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Duplicate Shipments</div>
            <Copy className="h-4 w-4 shrink-0 text-warning" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.duplicateRowCount)}
          </div>
          <div
            className="mt-0.5 text-[11px] text-ink-secondary tabular-nums"
            title={fmt.formatInr(data.duplicateInrImpact)}
          >
            INR impact: {fmt.formatInr(data.duplicateInrImpact, true)}
          </div>
          <div className="mt-3">
            <Button
              variant={query.excludeDuplicates ? 'default' : 'outline'}
              size="xs"
              onClick={() => setQuery({ excludeDuplicates: !query.excludeDuplicates })}
              className="atlas-press"
            >
              {query.excludeDuplicates ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Excluding Duplicates
                </>
              ) : (
                'Exclude Duplicates'
              )}
            </Button>
          </div>
        </Card>

        {/* Missing Currency Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Missing Currency (N/A)</div>
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.missingCurrencyRows)}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
            {((data.missingCurrencyRows / totalRows) * 100).toFixed(1)}% of active scope
          </div>
          <div className="mt-3">
            <Button
              variant="outline"
              size="xs"
              disabled={data.missingCurrencyRows === 0}
              onClick={handleFilterMissingCurrency}
              className="atlas-press"
            >
              <Filter className="h-3 w-3 shrink-0" />
              Inspect N/A Rows
            </Button>
          </div>
        </Card>

        {/* Withheld Buyers Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Withheld (TO THE ORDER)</div>
            <EyeOff className="h-4 w-4 shrink-0 text-ink-muted" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.withheldBuyerRows)}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
            {((data.withheldBuyerRows / totalRows) * 100).toFixed(1)}% masked consignees
          </div>
          <div className="mt-3">
            <Badge
              variant="secondary"
              className={
                data.withheldBuyerRows > 0
                  ? 'bg-warning-soft text-warning'
                  : 'bg-success-soft text-success'
              }
            >
              {data.withheldBuyerRows > 0 ? 'Flagged on rows' : 'None detected'}
            </Badge>
          </div>
        </Card>

        {/* Unknown State Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Unknown Indian State</div>
            <MapPinOff className="h-4 w-4 shrink-0 text-ink-muted" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.unknownStateRows)}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
            {((data.unknownStateRows / totalRows) * 100).toFixed(1)}% missing state extraction
          </div>
          <div className="mt-3">
            <Button
              variant="outline"
              size="xs"
              disabled={data.unknownStateRows === 0}
              onClick={handleFilterUnknownState}
              className="atlas-press"
            >
              <Filter className="h-3 w-3 shrink-0" />
              Inspect Rows
            </Button>
          </div>
        </Card>
      </div>

      {/* Sheet Warnings */}
      {data.sheetWarnings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Sheet Ingestion Warnings</CardTitle>
            <CardDescription>Warnings logged while parsing active workbooks</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.sheetWarnings.map((sw) => (
              <div
                key={sw.sheetId}
                className="rounded-lg border border-warning/30 bg-warning-soft/50 px-3 py-2 text-xs"
              >
                <div className="font-semibold text-ink">{sw.fileName}</div>
                <ul className="mt-1 list-disc pl-4 text-ink-secondary">
                  {sw.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Field Completeness Table */}
      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Per-Field Completeness Audit</CardTitle>
          <CardDescription>
            Coverage, blank counts, cardinality, and representative values across{' '}
            {fmt.formatInt(data.stats.totalRows)}{' '}
            {fmt.pluralize(data.stats.totalRows, 'active record')}
          </CardDescription>
        </CardHeader>
        <Table className="min-w-[680px] text-xs">
          <TableHeader className="bg-surface-subtle/80">
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Field
              </TableHead>
              <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Completeness
              </TableHead>
              <TableHead className="px-4 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Filled
              </TableHead>
              <TableHead className="px-4 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Blank
              </TableHead>
              <TableHead className="px-4 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Distinct
              </TableHead>
              <TableHead className="px-4 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Sample Value
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.fieldHealth.map((fh) => {
              const total = Math.max(1, fh.filled + fh.blank)
              const pct = Math.min(100, Math.max(0, (fh.filled / total) * 100))
              return (
                <TableRow key={fh.field}>
                  <TableCell className="px-4 font-medium text-ink">
                    <div>{fh.label}</div>
                    <div className="font-mono text-[10px] text-ink-muted">{fh.field}</div>
                  </TableCell>
                  <TableCell className="w-44 px-4">
                    <div className="flex items-center gap-2">
                      <Progress value={pct} className="flex-1" />
                      <span className="w-10 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                        {pct.toFixed(0)}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(fh.filled)}
                  </TableCell>
                  <TableCell className="px-4 text-right tabular-nums text-ink-muted">
                    {fmt.formatInt(fh.blank)}
                  </TableCell>
                  <TableCell className="px-4 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(fh.distinct)}
                  </TableCell>
                  <TableCell
                    className="max-w-[240px] truncate px-4 text-ink-muted"
                    title={fh.sample}
                  >
                    {fh.sample || '—'}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}

function ReconciliationTab() {
  const reconciliationResult = useAtlasStore((s) => s.reconciliationResult)
  const reconciling = useAtlasStore((s) => s.reconciling)
  const runReconciliation = useAtlasStore((s) => s.runReconciliation)
  const clearReconciliation = useAtlasStore((s) => s.clearReconciliation)
  const setSelectedRowId = useAtlasStore((s) => s.setSelectedRowId)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const fmt = useFormatters()

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<ReconcileFilter>('all')
  const [localError, setLocalError] = React.useState<string | null>(null)

  const handleFile = async (file: File) => {
    setLocalError(null)
    try {
      const result = await runReconciliation(file)
      setStatusFilter('all')
      toast.success(
        `Reconciled ${fmt.formatInt(result.totalBillingRows)} billing ${fmt.pluralize(result.totalBillingRows, 'row')} against customs`,
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reconcile billing file.'
      setLocalError(msg)
      toast.error(msg)
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const filteredRows = React.useMemo<ReconciliationMatchRow[]>(() => {
    if (!reconciliationResult) return []
    if (statusFilter === 'all') return reconciliationResult.rows
    return reconciliationResult.rows.filter((r) => r.status === statusFilter)
  }, [reconciliationResult, statusFilter])

  const handleInspectRow = (rowId: number) => {
    setSelectedRowId(rowId)
    setDrawer('row')
  }

  const filterPills: { key: ReconcileFilter; label: string; count: number }[] =
    reconciliationResult
      ? [
          { key: 'all', label: 'All', count: reconciliationResult.rows.length },
          { key: 'matched', label: 'Matched', count: reconciliationResult.matchedCount },
          {
            key: 'qty_variance',
            label: 'Qty Variance',
            count: reconciliationResult.qtyVarianceCount,
          },
          {
            key: 'value_variance',
            label: 'Value Variance',
            count: reconciliationResult.valueVarianceCount,
          },
          {
            key: 'billing_only',
            label: 'Billing Only',
            count: reconciliationResult.billingOnlyCount,
          },
          {
            key: 'customs_only',
            label: 'Customs Only',
            count: reconciliationResult.customsOnlyCount,
          },
        ]
      : []

  return (
    <div className="flex flex-col gap-4">
      {/* Upload Dropzone Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Internal Sarv Biolabs Billing vs. Customs Reconciliation
            </h2>
            <p className="text-xs text-ink-muted">
              Upload an internal billing register (.xlsx or .csv) to match invoices against active
              customs shipping bills locally in your browser.
            </p>
          </div>
          {reconciliationResult && (
            <Button
              variant="ghost"
              size="xs"
              onClick={clearReconciliation}
              className="text-ink-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              Clear Result
            </Button>
          )}
        </div>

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
          onClick={() => !reconciling && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !reconciling) {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className={cn(
            'mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center atlas-transition',
            dragging
              ? 'border-brand bg-brand-soft/40'
              : 'border-border bg-surface-subtle/40 hover:border-border-strong hover:bg-surface-subtle/70',
            reconciling && 'pointer-events-none opacity-75',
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
            {reconciling ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Upload className="h-5 w-5" />
            )}
          </div>
          <p className="mt-2.5 text-sm font-medium text-ink">
            {reconciling
              ? 'Reconciling billing register against customs records...'
              : reconciliationResult
                ? `Loaded: ${reconciliationResult.fileName} (click or drop another file to re-run)`
                : 'Drop Sarv Biolabs billing .xlsx or .csv here'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Matches by Invoice No., Date, Product, Qty (kg), and INR value. Zero data leaves your
            device.
          </p>
        </div>

        {localError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{localError}</span>
          </div>
        )}
      </Card>

      {/* Reconciliation Results */}
      {reconciliationResult && (
        <>
          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <ReconcileKpiCard
              label="Matched"
              value={fmt.formatInt(reconciliationResult.matchedCount)}
              sub="Exact qty & value match"
              tone="success"
            />
            <ReconcileKpiCard
              label="Qty Variance"
              value={fmt.formatInt(reconciliationResult.qtyVarianceCount)}
              sub="Weight mismatch"
              tone="warning"
            />
            <ReconcileKpiCard
              label="Value Variance"
              value={fmt.formatInt(reconciliationResult.valueVarianceCount)}
              sub="INR valuation diff"
              tone="warning"
            />
            <ReconcileKpiCard
              label="Billing Only"
              value={fmt.formatInt(reconciliationResult.billingOnlyCount)}
              sub="Missing in customs"
              tone="brand"
            />
            <ReconcileKpiCard
              label="Customs Only"
              value={fmt.formatInt(reconciliationResult.customsOnlyCount)}
              sub="Unbilled in register"
              tone="danger"
            />
          </div>

          {/* Billing vs Customs Totals Comparison Strip */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card className="p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  Total Quantity Comparison (kg)
                </span>
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-brand-text" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 tabular-nums">
                <div className="rounded-lg border border-border/70 bg-surface-subtle/50 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Internal Billing
                  </div>
                  <div
                    className="mt-0.5 text-base font-semibold text-ink"
                    title={fmt.formatQtyKg(reconciliationResult.totalBillingKg)}
                  >
                    {fmt.formatQtyKgCompact(reconciliationResult.totalBillingKg)}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {fmt.formatInt(reconciliationResult.totalBillingRows)}{' '}
                    {fmt.pluralize(reconciliationResult.totalBillingRows, 'invoice')}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-subtle/50 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Customs Scope
                  </div>
                  <div
                    className="mt-0.5 text-base font-semibold text-ink"
                    title={fmt.formatQtyKg(reconciliationResult.totalCustomsKg)}
                  >
                    {fmt.formatQtyKgCompact(reconciliationResult.totalCustomsKg)}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {fmt.formatInt(reconciliationResult.totalCustomsRows)}{' '}
                    {fmt.pluralize(reconciliationResult.totalCustomsRows, 'shipment')}
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  Total Value Comparison (INR)
                </span>
                <Scale className="h-4 w-4 shrink-0 text-brand-text" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 tabular-nums">
                <div className="rounded-lg border border-border/70 bg-surface-subtle/50 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Internal Billing INR
                  </div>
                  <div
                    className="mt-0.5 text-base font-semibold text-ink"
                    title={fmt.formatInr(reconciliationResult.totalBillingInr)}
                  >
                    {fmt.formatInr(reconciliationResult.totalBillingInr, true)}
                  </div>
                  <div className="truncate text-[11px] text-ink-muted">
                    {fmt.formatInr(reconciliationResult.totalBillingInr)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-subtle/50 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Customs Scope INR
                  </div>
                  <div
                    className="mt-0.5 text-base font-semibold text-ink"
                    title={fmt.formatInr(reconciliationResult.totalCustomsInr)}
                  >
                    {fmt.formatInr(reconciliationResult.totalCustomsInr, true)}
                  </div>
                  <div className="truncate text-[11px] text-ink-muted">
                    {fmt.formatInr(reconciliationResult.totalCustomsInr)}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* Status Filter Pills + Reconciliation Table */}
          <Card className="overflow-hidden py-0">
            <CardHeader className="border-b border-border py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Invoice-Level Reconciliation Ledger</CardTitle>
                  <CardDescription className="text-xs">
                    Showing {fmt.formatInt(filteredRows.length)} of{' '}
                    {fmt.formatInt(reconciliationResult.rows.length)}{' '}
                    {fmt.pluralize(reconciliationResult.rows.length, 'entry', 'entries')}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {filterPills.map((pill) => {
                    const active = statusFilter === pill.key
                    return (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => setStatusFilter(pill.key)}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium atlas-transition atlas-press',
                          active
                            ? 'border-brand/35 bg-brand-soft text-brand-text'
                            : 'border-border bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink',
                        )}
                      >
                        <span>{pill.label}</span>
                        <span className="tabular-nums opacity-80">({pill.count})</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </CardHeader>

            {filteredRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Scale className="h-5 w-5" />}
                  title="No rows in this status bucket"
                  description="Choose another status filter above to inspect other reconciled invoices."
                />
              </div>
            ) : (
              <Table className="min-w-[1020px] text-xs">
                <TableHeader className="bg-surface-subtle/80">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Invoice No.
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Status
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Billing / Customs Date
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Product
                    </TableHead>
                    <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Buyer / Country
                    </TableHead>
                    <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Qty (Billing / Customs)
                    </TableHead>
                    <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      INR (Billing / Customs)
                    </TableHead>
                    <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => {
                    const meta = STATUS_META[row.status]
                    const qtyDiffText =
                      row.qtyDiffKg != null && Math.abs(row.qtyDiffKg) > 1e-6
                        ? `${row.qtyDiffKg > 0 ? '+' : ''}${fmt.formatQtyKg(row.qtyDiffKg)}`
                        : null
                    const valDiffText =
                      row.valueDiffInr != null && Math.abs(row.valueDiffInr) >= 1
                        ? `${row.valueDiffInr > 0 ? '+' : ''}${fmt.formatInr(row.valueDiffInr, true)}`
                        : null

                    return (
                      <TableRow key={row.id}>
                        <TableCell className="px-3.5 font-mono font-medium text-ink">
                          {row.invoiceNo || '—'}
                        </TableCell>
                        <TableCell className="px-3.5">
                          <Badge
                            variant="secondary"
                            className={cn('text-[10px] font-semibold', meta.badgeClass)}
                          >
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3.5 tabular-nums text-ink-secondary">
                          <div>B: {fmt.formatDate(row.billingDate)}</div>
                          <div className="text-[11px] text-ink-muted">
                            C: {fmt.formatDate(row.customsDate)}
                          </div>
                        </TableCell>
                        <TableCell
                          className="max-w-[220px] truncate px-3.5 font-medium text-ink"
                          title={row.productDesc}
                        >
                          {row.productDesc || '—'}
                        </TableCell>
                        <TableCell className="max-w-[200px] px-3.5">
                          <div className="truncate font-medium text-ink" title={row.buyerName}>
                            {row.buyerName || '—'}
                          </div>
                          {row.country && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ink-muted">
                              <CountryFlag country={row.country} className="h-3 w-4" />
                              <span className="truncate">{row.country}</span>
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-3.5 text-right tabular-nums">
                          <div className="text-ink">
                            {row.billingQtyKg != null ? fmt.formatQtyKg(row.billingQtyKg) : '—'}
                            <span className="mx-1 text-ink-muted">/</span>
                            {row.customsQtyKg != null ? fmt.formatQtyKg(row.customsQtyKg) : '—'}
                          </div>
                          {qtyDiffText && (
                            <div className="text-[10px] font-medium text-warning">
                              Δ {qtyDiffText}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-3.5 text-right tabular-nums">
                          <div className="text-ink">
                            {row.billingInr != null ? fmt.formatInr(row.billingInr, true) : '—'}
                            <span className="mx-1 text-ink-muted">/</span>
                            {row.customsInr != null ? fmt.formatInr(row.customsInr, true) : '—'}
                          </div>
                          {valDiffText && (
                            <div className="text-[10px] font-medium text-warning">
                              Δ {valDiffText}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-3.5 text-right">
                          {row.customsRowId != null ? (
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => handleInspectRow(row.customsRowId!)}
                              className="border-brand/30 text-brand-text hover:bg-brand-soft/60 atlas-press"
                            >
                              <Eye className="h-3 w-3 shrink-0" />
                              Inspect Row
                            </Button>
                          ) : (
                            <span className="text-[11px] text-ink-muted">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function ReconcileKpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: string
  sub: string
  tone: 'success' | 'warning' | 'brand' | 'danger'
}) {
  const toneClasses: Record<typeof tone, string> = {
    success: 'border-success/30 bg-success-soft/25',
    warning: 'border-warning/30 bg-warning-soft/25',
    brand: 'border-brand/30 bg-brand-soft/30',
    danger: 'border-danger/30 bg-danger-soft/25',
  }

  return (
    <div className={cn('min-w-0 rounded-xl border bg-surface px-3.5 py-3', toneClasses[tone])}>
      <div className="text-[11px] font-medium text-ink-muted">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tracking-tight text-ink tabular-nums">
        {value}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-ink-secondary">{sub}</div>
    </div>
  )
}
