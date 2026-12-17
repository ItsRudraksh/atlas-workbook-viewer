import Decimal from 'decimal.js'
import { RE2JS } from 're2js'

const placeholders = new Set(['N/A', 'NA', '#N/A', 'NULL', 'NONE', 'NIL', '-', 'NOT AVAILABLE'])
const wordPattern = /[\p{L}\p{N}_]+/gu
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const sourceOrder = (a, b) => compare(a._src, b._src) || compare(a._row, b._row)

function fieldMap(columns) {
  const map = new Map(columns.map((c) => [c.key, c]))
  return (key, type) => {
    const c = map.get(key)
    if (!c)
      throw Error(`Field ${JSON.stringify(key)} is unavailable. Recheck the selected sheet and fields.`)
    if (type && c.type !== type) throw Error(`${c.name} must be a ${type} field for this operation.`)
    return c
  }
}

function decimal(value) {
  try {
    const s = String(value).trim()
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) throw Error()
    const n = new Decimal(s)
    if (!n.isFinite()) throw Error()
    return n
  } catch {
    throw Error(
      `Expected a valid number, received ${JSON.stringify(String(value).slice(0, 120))}. Check the filter value.`,
    )
  }
}

function dateValue(value) {
  const s = String(value).slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  const leap = m && +m[1] % 4 === 0 && (+m[1] % 100 !== 0 || +m[1] % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > days[+m[2] - 1]) {
    throw Error(
      `Expected a valid date, received ${JSON.stringify(String(value).slice(0, 120))}. Check the filter value.`,
    )
  }
  return s
}

function timestamp(value) {
  const day = dateValue(value)
  const suffix = String(value).slice(10)
  if (!suffix) return day + 'T00:00:00.000000000'
  const m = /^[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/.exec(suffix)
  if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59)
    throw Error('Expected a valid timestamp. Check the filter value.')
  return `${day}T${m[1]}:${m[2]}:${m[3] || '00'}.${(m[4] || '').padEnd(9, '0')}`
}

function converter(kind) {
  if (kind === 'number') return decimal
  if (kind === 'date') return dateValue
  return String
}
function cmpValue(a, b, kind) {
  return kind === 'number' ? a.comparedTo(b) : compare(a, b)
}

function regex(pattern) {
  try {
    const re = RE2JS.compile(String(pattern), RE2JS.CASE_INSENSITIVE)
    return (s) => re.matcher(s).find()
  } catch (e) {
    throw Error('Invalid RE2 regular expression: ' + e.message)
  }
}

function condition(f, check) {
  const c = check(f.key),
    k = c.key,
    kind = c.type,
    op = f.op,
    v = f.v ?? ''
  if (op === 'blank') return (row) => row[k] == null
  if (op === 'present') return (row) => row[k] != null
  if (op === 'placeholder')
    return (row) =>
      row[k] != null &&
      placeholders.has(
        String(row[k])
          .replace(/^\p{Zs}+|\p{Zs}+$/gu, '')
          .toUpperCase(),
      )
  if (op === 'timestamp' && kind === 'date') {
    const target = timestamp(v)
    return (row) => row[k] != null && timestamp(row[k]) === target
  }
  if (['contains', 'excludes', 'starts', 'ends', 'regex'].includes(op)) {
    if (v === '') throw Error('Enter text to match or select “Is blank”.')
    const needle = String(v).toLowerCase()
    const match =
      op === 'regex'
        ? regex(v)
        : op === 'starts'
          ? (s) => s.toLowerCase().startsWith(needle)
          : op === 'ends'
            ? (s) => s.toLowerCase().endsWith(needle)
            : op === 'excludes'
              ? (s) => !s.toLowerCase().includes(needle)
              : (s) => s.toLowerCase().includes(needle)
    return (row) => row[k] != null && match(String(row[k]))
  }
  const convert = converter(kind)
  // Repeated values occur frequently; parse each distinct value only once per condition.
  const cache = new Map()
  const get = (row) => {
    const raw = row[k]
    if (!cache.has(raw)) cache.set(raw, convert(raw))
    return cache.get(raw)
  }
  const canonical = (x) => (kind === 'number' ? x.toString() : x)
  if (op === 'in' || op === 'notin') {
    if (!Array.isArray(v) || !v.length) throw Error('Choose at least one value for the list filter.')
    const values = new Set(v.map((x) => canonical(convert(x))))
    return (row) => row[k] != null && values.has(canonical(get(row))) === (op === 'in')
  }
  const target = convert(v)
  if (op === 'between') {
    const end = convert(f.b ?? '')
    if (cmpValue(end, target, kind) < 0) throw Error('The end of a range must be on or after its start.')
    return (row) =>
      row[k] != null && cmpValue(get(row), target, kind) >= 0 && cmpValue(get(row), end, kind) <= 0
  }
  const operations = {
    eq: (n) => n === 0,
    neq: (n) => n !== 0,
    gt: (n) => n > 0,
    lt: (n) => n < 0,
    gte: (n) => n >= 0,
    lte: (n) => n <= 0,
  }
  if (!operations[op]) throw Error('Unknown filter operator. Remove and recreate the filter.')
  return (row) => row[k] != null && operations[op](cmpValue(get(row), target, kind))
}

