import { filterRows } from './search.js'
import Decimal from 'decimal.js'
const D = Decimal.clone({ precision: 80 })
const clean = (v) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
const norm = (v) => clean(v).toUpperCase()
const unknown = (v) =>
  !norm(v) ||
  /^(?:N\/?A|#N\/A|NULL|NONE|NIL|UNKNOWN|NOT AVAILABLE|NOT APPLICABLE|UNIDENTIFIED|[-.]+|[\d\s.,]+)$/.test(
    norm(v),
  )
function party(value, depth) {
  const label = clean(value),
    key = norm(value)
  const type =
    depth === 1 && /^(?:M\s*\/\s*S\.?\s*)?TO[\s-]+(?:THE[\s-]+)?ORDER\b/.test(key)
      ? 'withheld'
      : unknown(value)
        ? 'unknown'
        : 'known'
  return {
    id: `${depth}:${type}:${type === 'known' ? encodeURIComponent(key) : ''}`,
    label: type === 'known' ? label : type === 'withheld' ? 'To order (buyer withheld)' : 'Unidentified',
    type,
  }
}
function number(v) {
  const s = clean(v)
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null
  try {
    const n = new D(s)
    return n.isFinite() ? n : null
  } catch {
    return null
  }
}
function schema(columns) {
  const names = [
    'Foreign Country',
    'Importer Names',
    'Exporter Names',
    'FOB in INR',
    'Bill No.',
    'Importer Address',
    'Exporter Address & state',
    'Unit Quantity',
    'Quantity',
    'Unit Rate in INR',
    'HS Code',
    'Shipping Bill Date',
  ]
  const keys = names.map((name) => columns.find((c) => norm(c.name) === norm(name))?.key)
  const missing = names.slice(0, 5).filter((_, i) => keys[i] == null)
  if (missing.length) throw new Error(`Trade directory requires workbook fields: ${missing.join(', ')}.`)
  return keys
}
function valid(path) {
  if (
    !Array.isArray(path) ||
    path.length > 3 ||
    path.some(
      (p, i) =>
        typeof p !== 'string' ||
        !p.startsWith(`${i}:`) ||
        (!(i === 1 && p === '1:all:') && !/^\d:(known|unknown|withheld):/.test(p)),
    )
  )
    throw new Error('Invalid trade directory path.')
}
export function createDirectory(rows, columns) {
  const keys = schema(columns)
  return {
    keys,
    records: rows.map((row) => ({
      row,
      groups: keys.slice(0, 3).map((k, i) => party(row[k], i)),
      quantity: number(row[keys[8]]),
      rate: number(row[keys[9]]),
      fob: number(row[keys[3]]),
      unit: norm(row[keys[7]]),
      hs: clean(row[keys[10]]),
      date: clean(row[keys[11]]).slice(0, 10),
    })),
  }
}
const select = (index, path) =>
  index.records.filter((r) =>
    path.every((id, i) => (i === 1 && id === '1:all:') || r.groups[i].id === id),
  )
