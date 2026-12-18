import { ArrowDown, ArrowUp, Download, LayoutGrid } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { usePivotQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import type { PivotSpec, TimeGrain } from '@/types/atlas'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'

type PivotDim = PivotSpec['groupBy'][number]

const DIMENSION_OPTIONS: { value: PivotDim; label: string }[] = [
  { value: 'partnerCountry', label: 'Partner Country' },
  { value: 'indianParty', label: 'Indian Party' },
  { value: 'foreignParty', label: 'Foreign Party' },
  { value: 'productDesc', label: 'Product Description' },
  { value: 'hsCode', label: 'HS Code' },
  { value: 'indianState', label: 'Indian State' },
  { value: 'mode', label: 'Mode' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'direction', label: 'Direction' },
  { value: 'chapter', label: 'Chapter' },
  { value: 'materialClass', label: 'Material Class' },
]

const SECONDARY_DIM_OPTIONS: { value: '' | PivotDim; label: string }[] = [
  { value: '', label: 'None (1-level)' },
  ...DIMENSION_OPTIONS,
]

const GRAIN_OPTIONS: { value: TimeGrain; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
  { value: 'fy', label: 'Indian FY' },
]

const SORT_OPTIONS: { value: PivotSpec['sortBy']; label: string }[] = [
  { value: 'totalKg', label: 'Quantity (kg)' },
  { value: 'totalInr', label: 'INR Value' },
  { value: 'totalUsd', label: 'USD Value' },
  { value: 'rows', label: 'Shipments' },
]

function labelForDim(dim: PivotDim): string {
  return DIMENSION_OPTIONS.find((d) => d.value === dim)?.label ?? dim
}

export function PivotView() {
  const pivotSpec = useAtlasStore((s) => s.pivotSpec)
  const setPivotSpec = useAtlasStore((s) => s.setPivotSpec)
  const exportPivotCsv = useAtlasStore((s) => s.exportPivotCsv)
  const exporting = useAtlasStore((s) => s.exporting)
  const currencyMode = useAtlasStore((s) => s.currencyMode)

  const { data, loading, error } = usePivotQuery()
  const fmt = useFormatters()

  const primaryDim: PivotDim = pivotSpec.groupBy[0] ?? 'partnerCountry'
  const secondaryDim: '' | PivotDim = pivotSpec.groupBy[1] ?? ''

  const handlePrimaryChange = (val: PivotDim) => {
    const next: PivotDim[] = secondaryDim && secondaryDim !== val ? [val, secondaryDim] : [val]
    setPivotSpec({ groupBy: next })
  }

  const handleSecondaryChange = (val: '' | PivotDim) => {
    if (!val || val === primaryDim) {
      setPivotSpec({ groupBy: [primaryDim] })
    } else {
      setPivotSpec({ groupBy: [primaryDim, val] })
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Pivot Builder Controls */}
      <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Group By (Primary)</label>
            <Select
              aria-label="Primary group by dimension"
              value={primaryDim}
              onChange={(e) => handlePrimaryChange(e.target.value as PivotDim)}
              options={DIMENSION_OPTIONS}
              wrapperClassName="w-44"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Then By (Optional)</label>
            <Select
              aria-label="Secondary group by dimension"
              value={secondaryDim}
              onChange={(e) => handleSecondaryChange(e.target.value as '' | PivotDim)}
              options={SECONDARY_DIM_OPTIONS}
              wrapperClassName="w-44"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Time Grain</label>
            <Select
              aria-label="Time grain"
              value={pivotSpec.grain}
              onChange={(e) => setPivotSpec({ grain: e.target.value as TimeGrain })}
              options={GRAIN_OPTIONS}
              wrapperClassName="w-32"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Sort By</label>
            <div className="flex items-center gap-1.5">
              <Select
                aria-label="Sort pivot by"
                value={pivotSpec.sortBy}
                onChange={(e) => setPivotSpec({ sortBy: e.target.value as PivotSpec['sortBy'] })}
                options={SORT_OPTIONS}
                wrapperClassName="w-36"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label={pivotSpec.desc ? 'Sort descending' : 'Sort ascending'}
                title={pivotSpec.desc ? 'Descending' : 'Ascending'}
                onClick={() => setPivotSpec({ desc: !pivotSpec.desc })}
              >
                {pivotSpec.desc ? (
                  <ArrowDown className="h-3.5 w-3.5" />
                ) : (
                  <ArrowUp className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {data && (
              <span className="text-xs text-ink-muted tabular-nums">
                {fmt.formatInt(data.totalGroups)} groups
              </span>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={exporting || !data || data.rows.length === 0}
              onClick={() => void exportPivotCsv()}
            >
              <Download className="h-3.5 w-3.5" />
              Export Pivot CSV
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          Pivot query error: {error}
        </div>
      )}

      {/* Pivot Results Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {loading && !data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<LayoutGrid className="h-5 w-5" />}
              title="No pivot results"
              description="Adjust your active filters or choose different grouping dimensions."
            />
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="border-b border-border bg-surface-subtle/80">
                <tr>
                  <th className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    {labelForDim(primaryDim)}
                  </th>
                  {secondaryDim && (
                    <th className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      {labelForDim(secondaryDim)}
                    </th>
                  )}
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Shipments
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Quantity (kg)
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Total INR
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Total USD
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Avg Rate ({currencyMode})
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    USD Rate Range
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, idx) => (
                  <tr
                    key={`${row.keys.join('|')}-${idx}`}
                    className="border-b border-border/60 atlas-transition hover:bg-surface-subtle/45"
                  >
                    <td className="max-w-[260px] truncate px-3.5 py-2.5 font-medium text-ink" title={row.keys[0]}>
                      {row.keys[0] || '—'}
                    </td>
                    {secondaryDim && (
                      <td className="max-w-[240px] truncate px-3.5 py-2.5 text-ink-secondary" title={row.keys[1]}>
                        {row.keys[1] || '—'}
                      </td>
                    )}
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-ink-secondary">
                      {fmt.formatInt(row.rows)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-ink">
                      {fmt.formatQtyKg(row.totalKg)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-ink-secondary">
                      {fmt.formatInr(row.totalInr)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-ink-secondary">
                      {fmt.formatUsd(row.totalUsd)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-ink-secondary">
                      {currencyMode === 'INR'
                        ? row.avgRateInr != null
                          ? fmt.formatRateInr(row.avgRateInr)
                          : '—'
                        : row.avgRateUsd != null
                          ? fmt.formatRateUsd(row.avgRateUsd)
                          : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-ink-muted">
                      {row.minRateUsd != null && row.maxRateUsd != null
                        ? `${fmt.formatRateUsd(row.minRateUsd)} – ${fmt.formatRateUsd(row.maxRateUsd)}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
