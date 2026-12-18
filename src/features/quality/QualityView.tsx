import { AlertTriangle, CheckCircle2, Copy, EyeOff, Filter, MapPinOff, ShieldCheck } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useQualityQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'

export function QualityView() {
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
            <Copy className="h-4 w-4 text-warning" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.duplicateRowCount)}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
            INR impact: {fmt.formatInr(data.duplicateInrImpact)}
          </div>
          <div className="mt-3">
            <Button
              variant={query.excludeDuplicates ? 'primary' : 'outline'}
              size="xs"
              onClick={() => setQuery({ excludeDuplicates: !query.excludeDuplicates })}
            >
              {query.excludeDuplicates ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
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
            <AlertTriangle className="h-4 w-4 text-warning" />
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
            >
              <Filter className="h-3 w-3" />
              Inspect N/A Rows
            </Button>
          </div>
        </Card>

        {/* Withheld Buyers Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Withheld (TO THE ORDER)</div>
            <EyeOff className="h-4 w-4 text-ink-muted" />
          </div>
          <div className="mt-1.5 text-xl font-semibold text-ink tabular-nums">
            {fmt.formatInt(data.withheldBuyerRows)}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
            {((data.withheldBuyerRows / totalRows) * 100).toFixed(1)}% masked consignees
          </div>
          <div className="mt-3">
            <Badge variant={data.withheldBuyerRows > 0 ? 'warning' : 'success'}>
              {data.withheldBuyerRows > 0 ? 'Flagged on rows' : 'None detected'}
            </Badge>
          </div>
        </Card>

        {/* Unknown State Card */}
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-ink-muted">Unknown Indian State</div>
            <MapPinOff className="h-4 w-4 text-ink-muted" />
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
            >
              <Filter className="h-3 w-3" />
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
            {fmt.formatInt(data.stats.totalRows)} active records
          </CardDescription>
        </CardHeader>
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="border-b border-border bg-surface-subtle/80">
              <tr>
                <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Field
                </th>
                <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Completeness
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Filled
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Blank
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Distinct
                </th>
                <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Sample Value
                </th>
              </tr>
            </thead>
            <tbody>
              {data.fieldHealth.map((fh) => {
                const total = Math.max(1, fh.filled + fh.blank)
                const pct = (fh.filled / total) * 100
                const barTone =
                  pct >= 95 ? 'bg-success' : pct >= 70 ? 'bg-accent' : 'bg-warning'
                return (
                  <tr key={fh.field} className="border-b border-border/60 hover:bg-surface-subtle/40">
                    <td className="px-4 py-2.5 font-medium text-ink">
                      <div>{fh.label}</div>
                      <div className="font-mono text-[10px] text-ink-muted">{fh.field}</div>
                    </td>
                    <td className="w-44 px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className={cn('h-full rounded-full', barTone)}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-[11px] tabular-nums text-ink-secondary">
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-secondary">
                      {fmt.formatInt(fh.filled)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-muted">
                      {fmt.formatInt(fh.blank)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-secondary">
                      {fmt.formatInt(fh.distinct)}
                    </td>
                    <td className="max-w-[240px] truncate px-4 py-2.5 text-ink-muted" title={fh.sample}>
                      {fh.sample || '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
