import assert from 'node:assert/strict'
import { parseTradeQuestion as parse } from '../src/trade-question.js'

assert.deepEqual(parse('Who supplied to the US in February?', { year: 2026 }).intent, {
  country: 'United States',
  start: '2026-02-01',
  end: '2026-02-28',
  topic: 'suppliers',
  mode: 'trade',
})
assert.deepEqual(
  parse('Show prices for HS 29024300 to China in February by week', { year: 2024 }).intent,
  {
    hs: '29024300',
    start: '2024-02-01',
    end: '2024-02-29',
    grain: 'week',
    country: 'China',
    pricing: true,
    topic: 'prices',
    mode: 'trade',
  },
)
assert.match(
  parse('Show prices for HS 29024300 to China in February by week').guidance,
  /one HS code and one source unit/,
)
assert.deepEqual(parse('Show prices for HS 29024300 to China in February in KGS by week').intent, {
  hs: '29024300',
  start: '2026-02-01',
  end: '2026-02-28',
  grain: 'week',
  unit: 'KGS',
  country: 'China',
  pricing: true,
  topic: 'prices',
  mode: 'trade',
})
assert.equal(parse('Show prices for HS 29024300 per kilogram').intent.unit, 'KGS')
assert.equal(parse('Show prices for HS 29024300 in GMS').intent.unit, 'GMS')
assert.equal(parse('Show prices for HS 29024300 in litres').intent.unit, 'LTR')
assert.deepEqual(parse('Show companies in Gujarat').intent, { mode: 'states', state: 'Gujarat' })
assert.deepEqual(parse('Find company XYZ').intent, { mode: 'companies', company: 'XYZ' })
assert.deepEqual(parse('Find company In Time Logistics').intent, {
  mode: 'companies',
  company: 'In Time Logistics',
})
assert.equal(parse('Find company XYZ in Gujarat').intent, null)
assert.deepEqual(parse('Show quantities to China').intent, {
  country: 'China',
  topic: 'quantities',
  mode: 'trade',
})
for (const q of [
  'Show prices in Q1',
  'Compare China and US',
  'Who supplied to Mars?',
  'Show quantities by day',
]) {
  assert.equal(parse(q).intent, null, q)
  assert.ok(parse(q).guidance, q)
}
console.log('Question shortcuts passed')
