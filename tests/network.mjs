import assert from 'node:assert/strict'
import { createNetwork, networkReport, filterNetwork, indianState } from '../src/network-data.js'
const cols = [
  'Foreign Country',
  'Importer Names',
  'Exporter Names',
  'FOB in INR',
  'Bill No.',
  'Importer Address',
  'Exporter Address & state',
].map((name, key) => ({ name, key }))
const rows = [
  ['USA', 'Alpha', 'Atlas', '9007199254740993.01', 'a', 'Hill Road', '24: Gujarat - PIN-380001'],
  ['UK', 'ALPHA', 'Atlas', '0.02', 'b', 'Hill Street', 'Gujarat'],
  ['UK', 'Alpho', 'Atlas', '4', 'b', 'Lake', 'Punjab'],
  ['UK', 'To order', 'N/A', null, 'c', 'Hidden', 'Delhi Road'],
]
const index = createNetwork(rows, cols)
const root = networkReport(index)
assert.equal(root.stats.fob, '9007199254740997.03')
assert.equal(root.stats.unknown, 1)
assert.equal(root.items[0].stats.countries, 2)
assert.equal(networkReport(index, { search: 'Hill' }).items[0].reason, 'Address match')
assert.equal(networkReport(index, { search: 'Alpha' }).items[1].reason, 'Similar name')
assert.equal(networkReport(index, { search: 'Hidden' }).total, 0)
assert.equal(networkReport(index, { limit: 1 }, true).rows.length, 3)
const scope = { path: [root.items.slice(0, 2).map((g) => g.id)] }
assert.equal(networkReport(index, { scope }).profiles.length, 2)
assert.deepEqual(filterNetwork(rows, cols, scope), rows.slice(0, 3))
const states = { mode: 'states', path: [] }
for (const label of ['Gujarat', 'Atlas', 'USA', 'Alpha']) {
  const g = networkReport(index, { scope: states }).items[0]
  assert.equal(g.label, label)
  states.path.push([g.id])
}
assert.deepEqual(filterNetwork(rows, cols, states), rows.slice(0, 1))
assert.equal(indianState('Gujarat Road, Delhi'), null)
assert.equal(indianState('Punjab Road'), null)
assert.equal(indianState('East, Tamil Nadu 600 001'), 'Tamil Nadu')
assert.equal(indianState('DELHIWARE'), null)
assert.throws(() => filterNetwork(rows, cols, { path: [['bad']] }))
assert.equal(indianState('Plant; STATE: GUJARAT, District 1'), 'Gujarat')
assert.equal(indianState('Plant\n24: Gujarat - PIN-380001\nIndia'), 'Gujarat')
assert.equal(indianState('Plant, Goa, State: Kerala'), null)
assert.equal(indianState('State: Rajasthan; STATE: PUNJAB; India'), null)
assert.equal(indianState('Plant, Gujarat Road, Unit 2'), null)
assert.equal(indianState('Plant, Gujarat, STATE: Gujarat, Unit 2'), 'Gujarat')
console.log('Network tests passed')