// True Damerau-Levenshtein, including edits that overlap transpositions.
// Length and vocabulary caches keep the small (0–2) fuzzy thresholds inexpensive.
function distanceWithin(left, right, limit) {
  if (left === right) return true
  const a = Array.from(left),
    b = Array.from(right),
    n = a.length,
    m = b.length
  if (Math.abs(n - m) > limit || !n || !m) return Math.max(n, m) <= limit
  if (!limit) return false
  const width = m + 2,
    h = new Uint16Array((n + 2) * width),
    inf = n + m,
    seen = new Map()
  h[0] = inf
  for (let i = 0; i <= n; i++) {
    h[(i + 1) * width] = inf
    h[(i + 1) * width + 1] = i
  }
  for (let j = 0; j <= m; j++) {
    h[j + 1] = inf
    h[width + j + 1] = j
  }
  for (let i = 1; i <= n; i++) {
    let last = 0
    for (let j = 1; j <= m; j++) {
      const i1 = seen.get(b[j - 1]) || 0,
        j1 = last
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      if (!cost) last = j
      h[(i + 1) * width + j + 1] = Math.min(
        h[i * width + j] + cost,
        h[(i + 1) * width + j] + 1,
        h[i * width + j + 1] + 1,
        h[i1 * width + j1] + (i - i1 - 1) + 1 + (j - j1 - 1),
      )
    }
    seen.set(a[i - 1], i)
  }
  return h[(n + 1) * width + m + 1] <= limit
}

