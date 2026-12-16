import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summary, breakdown, profile } from '../src/metrics.js'

const { columns, records, queries } = JSON.parse(
  readFileSync(new URL('./metrics.fixture.json', import.meta.url), 'utf8'),
)

function match(actual, expected, path) {
  if (
    typeof expected === 'number' &&
    typeof actual === 'number' &&
    (!Number.isSafeInteger(expected) || !Number.isSafeInteger(actual))
  ) {
    const tolerance = Number.EPSILON * 128 * Math.max(Math.abs(expected), Math.abs(actual), 1)
    assert.ok(Math.abs(actual - expected) <= tolerance, `${path} expected ${expected}, got ${actual}`)
    return
  }
  if (expected && typeof expected === 'object') {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path)
    for (const key of Object.keys(expected)) match(actual[key], expected[key], `${path}.${key}`)
    return
  }
  assert.strictEqual(actual, expected, path)
}

for (const [index, [name, spec, expect]] of queries.entries()) {
  const data = name.startsWith('empty') ? [] : records
  const answer = name.toLowerCase().endsWith('summary')
    ? summary(data, columns, spec)
    : name.toLowerCase().endsWith('profile')
      ? profile(data, columns)
      : breakdown(data, columns, spec, name === 'export')
  match(answer, expect, `${index}.${name}`)
}

assert.throws(
  () => breakdown(records, columns, { groups: [{ key: 'c0' }], metrics: [{ agg: 'sum', key: 'c7' }] }),
  /uses multiple values of Currency/,
)
console.log(`${queries.length} DuckDB parity checks passed`)
