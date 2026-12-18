import * as React from 'react'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  SlidersHorizontal,
  Table2,
} from 'lucide-react'
import { useAtlasStore } from '@/store'
import { useExplorerQuery } from '@/hooks/useWorkerQuery'
import { useFormatters } from '@/hooks/useFormatters'
import { cn } from '@/lib/format'
import type { CanonicalTradeRow, MaterialClass } from '@/types/atlas'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { EmptyState } from '@/components/ui/EmptyState'

const MATERIAL_BADGE: Record<
  MaterialClass,
  { label: string; variant: 'secondary' | 'outline'; className?: string }
> = {
  API: { label: 'API', variant: 'secondary', className: 'bg-brand-soft text-brand-text' },
  INTERMEDIATE: { label: 'Intermediate', variant: 'secondary' },
  IMPURITY_STD: {
    label: 'Impurity/Std',
    variant: 'secondary',
    className: 'bg-warning-soft text-warning',
  },
  SAMPLE_FOC: { label: 'Sample/FOC', variant: 'outline' },
  UNKNOWN: { label: 'Unknown', variant: 'outline' },
}

export function ExplorerView() {
  const { data, loading, error } = useExplorerQuery()
  const visibleColumns = useAtlasStore((s) => s.visibleColumns)
  const explorerSort = useAtlasStore((s) => s.explorerSort)
  const setExplorerSort = useAtlasStore((s) => s.setExplorerSort)
  const explorerPage = useAtlasStore((s) => s.explorerPage)
  const setExplorerPage = useAtlasStore((s) => s.setExplorerPage)
  const setSelectedRowId = useAtlasStore((s) => s.setSelectedRowId)
  const setDrawer = useAtlasStore((s) => s.setDrawer)
  const currencyMode = useAtlasStore((s) => s.currencyMode)

  const fmt = useFormatters()
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null)

  const rows = data?.rows ?? []
  const totalRows = data?.totalRows ?? 0
  const pageSize = data?.limit || 100
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))

  const allColumnDefs = React.useMemo<Record<string, ColumnDef<CanonicalTradeRow>>>(
    () => ({
      productDesc: {
        id: 'productDesc',
        accessorKey: 'productDesc',
        header: 'Product Description',
        size: 260,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-ink" title={row.original.productDesc}>
              {row.original.productDesc || '—'}
            </div>
          </div>
        ),
      },
      direction: {
        id: 'direction',
        accessorKey: 'direction',
        header: 'Dir',
        size: 84,
        cell: ({ row }) => (
          <Badge
            variant="secondary"
            className={
              row.original.direction === 'EXPORT'
                ? 'bg-brand-soft text-brand-text'
                : 'bg-success-soft text-success'
            }
          >
            {row.original.direction}
          </Badge>
        ),
      },
      materialClass: {
        id: 'materialClass',
        accessorKey: 'materialClass',
        header: 'Class',
        size: 110,
        cell: ({ row }) => {
          const meta = MATERIAL_BADGE[row.original.materialClass] ?? MATERIAL_BADGE.UNKNOWN
          return (
            <Badge variant={meta.variant} className={meta.className}>
              {meta.label}
            </Badge>
          )
        },
      },
      date: {
        id: 'date',
        accessorKey: 'date',
        header: 'Date',
        size: 104,
        cell: ({ row }) => (
          <span className="tabular-nums text-ink-secondary">
            {fmt.formatDate(row.original.date)}
          </span>
        ),
      },
      indianParty: {
        id: 'indianParty',
        accessorKey: 'indianParty',
        header: 'Indian Party',
        size: 220,
        cell: ({ row }) => (
          <span className="block truncate text-ink" title={row.original.indianParty}>
            {row.original.indianParty || '—'}
          </span>
        ),
      },
      foreignParty: {
        id: 'foreignParty',
        accessorKey: 'foreignParty',
        header: 'Foreign Party',
        size: 220,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-1.5">
            {row.original.isBuyerWithheld && (
              <Badge variant="secondary" className="bg-warning-soft text-warning">
                Withheld
              </Badge>
            )}
            <span className="truncate text-ink" title={row.original.foreignParty}>
              {row.original.foreignParty || '—'}
            </span>
          </div>
        ),
      },
      partnerCountry: {
        id: 'partnerCountry',
        accessorKey: 'partnerCountry',
        header: 'Partner Country',
        size: 155,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-1.5">
            <CountryFlag country={row.original.partnerCountry} />
            <span className="truncate text-ink">{row.original.partnerCountry || '—'}</span>
          </div>
        ),
      },
      qtyKg: {
        id: 'qtyKg',
        accessorKey: 'qtyKg',
        header: 'Qty (kg)',
        size: 112,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums text-ink">
            {row.original.qtyKg != null ? fmt.formatQtyKg(row.original.qtyKg) : '—'}
          </span>
        ),
      },
      quantity: {
        id: 'quantity',
        accessorKey: 'quantity',
        header: 'Raw Qty & Unit',
        size: 120,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-ink-secondary">
            {row.original.quantity != null
              ? fmt.formatQty(row.original.quantity, row.original.unit)
              : '—'}
          </span>
        ),
      },
      unit: {
        id: 'unit',
        accessorKey: 'unit',
        header: 'Raw Unit',
        size: 95,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-ink-secondary">
            {row.original.quantity != null
              ? fmt.formatQty(row.original.quantity, row.original.unit)
              : row.original.unit || '—'}
          </span>
        ),
      },
      unitRateInr: {
        id: 'unitRateInr',
        accessorKey: 'unitRateInr',
        header: 'Rate (INR)',
        size: 118,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-ink-secondary">
            {row.original.unitRateInr != null ? fmt.formatRateInr(row.original.unitRateInr) : '—'}
          </span>
        ),
      },
      unitRateUsd: {
        id: 'unitRateUsd',
        accessorKey: 'unitRateUsd',
        header: 'Rate (USD)',
        size: 112,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-ink-secondary">
            {row.original.unitRateUsd != null ? fmt.formatRateUsd(row.original.unitRateUsd) : '—'}
          </span>
        ),
      },
      totalValueInr: {
        id: 'totalValueInr',
        accessorKey: 'totalValueInr',
        header: 'Total INR',
        size: 132,
        cell: ({ row }) => (
          <span
            className={cn(
              'block text-right tabular-nums',
              currencyMode !== 'USD' ? 'font-semibold text-ink' : 'text-ink-secondary',
            )}
          >
            {row.original.totalValueInr != null ? fmt.formatInr(row.original.totalValueInr) : '—'}
          </span>
        ),
      },
      totalValueUsd: {
        id: 'totalValueUsd',
        accessorKey: 'totalValueUsd',
        header: 'Total USD',
        size: 126,
        cell: ({ row }) => (
          <span
            className={cn(
              'block text-right tabular-nums',
              currencyMode !== 'INR' ? 'font-semibold text-ink' : 'text-ink-secondary',
            )}
          >
            {row.original.totalValueUsd != null ? fmt.formatUsd(row.original.totalValueUsd) : '—'}
          </span>
        ),
      },
      hsCode: {
        id: 'hsCode',
        accessorKey: 'hsCode',
        header: 'HS Code',
        size: 105,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
            {row.original.hsCode || '—'}
          </span>
        ),
      },
      billNo: {
        id: 'billNo',
        accessorKey: 'billNo',
        header: 'Bill No.',
        size: 118,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {row.original.billNo || '—'}
          </span>
        ),
      },
      indianState: {
        id: 'indianState',
        accessorKey: 'indianState',
        header: 'Indian State',
        size: 135,
        cell: ({ row }) => (
          <span className="truncate text-ink-secondary">{row.original.indianState || '—'}</span>
        ),
      },
      indianPort: {
        id: 'indianPort',
        accessorKey: 'indianPort',
        header: 'Indian Port',
        size: 145,
        cell: ({ row }) => (
          <span className="truncate text-ink-secondary">{row.original.indianPort || '—'}</span>
        ),
      },
      mode: {
        id: 'mode',
        accessorKey: 'mode',
        header: 'Mode',
        size: 90,
        cell: ({ row }) => (
          <span className="text-ink-secondary">{row.original.mode || '—'}</span>
        ),
      },
      chapter: {
        id: 'chapter',
        accessorKey: 'chapter',
        header: 'Ch.',
        size: 64,
        cell: ({ row }) => (
          <span className="tabular-nums text-ink-secondary">{row.original.chapter}</span>
        ),
      },
      invoiceCurrency: {
        id: 'invoiceCurrency',
        accessorKey: 'invoiceCurrency',
        header: 'Curr.',
        size: 72,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-ink-secondary">
            {row.original.invoiceCurrency || 'N/A'}
          </span>
        ),
      },
    }),
    [currencyMode, fmt],
  )

  const columns = React.useMemo<ColumnDef<CanonicalTradeRow>[]>(() => {
    const activeCols =
      visibleColumns.length > 0
        ? visibleColumns
        : ([
            'productDesc',
            'direction',
            'materialClass',
            'date',
            'indianParty',
            'foreignParty',
            'partnerCountry',
            'qtyKg',
            'quantity',
            'unitRateInr',
            'unitRateUsd',
            'totalValueInr',
            'totalValueUsd',
            'hsCode',
            'billNo',
          ] as (keyof CanonicalTradeRow)[])

    return activeCols
      .map((colKey) => allColumnDefs[colKey])
      .filter((col): col is ColumnDef<CanonicalTradeRow> => Boolean(col))
  }, [allColumnDefs, visibleColumns])

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  const tableRows = table.getRowModel().rows

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 44,
    overscan: 12,
  })

  const virtualRows = rowVirtualizer.getVirtualItems()
  const totalHeight = rowVirtualizer.getTotalSize()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom =
    virtualRows.length > 0 ? totalHeight - virtualRows[virtualRows.length - 1].end : 0

  const handleSort = (colId: string) => {
    const field = colId as keyof CanonicalTradeRow
    if (explorerSort.field === field) {
      setExplorerSort(field, !explorerSort.desc)
    } else {
      setExplorerSort(field, true)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink tabular-nums">
            {fmt.formatInt(totalRows)} shipments
          </span>
          {data?.stats && (
            <>
              <span className="text-border-strong">•</span>
              <span className="font-medium text-ink-secondary tabular-nums">
                {fmt.formatQtyKg(data.stats.totalKg)}
              </span>
              <span className="text-border-strong">•</span>
              <span className="text-ink-secondary tabular-nums">
                {currencyMode === 'USD'
                  ? fmt.formatUsd(data.stats.totalUsd)
                  : fmt.formatInr(data.stats.totalInr)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => setDrawer('filters')}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </Button>
          <Button variant="outline" size="xs" onClick={() => setDrawer('columns')}>
            <Columns3 className="h-3.5 w-3.5" />
            Columns
          </Button>
          <Button variant="outline" size="xs" onClick={() => setDrawer('export')}>
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          Failed to load rows: {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {loading && rows.length === 0 ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Table2 className="h-5 w-5" />}
              title="No shipments in current scope"
              description="Clear or relax filters to inspect trade records in the Explorer grid."
            />
          </div>
        ) : (
          <div ref={scrollContainerRef} className="max-h-[64vh] w-full overflow-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-surface-subtle/95 backdrop-blur-xs">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="border-b border-border">
                    {hg.headers.map((header) => {
                      const colId = header.column.id
                      const isSorted = explorerSort.field === colId
                      const isNumeric = [
                        'qtyKg',
                        'quantity',
                        'unit',
                        'unitRateInr',
                        'unitRateUsd',
                        'totalValueInr',
                        'totalValueUsd',
                      ].includes(colId)

                      return (
                        <th
                          key={header.id}
                          style={{ width: header.getSize() }}
                          className={cn(
                            'select-none whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted',
                            isNumeric && 'text-right',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(colId)}
                            className={cn(
                              'inline-flex cursor-pointer items-center gap-1 hover:text-ink',
                              isNumeric && 'flex-row-reverse',
                            )}
                          >
                            <span>
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </span>
                            {isSorted ? (
                              explorerSort.desc ? (
                                <ArrowDown className="h-3 w-3 shrink-0 text-brand-text" />
                              ) : (
                                <ArrowUp className="h-3 w-3 shrink-0 text-brand-text" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-40" />
                            )}
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>

              <tbody>
                {paddingTop > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: `${paddingTop}px` }} />
                  </tr>
                )}
                {virtualRows.map((vRow) => {
                  const row = tableRows[vRow.index]
                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        setSelectedRowId(row.original.id)
                        setDrawer('row')
                      }}
                      className="h-11 cursor-pointer border-b border-border/60 atlas-transition hover:bg-brand-soft/35"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          style={{ maxWidth: cell.column.getSize() }}
                          className="truncate px-3 py-2 align-middle"
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  )
                })}
                {paddingBottom > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: `${paddingBottom}px` }} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-subtle/50 px-3.5 py-2.5 text-xs">
          <div className="text-ink-muted tabular-nums">
            Showing{' '}
            <strong className="font-medium text-ink">
              {totalRows === 0 ? 0 : explorerPage * pageSize + 1}
            </strong>
            –
            <strong className="font-medium text-ink">
              {Math.min((explorerPage + 1) * pageSize, totalRows)}
            </strong>{' '}
            of <strong className="font-medium text-ink">{fmt.formatInt(totalRows)}</strong>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              disabled={explorerPage <= 0}
              onClick={() => setExplorerPage(Math.max(0, explorerPage - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <span className="px-2 text-ink-secondary tabular-nums">
              Page {explorerPage + 1} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="xs"
              disabled={explorerPage + 1 >= totalPages}
              onClick={() => setExplorerPage(Math.min(totalPages - 1, explorerPage + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
