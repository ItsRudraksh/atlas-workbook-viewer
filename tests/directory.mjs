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