export function filterDirectory(rows, columns, path = [], scope = {}) {
  valid(path)
  return scoped(select(createDirectory(rows, columns), path), scope).map((r) => r.row)
}
function scoped(records, { unit = '', hs = '', period } = {}) {
  return records.filter(
    (r) =>
      (!unit || r.unit === norm(unit)) &&
      (!hs || r.hs === clean(hs)) &&
      (!period || (r.date >= period.start && r.date <= period.end)),
  )
}
export function quantities(records) {
  const units = new Map()
  for (const r of records) {
    if (unknown(r.unit) || r.quantity === null) continue
    const item = units.get(r.unit) ?? { unit: r.unit, quantity: new D(0), rows: 0 }
    item.quantity = item.quantity.plus(r.quantity)
    item.rows++
    units.set(r.unit, item)
  }
  return [...units.values()]
    .sort((a, b) => b.rows - a.rows || a.unit.localeCompare(b.unit))
    .map((x) => ({ ...x, quantity: x.quantity.toFixed() }))
}
// Rates compare recorded INR Unit Rate only for an explicit unit and exact HS.
// Missing rates and nonpositive/missing weights are excluded from every rate metric.
function stats(records, keys, scope = {}) {
  const bills = new Set(),
    countries = new Set(),
    buyers = new Set(),
    suppliers = new Set()
  let fob = null,
    withheld = 0,
    unidentified = 0
  for (const r of records) {
    const [c, b, s] = r.groups
    if (clean(r.row[keys[4]])) bills.add(norm(r.row[keys[4]]))
    if (c.type === 'known') countries.add(c.id)
    if (b.type === 'known') buyers.add(`${c.id}|${b.id}`)
    if (s.type === 'known') suppliers.add(s.id)
    withheld += b.type === 'withheld' ? 1 : 0
    unidentified += b.type === 'unknown' ? 1 : 0
    const n = r.fob
    if (n !== null) fob = (fob ?? new D(0)).plus(n)
  }
  const qs = quantities(records)
  let rates = null
  if (scope.unit && scope.hs) {
    const eligible = records.filter((r) => r.rate !== null && r.quantity !== null && r.quantity.gt(0))
    if (eligible.length) {
      let min = eligible[0].rate,
        max = min,
        weight = new D(0),
        value = new D(0)
      for (const r of eligible) {
        min = D.min(min, r.rate)
        max = D.max(max, r.rate)
        weight = weight.plus(r.quantity)
        value = value.plus(r.rate.times(r.quantity))
      }
      rates = {
        min: min.toFixed(),
        max: max.toFixed(),
        weighted: value.div(weight).toFixed(),
        rows: eligible.length,
        excluded: records.length - eligible.length,
      }
    }
  }
  return {
    quantities: qs,
    missingQuantityRows: records.length - qs.reduce((sum, x) => sum + x.rows, 0),
    rates,
    rows: records.length,
    bills: bills.size,
    fob: fob?.toFixed() ?? null,
    countries: countries.size,
    buyers: buyers.size,
    suppliers: suppliers.size,
    withheld,
    unidentified,
  }
}
function details(records, keys) {
  const addresses = (key) =>
    [...new Set(records.map((r) => clean(r.row[key])).filter((v) => !unknown(v)))].sort().slice(0, 6)
  const units = new Map()
  for (const r of records) {
    const unit = norm(r.row[keys[7]]),
      n = number(r.row[keys[8]])
    if (unknown(unit) || n === null) continue
    const item = units.get(unit) ?? { unit, quantity: new D(0), rows: 0 }
    item.quantity = item.quantity.plus(n)
    item.rows++
    units.set(unit, item)
  }
  return {
    buyerAddresses: addresses(keys[5]),
    supplierAddresses: addresses(keys[6]),
    quantities: [...units.values()]
      .sort((a, b) => b.rows - a.rows || a.unit.localeCompare(b.unit))
      .map((x) => ({ ...x, quantity: x.quantity.toFixed() })),
  }
}
export function directoryReport(
  index,
  { path = [], search = '', sort = 'fob', offset = 0, limit = 20, unit = '', hs = '', grain = '' } = {},
  all = false,
) {
  valid(path)
  const scope = { unit, hs }
  const selected = select(index, path)
  const records = scoped(selected, scope),
    trail = []
  for (let i = 0; i < path.length; i++) {
    const prefix = select(index, path.slice(0, i + 1))
    const group =
      path[i] === '1:all:' ? { id: '1:all:', label: 'All buyers', type: 'all' } : prefix[0]?.groups[i]
    if (group) trail.push({ ...group, stats: stats(scoped(prefix, scope), index.keys, scope) })
  }
  const groups = new Map()
  if (path.length < 3)
    for (const r of records) {
      const g = r.groups[path.length]
      if (!groups.has(g.id)) groups.set(g.id, { group: g, records: [] })
      groups.get(g.id).records.push(r)
    }
  const query = norm(search)
  let matches = [...groups.values()].filter((x) => norm(x.group.label).includes(query))
  let approximate = false
  const terms = query.match(/[\p{L}\p{N}]+/gu) ?? []
  if (!matches.length && terms.length && terms.every((t) => t.length >= 3 && t.length <= 64)) {
    const candidates = [...groups.values()].map((x) => ({ label: x.group.label, value: x }))
    matches = filterRows(candidates, [{ key: 'label', name: 'Name', type: 'text' }], {
      q: query,
      mode: 'fuzzy',
    }).map((x) => x.value)
    approximate = matches.length > 0
  }
  let items = matches.map((x) => ({ ...x.group, stats: stats(x.records, index.keys, scope) }))
  items.sort(
    (a, b) =>
      (sort === 'rows'
        ? b.stats.rows - a.stats.rows
        : sort === 'fob'
          ? a.stats.fob === null
            ? b.stats.fob === null
              ? 0
              : 1
            : b.stats.fob === null
              ? -1
              : new D(b.stats.fob).cmp(a.stats.fob)
          : 0) ||
      norm(a.label).localeCompare(norm(b.label)) ||
      a.id.localeCompare(b.id),
  )
  const total = items.length
  if (!all) items = items.slice(Math.max(0, offset), Math.max(0, offset) + Math.max(0, limit))
  return {
    hasRateField: index.keys[9] != null,
    options: Object.fromEntries(
      ['unit', 'hs'].map((key) => {
        const counts = new Map()
        for (const r of selected)
          if ((r[key] && !unknown(r[key])) || (key === 'hs' && r[key]))
            counts.set(r[key], (counts.get(r[key]) ?? 0) + 1)
        return [
          key === 'unit' ? 'units' : 'hs',
          [...counts]
            .map(([value, rows]) => ({ value, rows }))
            .sort((a, b) => b.rows - a.rows || a.value.localeCompare(b.value)),
        ]
      }),
    ),
    periods: periodStats(records, index.keys, scope, grain),
    trail,
    items,
    total,
    stats: stats(records, index.keys, scope),
    details: path.length === 3 ? details(records, index.keys) : null,
    approximate,
  }
}

function periodStats(records, keys, scope, grain) {
  if (!['week', 'month', 'year'].includes(grain)) return []
  const buckets = new Map()
  for (const r of records) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue
    const d = new Date(r.date + 'T00:00:00Z')
    if (!Number.isFinite(+d)) continue
    if (grain === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
    if (grain === 'month') d.setUTCDate(1)
    if (grain === 'year') d.setUTCMonth(0, 1)
    const start = d.toISOString().slice(0, 10)
    if (!buckets.has(start)) buckets.set(start, [])
    buckets.get(start).push(r)
  }
  return [...buckets]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, rs]) => {
      const end = new Date(start + 'T00:00:00Z')
      if (grain === 'week') end.setUTCDate(end.getUTCDate() + 7)
      if (grain === 'month') end.setUTCMonth(end.getUTCMonth() + 1)
      if (grain === 'year') end.setUTCFullYear(end.getUTCFullYear() + 1)
      end.setUTCDate(end.getUTCDate() - 1)
      return { start, end: end.toISOString().slice(0, 10), stats: stats(rs, keys, scope) }
    })
}
