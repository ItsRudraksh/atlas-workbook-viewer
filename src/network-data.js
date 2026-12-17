import { createDirectory, quantities } from './directory-data.js'
import Decimal from 'decimal.js'
import { filterRows } from './search.js'
const D = Decimal.clone({ precision: 80 })
const norm = (v) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
const states =
  'Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|Karnataka|Kerala|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal|Andaman and Nicobar Islands|Chandigarh|Dadra and Nagar Haveli and Daman and Diu|Delhi|Jammu and Kashmir|Ladakh|Lakshadweep|Puducherry'.split(
    '|',
  )
const byState = new Map(states.map((s) => [norm(s), s]))
for (const [alias, name] of Object.entries({
  ORISSA: 'Odisha',
  PONDICHERRY: 'Puducherry',
  TAMILNADU: 'Tamil Nadu',
  UTTARANCHAL: 'Uttarakhand',
  'DAMAN AND DIU': states[30],
  'DADRA AND NAGAR HAVELI': states[30],
}))
  byState.set(alias, name)
const statePattern = new RegExp('\\b(' + [...byState.keys()].join('|') + ')\\b', 'g')
export function indianState(value) {
  const s = norm(String(value ?? '').replace(/[\r\n;]/g, ','))
    .replace(/&/g, ' AND ')
    .replace(/\s+/g, ' ')
  const matches = [...s.matchAll(statePattern)]
  // Check the whole field first. Conflicting states stay unresolved even across segments.
  if (new Set(matches.map((m) => byState.get(m[0]))).size !== 1) return null
  for (const m of matches) {
    const before = s.slice(0, m.index)
    const after = s.slice(m.index + m[0].length)
    const standalone = /(?:^|,)\s*(?:STATE\s*[:-]\s*|\d{1,2}\s*:\s*)?$/.test(before)
    const tail = (standalone ? after.split(',', 1)[0] : after)
      .replace(/\bPIN\s*[-:]?\s*(?=\d{6})/, '')
      .replace(/N\/A,?\s*N\/A/, '')
    if (/^[\s.,:()/-]*(?:INDIA[\s.,:()/-]*)?(?:\d{3}\s?\d{3})?[\s.,:()/-]*(?:INDIA)?[.\s]*$/.test(tail))
      return byState.get(m[0])
  }
  return null
}
export function createNetwork(rows, columns) {
  const index = createDirectory(rows, columns)
  const cache = new Map()
  for (const r of index.records) {
    const address = r.row[index.keys[6]]
    if (!cache.has(address)) {
      const label = indianState(address)
      cache.set(address, {
        label: label || 'State unknown',
        id: '3:' + (label || '?'),
        type: label ? 'known' : 'unknown',
      })
    }
    r.groups.push(cache.get(address))
  }
  return index
}
function select(index, { mode = 'companies', role = 'buyer', path = [] } = {}) {
  if (!['companies', 'states'].includes(mode) || !['buyer', 'supplier'].includes(role))
    throw Error('Invalid network view.')
  const dims = mode === 'states' ? [3, 2, 0, 1] : role === 'buyer' ? [1, 0, 2] : [2, 0, 1]
  if (
    !Array.isArray(path) ||
    path.length > dims.length ||
    path.some(
      (ids, i) =>
        !Array.isArray(ids) ||
        !ids.length ||
        ids.some((id) => typeof id !== 'string' || !id.startsWith(dims[i] + ':')),
    )
  )
    throw Error('Invalid company selection.')
  const trail = [],
    sets = path.map((ids) => new Set(ids))
  let records = index.records
  sets.forEach((ids, i) => {
    const labels = new Map()
    records = records.filter((r) => {
      const g = r.groups[dims[i]]
      if (!ids.has(g.id)) return false
      labels.set(g.id, g.label)
      return true
    })
    trail.push([...ids].map((id) => labels.get(id) || 'Outside filters').join(' + '))
  })
  return { records, trail, dim: dims[path.length], dims }
}
export function filterNetwork(rows, columns, scope) {
  return select(createNetwork(rows, columns), scope).records.map((r) => r.row)
}
function stats(records, keys) {
  const sets = [new Set(), new Set(), new Set()],
    bills = new Set()
  let fob = null,
    unknown = 0,
    unmappedStates = 0
  for (const { row, groups } of records) {
    sets.forEach((s, i) => {
      if (groups[i].type === 'known') s.add(groups[i].id)
    })
    if (groups[1].type !== 'known') unknown++
    if (groups[3]?.type !== 'known') unmappedStates++
    if (norm(row[keys[4]])) bills.add(norm(row[keys[4]]))
    const v = norm(row[keys[3]])
    if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?$/.test(v)) fob = (fob ?? new D(0)).plus(v)
  }
  return {
    quantities: quantities(records),
    fob: fob?.toFixed() ?? null,
    lines: records.length,
    bills: bills.size,
    countries: sets[0].size,
    buyers: sets[1].size,
    suppliers: sets[2].size,
    unknown,
    unmappedStates,
  }
}
function addresses(records, dim, keys) {
  const out = new Set()
  for (const r of records) {
    if (r.groups[dim]?.type !== 'known') continue
    const v = String(r.row[keys[dim + 4]] ?? '').trim()
    if (v && !/^(?:N\/?A|NULL|NONE|UNKNOWN|[-.\d ]+)$/i.test(v)) out.add(v)
  }
  return [...out]
}
const labels = ['Destination', 'Buyer', 'Supplier', 'State or union territory']
export function networkReport(
  index,
  { scope = {}, search = '', sort = 'fob', offset = 0, limit = 25 } = {},
  all = false,
) {
  const { records, trail, dim, dims } = select(index, scope)
  const map = new Map(),
    keys = index.keys
  for (const r of records) {
    const g = r.groups[dim] ?? { id: 'summary', label: 'Selected lines', type: 'summary' }
    if (!map.has(g.id)) map.set(g.id, { ...g, records: [] })
    map.get(g.id).records.push(r)
  }
  const company = dim === 1 || dim === 2
  const query = norm(search)
  let matches = [],
    others = []
  for (const g of map.values()) {
    const addr = company ? addresses(g.records, dim, keys) : []
    const item = { ...g, addresses: addr }
    if (!query || norm(g.label).includes(query)) matches.push(item)
    else if (addr.some((a) => norm(a).includes(query)))
      matches.push({ ...item, reason: 'Address match' })
    else if (company && g.type === 'known') others.push(item)
  }
  if (query.length >= 4 && query.length <= 64 && /[\p{L}\p{N}]/u.test(query) && others.length) {
    const candidates = filterRows(others, [{ key: 'label', type: 'text', name: 'Name' }], {
      q: query,
      mode: 'fuzzy',
    })
    for (const c of candidates) matches.push({ ...c, reason: 'Similar name' })
  }
  let items = matches.map(({ records, ...g }) => ({ ...g, stats: stats(records, keys) }))
  items.sort(
    (a, b) =>
      Number(a.reason === 'Similar name') - Number(b.reason === 'Similar name') ||
      (dim === 3 ? Number(a.type === 'unknown') - Number(b.type === 'unknown') : 0) ||
      (sort === 'rows'
        ? b.stats.lines - a.stats.lines
        : sort === 'fob'
          ? a.stats.fob === null
            ? Number(b.stats.fob !== null)
            : b.stats.fob === null
              ? -1
              : new D(b.stats.fob).cmp(a.stats.fob)
          : 0) ||
      a.label.localeCompare(b.label),
  )
  const total = items.length
  if (!all) items = items.slice(offset, offset + limit)
  const names = [
    'Selection',
    labels[dim] || 'Summary',
    'Match',
    'FOB in INR',
    'Shipment lines',
    'Distinct bills',
    'Destinations',
    'Named buyers',
    'Named suppliers',
    'Unknown buyer lines',
    'Recorded addresses',
    'Quantities by unit',
  ]
  const rows = items.map(({ label, reason, addresses, stats: s }) => [
    trail.join(' / '),
    label,
    reason || '',
    s.fob,
    s.lines,
    s.bills,
    s.countries,
    s.buyers,
    s.suppliers,
    s.unknown,
    addresses.join(' | '),
    s.quantities.map(({ quantity, unit }) => quantity + ' ' + unit).join(' | '),
  ])
  const profiles = []
  for (const d of dims.slice(0, trail.length).filter((d) => d === 1 || d === 2)) {
    const groups = new Map()
    for (const r of records) {
      const g = r.groups[d]
      if (g.type !== 'known') continue
      if (!groups.has(g.id)) groups.set(g.id, { ...g, records: [] })
      groups.get(g.id).records.push(r)
    }
    for (const g of groups.values())
      profiles.push({
        id: g.id,
        label: g.label,
        role: labels[d],
        addresses: addresses(g.records, d, keys),
      })
  }
  return {
    items,
    total,
    names,
    rows,
    profiles,
    trail,
    dim,
    heading: labels[dim],
    stats: stats(records, keys),
  }
}