function searchTest(columns, p, check) {
  const q = String(p.q ?? '').trim(),
    mode = p.mode || 'all'
  if (mode === 'elastic')
    throw Error('Elasticsearch is unavailable in the browser version. Choose a local search mode.')
  if (!['all', 'any', 'phrase', 'exact', 'regex', 'fuzzy'].includes(mode))
    throw Error('Unknown search mode. Choose another mode.')
  const fields = p.scope ? [check(p.scope)] : columns
  if (!q) return () => true
  const numeric = new Map()
  function cell(row, c) {
    const value = row[c.key]
    if (value == null) return null
    if (c.type !== 'number') return String(value).toLowerCase()
    if (!numeric.has(value)) {
      // Mirror the engine's readable numeric search text without losing precision.
      numeric.set(
        value,
        String(value).includes('.') && !/e/i.test(value)
          ? String(value).replace(/0+$/, '').replace(/\.$/, '')
          : String(value),
      )
    }
    return numeric.get(value).toLowerCase()
  }
  const text = (row) =>
    fields
      .map((c) => cell(row, c))
      .filter((v) => v != null)
      .join('\x1f')
  if (mode === 'exact') {
    const target = q.toLowerCase()
    const numTarget = /^-?(0|[1-9]\d*)\.\d+$/.test(q) ? q.replace(/0+$/, '').replace(/\.$/, '') : null
    return (row) =>
      fields.some((c) => {
        const s = cell(row, c)
        return (
          s != null && (s === target || (c.type === 'number' && numTarget != null && s === numTarget))
        )
      })
  }
  if (mode === 'phrase') {
    const needle = q.toLowerCase()
    return needle.includes('\x1f')
      ? (row) => text(row).includes(needle)
      : (row) => fields.some((c) => cell(row, c)?.includes(needle))
  }
  if (mode === 'regex') {
    const match = regex(q)
    return (row) => match(text(row))
  }
  if (mode === 'fuzzy') {
    const terms = [...new Set(q.toLowerCase().match(wordPattern) || [])]
    if (!terms.length || terms.some((t) => Array.from(t).length > 64))
      throw Error(
        'Fuzzy search needs words of 1 to 64 characters. Use phrase search for long strings or punctuation.',
      )
    const tests = terms.map((term) => {
      const length = Array.from(term).length,
        limit = length < 3 ? 0 : length < 6 ? 1 : 2,
        cache = new Map()
      return (word) => {
        if (!cache.has(word)) cache.set(word, distanceWithin(word, term, limit))
        return cache.get(word)
      }
    })
    return (row) => {
      const remaining = new Set(tests)
      for (const c of fields) {
        const words = [...new Set((cell(row, c) || '').match(wordPattern) || [])]
        for (const test of remaining) if (words.some(test)) remaining.delete(test)
        if (!remaining.size) return true
      }
      return false
    }
  }
  if ((q.match(/"/g) || []).length % 2)
    throw Error('Close the quotation mark, or choose Phrase to search for it literally.')
  const terms = [...q.toLowerCase().matchAll(/"([^"]*)"|([^\s"]+)/g)]
    .map((m) => m[1] || m[2])
    .filter(Boolean)
  if (!terms.length) throw Error('Enter a word or phrase.')
  if (terms.some((t) => t.includes('\x1f')))
    return (row) => {
      const s = text(row)
      return mode === 'any' ? terms.some((t) => s.includes(t)) : terms.every((t) => s.includes(t))
    }
  return (row) => {
    const remaining = new Set(terms)
    for (const c of fields) {
      const s = cell(row, c)
      if (s == null) continue
      for (const term of remaining)
        if (s.includes(term)) {
          if (mode === 'any') return true
          remaining.delete(term)
        }
      if (!remaining.size) return true
    }
    return false
  }
}

