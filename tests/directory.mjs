import assert from 'node:assert/strict'
import { createDirectory, directoryReport, filterDirectory } from '../src/directory-data.js'
const columns = [
  'Foreign Country',
  'Importer Names',
  'Exporter Names',
  'FOB in INR',
  'Bill No.',
  'Unit Quantity',
  'Quantity',
].map((name, i) => ({ name, key: `x${i}` }))
const row = (c, b, s, f, bill, u = 'KG', q = '1') =>
  Object.fromEntries([c, b, s, f, bill, u, q].map((v, i) => [`x${i}`, v]))
const rows = [
  row('US', 'Acme', 'Maker', '9007199254740993.01', '1'),
  row(' us ', ' ACME ', 'maker', '0.02', '1'),
  row('UK', 'Acme', 'Maker', '4', '2'),
  row('US', 'TO-THE-ORDER OF BANK', 'N/A', '3', '3'),
  row('US', '1234', 'Other', null, '4'),
]
const index = createDirectory(rows, columns)
const root = directoryReport(index)
assert.equal(root.stats.fob, '9007199254741000.03')
assert.equal(root.stats.buyers, 2)
assert.equal(root.stats.suppliers, 2)
assert.equal(root.stats.withheld, 1)
assert.equal(root.stats.unidentified, 1)
assert.equal(root.stats.bills, 4)
const country = root.items.find((i) => i.label === 'US').id
const buyer = directoryReport(index, { path: [country] }).items.find((i) => i.type === 'known').id
const supplier = directoryReport(index, { path: [country, buyer] }).items[0].id
const path = [country, buyer, supplier]
assert.equal(filterDirectory(rows, columns, path).length, 2)
assert.equal(directoryReport(index, { path }).details.quantities[0].quantity, '2')
assert.equal(directoryReport(index, { search: 'zzzz' }).total, 0)
assert.equal(directoryReport(index, { limit: 1 }, true).items.length, 2)
assert.throws(() => createDirectory([], []), /requires workbook fields/)
assert.throws(() => filterDirectory(rows, columns, ['invalid']), /Invalid/)
assert.equal(directoryReport(createDirectory([], columns)).stats.fob, null)
console.log('Synthetic directory tests passed')

assert.equal(directoryReport(index, { path: [country], search: 'Acne' }).approximate, true)
assert.equal(directoryReport(index, { path: [country], search: 'Acme' }).approximate, false)
assert.equal(directoryReport(index, { path: [country], search: 'zz' }).approximate, false)
const orderly = createDirectory([row('US', 'To Orderly Foods', 'Maker', '0.01', '1')], columns)
assert.equal(directoryReport(orderly).stats.withheld, 0)
assert.equal(directoryReport(orderly).stats.fob, '0.01')
assert.equal(
  filterDirectory(rows, columns, [root.items.find((i) => i.label === 'UK').id, buyer, supplier]).length,
  1,
)
const metricColumns = [
  ...columns,
  ...['Unit Rate in INR', 'HS Code', 'Shipping Bill Date'].map((name, i) => ({ name, key: `m${i}` })),
]
const metricRows = [
  { ...row('US', 'A', 'S', '1', 'a', 'KG', '0.1'), m0: '10.01', m1: '0101', m2: '2026-12-14' },
  { ...row('US', 'A', 'S', '1', 'b', 'KG', '0.2'), m0: '20.02', m1: '0101', m2: '2026-12-20' },
  { ...row('US', 'A', 'S', '1', 'c', 'KG', '0'), m0: '999', m1: '0101', m2: '2027-01-01' },
  { ...row('US', 'A', 'S', '1', 'd', 'PCS', '3'), m0: '1', m1: '0101', m2: '2027-01-01' },
]
const metricIndex = createDirectory(metricRows, metricColumns)
assert.equal(directoryReport(metricIndex).stats.rates, null)
const metricReport = directoryReport(metricIndex, { unit: 'KG', hs: '0101', grain: 'week' })
assert.deepEqual(metricReport.stats.quantities, [{ unit: 'KG', quantity: '0.3', rows: 3 }])
assert.equal(metricReport.stats.rates.min, '10.01')
assert.equal(metricReport.stats.rates.max, '20.02')
assert.equal(metricReport.stats.rates.excluded, 1)
assert.equal(metricReport.periods[0].start, '2026-12-14')
assert.equal(metricReport.periods[0].end, '2026-12-20')
assert.equal(metricReport.options.units.length, 2)
assert.equal(
  filterDirectory(metricRows, metricColumns, [], {
    unit: 'KG',
    period: { start: '2026-12-14', end: '2026-12-20' },
  }).length,
  2,
)
assert.equal(directoryReport(metricIndex, { grain: 'month' }).periods.length, 2)
assert.equal(directoryReport(metricIndex, { grain: 'year' }).periods.length, 2)
const allBuyerPath = [country, '1:all:']
const allSuppliers = directoryReport(index, { path: allBuyerPath })
assert.equal(allSuppliers.stats.rows, 4)
assert.equal(allSuppliers.trail[1].label, 'All buyers')
assert.equal(allSuppliers.items.find((x) => x.label === 'Maker').stats.rows, 2)
const allSupplierPath = [...allBuyerPath, allSuppliers.items.find((x) => x.label === 'Maker').id]
assert.equal(filterDirectory(rows, columns, allSupplierPath).length, 2)
assert.equal(directoryReport(index, { path: allSupplierPath }).details.quantities[0].quantity, '2')
