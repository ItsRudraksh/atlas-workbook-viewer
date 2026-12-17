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
        typeof p !== 'string' || !p.startsWith(`${i}:`) || !/^\d:(known|unknown|withheld):/.test(p),
    )
  )
    throw new Error('Invalid trade directory path.')
}
export function createDirectory(rows, columns) {
  const keys = schema(columns)
  return {
    keys,
    records: rows.map((row) => ({ row, groups: keys.slice(0, 3).map((k, i) => party(row[k], i)) })),
  }
}
const select = (index, path) => index.records.filter((r) => path.every((id, i) => r.groups[i].id === id))
export function filterDirectory(rows, columns, path = []) {
  valid(path)
  return select(createDirectory(rows, columns), path).map((r) => r.row)
}
function stats(records, keys) {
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
    const n = number(r.row[keys[3]])
    if (n !== null) fob = (fob ?? new D(0)).plus(n)
  }
  return {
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
      .sort((a, b) => a.unit.localeCompare(b.unit))
      .map((x) => ({ ...x, quantity: x.quantity.toFixed() })),
  }
}
export function directoryReport(
  index,
  { path = [], search = '', sort = 'fob', offset = 0, limit = 20 } = {},
  all = false,
) {
  valid(path)
  const records = select(index, path),
    trail = []
  for (let i = 0; i < path.length; i++) {
    const prefix = select(index, path.slice(0, i + 1))
    const group = prefix[0]?.groups[i]
    if (group) trail.push({ ...group, stats: stats(prefix, index.keys) })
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
  let items = matches.map((x) => ({ ...x.group, stats: stats(x.records, index.keys) }))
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
    trail,
    items,
    total,
    stats: stats(records, index.keys),
    details: path.length === 3 ? details(records, index.keys) : null,
    approximate,
  }
}