export function filterRows(rows, columns, p = {}, result = {}) {
  const smart = p.mode === 'smart'
  const check = fieldMap(columns),
    matches = searchTest(columns, smart ? { ...p, mode: 'all' } : p, check)
  const filters = (p.filters || []).map((f) => condition(f, check))
  const constraints = (p.constraints || []).map((f) => condition(f, check))
  if (p.start || p.end) {
    check(p.date, 'date')
    if (p.start && p.end && dateValue(p.end) < dateValue(p.start))
      throw Error('Start date is after end date. Check the date range.')
    if (p.start) constraints.push(condition({ key: p.date, op: 'gte', v: p.start }, check))
    if (p.end) constraints.push(condition({ key: p.date, op: 'lte', v: p.end }, check))
  }
  const selection = p.selection?.length ? new Set(p.selection.map(String)) : null
  const dup = p.dups || 'all'
  if (!['all', 'unique', 'repeated'].includes(dup)) throw Error('Choose a valid duplicate filter.')
  const eligible = (row) =>
    (!selection || selection.has(`${row._src}:${row._row}`)) &&
    constraints.every((f) => f(row)) &&
    (!filters.length || (p.logic === 'any' ? filters.some((f) => f(row)) : filters.every((f) => f(row))))
  let selected = rows.filter((row) => eligible(row) && matches(row))
  // Keep numeric identifiers and quoted phrases literal. Try typo variants only in an empty scope.
  const query = String(p.q ?? '').trim()
  const words = query.match(/[\p{L}\p{M}]+/gu) || []
  if (
    smart &&
    !selected.length &&
    words.some((w) => w.length >= 3) &&
    words.length <= 8 &&
    words.every((w) => w.length <= 64) &&
    /^[\p{L}\p{M}\s'.-]+$/u.test(query) &&
    !query.includes('"')
  ) {
    const nearby = searchTest(columns, { ...p, mode: 'fuzzy' }, check)
    selected = rows.filter((row) => eligible(row) && nearby(row))
    result.approximate = selected.length > 0
  }
  if (dup === 'all') return selected
  const converts = columns.map((c) => converter(c.type))
  const caches = columns.map(() => new Map())
  const signature = (row) =>
    JSON.stringify(
      columns.map((c, i) => {
        const v = row[c.key]
        if (v == null) return null
        // Duplicate checks retain timestamp precision, while number scale is immaterial.
        if (c.type === 'text') return v
        const cache = caches[i]
        if (!cache.has(v)) cache.set(v, c.type === 'number' ? converts[i](v).toString() : timestamp(v))
        return cache.get(v)
      }),
    )
  const groups = new Map(),
    signatures = selected.map(signature)
  selected.forEach((row, i) => {
    const sig = signatures[i],
      prev = groups.get(sig)
    if (!prev) groups.set(sig, { count: 1, first: row })
    else {
      prev.count++
      if (sourceOrder(row, prev.first) < 0) prev.first = row
    }
  })
  return selected.filter((row, i) =>
    dup === 'repeated' ? groups.get(signatures[i]).count > 1 : groups.get(signatures[i]).first === row,
  )
}

export function sortRows(rows, columns, p = {}) {
  const check = fieldMap(columns)
  const raw = Array.isArray(p.sort) ? p.sort : p.sort ? [p.sort] : []
  const keys = raw.map((s, i) => {
    const key = typeof s === 'string' ? s : s.key
    const desc =
      typeof s === 'object' && s.desc != null ? !!s.desc : Array.isArray(p.desc) ? !!p.desc[i] : !!p.desc
    const c = check(key),
      convert = c.type === 'date' ? timestamp : converter(c.type),
      cache = new Map()
    return {
      key,
      desc,
      c,
      value(raw) {
        if (!cache.has(raw)) cache.set(raw, convert(raw))
        return cache.get(raw)
      },
    }
  })
  return rows.slice().sort((a, b) => {
    for (const spec of keys) {
      const x = a[spec.key],
        y = b[spec.key]
      if (x == null || y == null) {
        if (x == null && y != null) return 1
        if (y == null && x != null) return -1
        continue
      }
      const d = cmpValue(spec.value(x), spec.value(y), spec.c.type)
      if (d) return spec.desc ? -d : d
    }
    return sourceOrder(a, b)
  })
}

// rows are the current filtered scope, as with Scope.t in the desktop engine.
export function facets(rows, columns, p = {}) {
  const c = fieldMap(columns)(p.field),
    convert = converter(c.type),
    needle = String(p.needle ?? '').toLowerCase(),
    groups = new Map(),
    values = new Map()
  for (const row of rows) {
    const raw = row[c.key]
    if (raw == null) continue
    if (!values.has(raw)) {
      const typed = convert(raw),
        sig = c.type === 'number' ? typed.toString() : typed
      values.set(raw, { sig, typed, display: c.type === 'date' ? typed : raw })
    }
    const v = values.get(raw)
    if (!String(v.display).toLowerCase().includes(needle)) continue
    const group = groups.get(v.sig)
    if (group) group.count++
    else groups.set(v.sig, { ...v, count: 1 })
  }
  const ranked = [...groups.values()].sort(
    (a, b) => b.count - a.count || cmpValue(a.typed, b.typed, c.type),
  )
  return { rows: ranked.slice(0, 100).map((g) => [g.display, g.count]), more: ranked.length > 100 }
}
