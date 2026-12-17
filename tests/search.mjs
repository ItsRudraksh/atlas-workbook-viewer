import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { filterRows, sortRows, facets } from '../src/search.js'

const smartColumns = [{ key: 'c0', name: 'Company', type: 'text' }]
const smartRows = [
  { _src: 0, _row: 1, c0: 'United States 29024300 Inc.' },
  { _src: 0, _row: 2, c0: 'United Slates 29024310 Inc.' },
]
const smartStatus = {}
assert.equal(
  filterRows(
    smartRows,
    smartColumns,
    { q: 'Untied States', mode: 'smart', selection: ['0:1'] },
    smartStatus,
  ).length,
  1,
)
assert.equal(smartStatus.approximate, true)
assert.deepEqual(filterRows(smartRows, smartColumns, { q: 'United States', mode: 'smart' }), [
  smartRows[0],
])
assert.equal(filterRows(smartRows, smartColumns, { q: '29024301', mode: 'smart' }).length, 0)
assert.equal(filterRows(smartRows, smartColumns, { q: '"Untied States"', mode: 'smart' }).length, 0)

const columns = [
  { key: 'c0', name: 'Name', type: 'text' },
  { key: 'c1', name: 'When', type: 'date' },
  { key: 'c2', name: 'Amount', type: 'number' },
]
const rows = [
  { _src: 1, _row: 2, c0: 'Alpha Widget', c1: '2026-01-02', c2: '185.00000000000000000' },
  { _src: 0, _row: 4, c0: 'Alpha Widget', c1: '2026-01-02', c2: '185' },
  { _src: 0, _row: 2, c0: 'Beta', c1: '2026-01-01T13:15:00', c2: '185.00000000000000001' },
  { _src: 0, _row: 3, c0: null, c1: null, c2: null },
  { _src: 0, _row: 5, c0: 'N/A', c1: '2026-02-03', c2: '9007199254740993' },
]
const ids = (arr) => arr.map((r) => `${r._src}:${r._row}`)
assert.deepEqual(ids(filterRows(rows, columns, { q: '"alpha widget" 185' })), ['1:2', '0:4'])
assert.equal(filterRows(rows, columns, { q: '185.0', mode: 'exact' }).length, 2)
assert.equal(filterRows(rows, columns, { q: 'Alhpa Widgte', mode: 'fuzzy' }).length, 2)
assert.equal(filterRows(rows, columns, { q: '^alpha', mode: 'regex', scope: 'c0' }).length, 2)
assert.equal(filterRows(rows, columns, { filters: [{ key: 'c0', op: 'placeholder' }] }).length, 1)
assert.equal(
  filterRows(rows, columns, { filters: [{ key: 'c0', op: 'excludes', v: 'Alpha' }] }).length,
  2,
)
assert.equal(filterRows(rows, columns, { filters: [{ key: 'c2', op: 'gt', v: '185' }] }).length, 2)
assert.equal(filterRows(rows, columns, { filters: [{ key: 'c2', op: 'in', v: ['185.0'] }] }).length, 2)
assert.equal(
  filterRows(rows, columns, { filters: [{ key: 'c1', op: 'eq', v: '2026-01-01' }] }).length,
  1,
)
assert.equal(
  filterRows(rows, columns, { filters: [{ key: 'c1', op: 'timestamp', v: '2026-01-01 13:15:00' }] })
    .length,
  1,
)
assert.equal(filterRows(rows, columns, { date: 'c1', start: '2026-01-01', end: '2026-01-02' }).length, 3)
assert.deepEqual(ids(filterRows(rows, columns, { dups: 'unique' })), ['0:4', '0:2', '0:3', '0:5'])
assert.deepEqual(ids(filterRows(rows, columns, { dups: 'repeated' })), ['1:2', '0:4'])
assert.deepEqual(ids(filterRows(rows, columns, { selection: ['0:2'] })), ['0:2'])
assert.deepEqual(ids(sortRows(rows, columns, { sort: 'c2' })), ['0:4', '1:2', '0:2', '0:5', '0:3'])
assert.deepEqual(ids(sortRows(rows, columns, { sort: [{ key: 'c0', desc: true }, 'c2'] })), [
  '0:5',
  '0:2',
  '0:4',
  '1:2',
  '0:3',
])
assert.deepEqual(ids(rows), ['1:2', '0:4', '0:2', '0:3', '0:5'])
assert.deepEqual(
  facets(rows, columns, { field: 'c2' }).rows.map((r) => r[1]),
  [2, 1, 1],
)
assert.deepEqual(facets(rows, columns, { field: 'c1', needle: '01-01' }), {
  rows: [['2026-01-01', 1]],
  more: false,
})
for (const p of [
  { q: 'a', mode: 'elastic' },
  { q: '[', mode: 'regex' },
  { q: '(a)\\1', mode: 'regex' },
  { q: '"abc' },
  { q: '?!!!', mode: 'fuzzy' },
  { scope: 'absent' },
  { filters: [{ key: 'c2', op: 'eq', v: 'NaN' }] },
  { filters: [{ key: 'c2', op: 'between', v: '4', b: '3' }] },
  { filters: [{ key: 'c1', op: 'eq', v: '2026-02-30' }] },
  { filters: [{ key: 'c2', op: 'in', v: [] }] },
])
  assert.throws(() => filterRows(rows, columns, p), JSON.stringify(p))
assert.equal(
  facets(
    Array.from({ length: 101 }, (_, i) => ({ c0: String(i) })),
    columns,
    { field: 'c0' },
  ).more,
  true,
)

const big = Array.from({ length: 48400 }, (_, i) => ({
  _src: 0,
  _row: i + 2,
  c0: `Exporter ${i % 100} / Alpha widgets international distribution ${i}`,
  c1: '2026-01-01',
  c2: String(i) + '.00000000000000000',
}))
for (const p of [
  { q: 'alpha distribution' },
  { q: 'alhpa distributoin', mode: 'fuzzy' },
  { q: 'alpha.*distribution', mode: 'regex' },
]) {
  const t = performance.now()
  assert.equal(filterRows(big, columns, p).length, 48400)
  console.log(`${p.mode || 'all'}: ${(performance.now() - t).toFixed(0)} ms / 48,400 rows`)
}
console.log('Search contract checks passed')
