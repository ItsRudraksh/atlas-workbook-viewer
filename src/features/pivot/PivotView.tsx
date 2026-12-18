import { ArrowDown, ArrowUp, Download, LayoutGrid } from 'lucide-react'
import { useAtlasStore } from '@/store'
import { usePivotQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import type { PivotSpec, TimeGrain } from '@/types/atlas'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/EmptyState'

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

const NONE_DIM = '__none__'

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

  const handleSecondaryChange = (val: string) => {
    if (!val || val === NONE_DIM || val === primaryDim) {
      setPivotSpec({ groupBy: [primaryDim] })
    } else {
      setPivotSpec({ groupBy: [primaryDim, val as PivotDim] })
    }
  }

  const grainLabel = GRAIN_OPTIONS.find((g) => g.value === pivotSpec.grain)?.label ?? pivotSpec.grain
  const sortLabel = SORT_OPTIONS.find((s) => s.value === pivotSpec.sortBy)?.label ?? pivotSpec.sortBy

  return (
    <div className="flex flex-col gap-4">
      {/* Pivot Builder Controls */}
      <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Group By (Primary)</label>
            <Select
              value={primaryDim}
              onValueChange={(val) => {
                if (val) handlePrimaryChange(val as PivotDim)
              }}
            >
              <SelectTrigger className="w-44 text-xs" aria-label="Primary group by dimension">
                <SelectValue>{labelForDim(primaryDim)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {DIMENSION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Then By (Optional)</label>
            <Select
              value={secondaryDim || NONE_DIM}
              onValueChange={(val) => {
                if (val !== null) handleSecondaryChange(val)
              }}
            >
              <SelectTrigger className="w-44 text-xs" aria-label="Secondary group by dimension">
                <SelectValue>
                  {secondaryDim ? labelForDim(secondaryDim) : 'None (1-level)'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_DIM}>None (1-level)</SelectItem>
                {DIMENSION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Time Grain</label>
            <Select
              value={pivotSpec.grain}
              onValueChange={(val) => {
                if (val) setPivotSpec({ grain: val as TimeGrain })
              }}
            >
              <SelectTrigger className="w-32 text-xs" aria-label="Time grain">
                <SelectValue>{grainLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {GRAIN_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-ink-muted">Sort By</label>
            <div className="flex items-center gap-1.5">
              <Select
                value={pivotSpec.sortBy}
                onValueChange={(val) => {
                  if (val) setPivotSpec({ sortBy: val as PivotSpec['sortBy'] })
                }}
              >
                <SelectTrigger className="w-36 text-xs" aria-label="Sort pivot by">
                  <SelectValue>{sortLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
              variant="default"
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
          <Table className="min-w-[760px] text-xs">
            <TableHeader className="bg-surface-subtle/80">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  {labelForDim(primaryDim)}
                </TableHead>
                {secondaryDim && (
                  <TableHead className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    {labelForDim(secondaryDim)}
                  </TableHead>
                )}
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Shipments
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Quantity (kg)
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Total INR
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Total USD
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Avg Rate ({currencyMode})
                </TableHead>
                <TableHead className="px-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  USD Rate Range
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row, idx) => (
                <TableRow key={`${row.keys.join('|')}-${idx}`}>
                  <TableCell
                    className="max-w-[260px] truncate px-3.5 font-medium text-ink"
                    title={row.keys[0]}
                  >
                    {row.keys[0] || '—'}
                  </TableCell>
                  {secondaryDim && (
                    <TableCell
                      className="max-w-[240px] truncate px-3.5 text-ink-secondary"
                      title={row.keys[1]}
                    >
                      {row.keys[1] || '—'}
                    </TableCell>
                  )}
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInt(row.rows)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right font-semibold tabular-nums text-ink">
                    {fmt.formatQtyKg(row.totalKg)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatInr(row.totalInr)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {fmt.formatUsd(row.totalUsd)}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-secondary">
                    {currencyMode === 'INR'
                      ? row.avgRateInr != null
                        ? fmt.formatRateInr(row.avgRateInr)
                        : '—'
                      : row.avgRateUsd != null
                        ? fmt.formatRateUsd(row.avgRateUsd)
                        : '—'}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular-nums text-ink-muted">
                    {row.minRateUsd != null && row.maxRateUsd != null
                      ? `${fmt.formatRateUsd(row.minRateUsd)} – ${fmt.formatRateUsd(row.maxRateUsd)}`
                      : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}
