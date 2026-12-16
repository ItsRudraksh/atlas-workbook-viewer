import Decimal from 'decimal.js'

const Exact = Decimal.clone({ precision: 80 })
const dayMs = 86_400_000
const dateGrains = new Set(['day', 'week', 'month', 'quarter', 'year'])
const countMetrics = new Set(['count', 'distinct', 'filled', 'missing'])
const quantiles = { median: 0.5, p25: 0.25, p75: 0.75, p90: 0.9, p95: 0.95, p99: 0.99 }
const profileNumbers = ['sum', 'avg', 'median', 'stddev_pop', 'p25', 'p75', 'p95']
const numericMetrics = new Set(['sum', 'avg', 'stddev_pop', 'var_pop', ...Object.keys(quantiles)])
const placeholders = new Set(['N/A', 'NA', '#N/A', 'NULL', 'NONE', 'NIL', '-', 'NOT AVAILABLE'])
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const supplementary = /[\u{10000}-\u{10FFFF}]/u

function compare(a, b, desc = false) {
  if (a === b) return 0
  if (a == null) return 1
  if (b == null) return -1
  let order
  if (a instanceof Exact) {
    order = a.comparedTo(b)
  } else if (typeof a === 'string' && (supplementary.test(a) || supplementary.test(b))) {
    // DuckDB's default collation follows UTF-8/code point order.
    let i = 0
    while (i < a.length && i < b.length && a.codePointAt(i) === b.codePointAt(i)) {
      i += a.codePointAt(i) > 0xffff ? 2 : 1
    }
    order = (a.codePointAt(i) ?? -1) - (b.codePointAt(i) ?? -1)
  } else {
    order = a < b ? -1 : 1
  }
  return desc ? -order : order
}

function dateMillis(date) {
  return Date.parse(`${date.slice(0, 10)}T00:00:00Z`)
}

function truncateDate(date, grain) {
  if (date == null) return null
  if (grain === 'day') return date.slice(0, 10)
  if (grain === 'week') {
    const week = new Date(dateMillis(date))
    week.setUTCDate(week.getUTCDate() - ((week.getUTCDay() + 6) % 7))
    return week.toISOString().slice(0, 10)
  }
  if (grain === 'month') return `${date.slice(0, 7)}-01`
  if (grain === 'quarter') {
    const month = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1
    return `${date.slice(0, 4)}-${String(month).padStart(2, '0')}-01`
  }
  return `${date.slice(0, 4)}-01-01`
}

function dateBuckets(grain) {
  const starts = new Map()
  return (value) => {
    if (value == null) return null
    const date = value.slice(0, 10)
    let start = starts.get(date)
    if (start === undefined) {
      start = truncateDate(date, grain)
      starts.set(date, start)
    }
    return start
  }
}

function dateRange(rows, key) {
  let low = null
  let high = null
  let missing = 0
  for (const row of rows) {
    const date = row[key]?.slice(0, 10)
    if (date == null) {
      missing += 1
    } else {
      if (low == null || date < low) low = date
      if (high == null || date > high) high = date
    }
  }
  return { low, high, missing }
}

function noticeDate(date) {
  return `${date.slice(8, 10)} ${monthNames[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`
}

function decimalScale(value) {
  const [mantissa, exponent = '0'] = String(value).toLowerCase().split('e')
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent))
}

function decimalString(value, scale) {
  const fixed = value.toFixed(scale)
  // Python's JSON encoder uses str(Decimal), including exponent form for tiny values.
  const scientific = value.isZero() ? scale > 6 : value.e < -6
  if (!scientific) return fixed
  if (value.isZero()) return `0E-${scale}`
  return value.toExponential(scale + value.e).toUpperCase()
}

function isoTime(value) {
  const date = value.slice(0, 10)
  const [time = '00:00:00', fraction = ''] = value.slice(11).split('.')
  const fractionMicros = fraction.padEnd(6, '0').slice(0, 6)
  return `${date}T${time.length === 5 ? `${time}:00` : time}${Number(fractionMicros) ? `.${fractionMicros}` : ''}`
}

function schema(rows, columns) {
  const fields = new Map()
  const names = new Map()
  for (const column of columns) {
    const { key, type } = column
    const sqlType = column.sqlType?.toUpperCase() ?? ''
    const exact = type === 'number' && !/^(DOUBLE|FLOAT|REAL)/.test(sqlType)
    const timestamp = type === 'date' && sqlType.startsWith('TIMESTAMP')
    const decimalType = /^DECIMAL\(\s*\d+\s*,\s*(\d+)\s*\)$/.exec(sqlType)
    let scale = decimalType ? Number(decimalType[1]) : undefined
    const getScale = () => {
      if (scale === undefined) {
        scale = 0
        for (const row of rows) {
          if (row[key] != null) scale = Math.max(scale, decimalScale(row[key]))
        }
      }
      return scale
    }
    const decimals = exact ? new Map() : null
    const identities = exact ? new Map() : null
    const read = (value) => {
      if (value == null) return null
      if (type === 'date') return timestamp || value.length > 10 ? isoTime(value) : value
      if (type !== 'number') return value
      if (!exact) return Number(value)
      let parsed = decimals.get(value)
      if (parsed === undefined) {
        parsed = new Exact(value)
        if (parsed.isZero()) parsed = parsed.abs()
        decimals.set(value, parsed)
      }
      return parsed
    }
    const identity = exact
      ? (raw, value) => {
          if (raw == null) return null
          let id = identities.get(raw)
          if (id === undefined) {
            id = (value ?? read(raw)).toString()
            identities.set(raw, id)
          }
          return id
        }
      : read
    const output = (value) => (value instanceof Exact ? decimalString(value, getScale()) : value)
    fields.set(key, { ...column, exact, read, identity, output, getScale })
    names.set(column.name.toLowerCase(), fields.get(key))
  }
  const check = (key, type) => {
    const field = fields.get(key)
    if (!field) {
      const name = key == null ? 'None' : `'${key}'`
      throw new Error(`Field ${name} is unavailable. Recheck the selected sheet and fields.`)
    }
    if (type && field.type !== type) {
      throw new Error(`${field.name} must be a ${type} field for this operation.`)
    }
    return field
  }
  return { fields, names, check }
}

function metricPlan(metrics, check) {
  const byField = new Map()
  const terms = metrics.map((metric) => {
    const agg = metric.agg ?? 'count'
    if (agg === 'count') return { agg }
    const field = check(metric.key)
    if (!countMetrics.has(agg) && agg !== 'min' && agg !== 'max') {
      check(metric.key, 'number')
      if (!numericMetrics.has(agg))
        throw new Error('Unsupported calculation. Choose an available function.')
    }
    if (!byField.has(field)) byField.set(field, new Set())
    byField.get(field).add(agg)
    return { agg, field }
  })
  return { terms, byField }
}

function percentile(sorted, q, field) {
  const rank = (sorted.length - 1) * q
  const low = sorted[Math.floor(rank)]
  const high = sorted[Math.ceil(rank)]
  if (low === high) return low
  const fraction = rank - Math.floor(rank)
  if (!field.exact) return (1 - fraction) * low + fraction * high
  // DuckDB interpolates the scaled integer increment in binary floating point.
  // Converting through BigInt preserves the full integer stored in that float.
  const step = new Exact(10).pow(field.getScale())
  const spread = high.minus(low).times(step).toNumber()
  const increment = BigInt(Math.trunc(spread * fraction))
  return low.plus(new Exact(increment.toString()).div(step))
}

function fieldStats(rows, field, aggs, profiling = false) {
  const needSum = aggs.has('sum') || aggs.has('avg')
  const needMoments = aggs.has('stddev_pop') || aggs.has('var_pop')
  const quantileNames = Object.keys(quantiles).filter((agg) => aggs.has(agg))
  const values = quantileNames.length ? [] : null
  const distinct = aggs.has('distinct') ? new Set() : null
  const needMin = aggs.has('min') && !values
  const needMax = aggs.has('max') && !values
  let filled = 0
  let placeholdersCount = 0
  let zeros = 0
  let negative = 0
  let min = null
  let max = null
  let sum = field.exact ? new Exact(0) : 0
  let mean = 0
  let squaredDeviation = 0
  for (const row of rows) {
    const raw = row[field.key]
    if (raw == null) continue
    filled += 1
    const value = field.read(raw)
    distinct?.add(field.identity(raw, value))
    values?.push(value)
    if (needMin && (min == null || compare(value, min) < 0)) min = value
    if (needMax && (max == null || compare(value, max) > 0)) max = value
    if (needSum) sum = field.exact ? sum.plus(value) : sum + value
    if (needMoments) {
      const x = Number(raw)
      const delta = x - mean
      mean += delta / filled
      squaredDeviation += delta * (x - mean)
    }
    if (profiling) {
      if (
        field.type === 'text' &&
        placeholders.has(raw.replace(/^\p{Zs}+|\p{Zs}+$/gu, '').toUpperCase())
      ) {
        placeholdersCount += 1
      }
      if (field.type === 'number') {
        const sign = field.exact ? value.comparedTo(0) : value
        if (sign === 0) zeros += 1
        if (sign < 0) negative += 1
      }
    }
  }
  const results = { filled, distinct: distinct?.size, missing: rows.length - filled }
  if (values) values.sort(field.exact ? (a, b) => a.comparedTo(b) : (a, b) => a - b)
  if (aggs.has('min')) results.min = values ? (values[0] ?? null) : min
  if (aggs.has('max')) results.max = values ? (values.at(-1) ?? null) : max
  if (aggs.has('sum')) results.sum = filled ? sum : null
  if (aggs.has('avg'))
    results.avg = filled ? (field.exact ? sum.div(filled).toNumber() : sum / filled) : null
  if (aggs.has('stddev_pop')) results.stddev_pop = filled ? Math.sqrt(squaredDeviation / filled) : null
  if (aggs.has('var_pop')) results.var_pop = filled ? squaredDeviation / filled : null
  for (const agg of quantileNames)
    results[agg] = filled ? percentile(values, quantiles[agg], field) : null
  if (profiling) {
    results.placeholders = placeholdersCount
    if (field.type === 'number') Object.assign(results, { zeros, negative })
  }
  return results
}

function calculate(rows, { terms, byField }) {
  const values = new Map()
  for (const [field, aggs] of byField) values.set(field, fieldStats(rows, field, aggs))
  return terms.map(({ agg, field }) => (agg === 'count' ? rows.length : values.get(field)[agg]))
}

function displayMetrics(values, terms) {
  return values.map((value, index) => terms[index].field?.output(value) ?? value)
}

function groupRows(rows, getValues) {
  const groups = new Map()
  for (const row of rows) {
    const values = getValues(row)
    const key = JSON.stringify(values)
    let group = groups.get(key)
    if (!group) {
      group = { values, rows: [] }
      groups.set(key, group)
    }
    group.rows.push(row)
  }
  return groups.values()
}

function mixedUnits(rows, names) {
  const varying = new Map()
  return (field) => {
    const name = field.name.toLowerCase()
    let units = []
    if (name === 'unit rate in fc') units = ['currency', 'unit quantity']
    else if (name === 'total value in fc') units = ['currency']
    else if (name === 'quantity' || name.startsWith('unit rate in ')) units = ['unit quantity']
    return units
      .map((unit) => names.get(unit))
      .filter((unit) => {
        if (!unit) return false
        if (!varying.has(unit)) {
          const first = unit.read(rows[0]?.[unit.key])
          varying.set(
            unit,
            rows.some((row) => compare(unit.read(row[unit.key]), first) !== 0),
          )
        }
        return varying.get(unit)
      })
  }
}

export function summary(rows, columns, p = {}) {
  const result = { total: rows.length, stats: [], spark: [] }
  if (!p.cards?.length) return result
  const { check } = schema(rows, columns)
  const plan = metricPlan(p.cards, check)
  result.stats = displayMetrics(calculate(rows, plan), plan.terms)
  if (!p.date || !rows.length) return result
  const { key } = check(p.date, 'date')
  const { low, high } = dateRange(rows, key)
  if (low == null) return result
  const days = (dateMillis(high) - dateMillis(low)) / dayMs
  const grain = days < 90 ? 'day' : days < 540 ? 'week' : days < 3650 ? 'month' : 'year'
  const dated = rows.filter((row) => row[key] != null)
  const bucket = dateBuckets(grain)
  const spark = [...groupRows(dated, (row) => [bucket(row[key])])]
    .sort((a, b) => compare(a.values[0], b.values[0]))
    .map((group) => [...group.values, ...displayMetrics(calculate(group.rows, plan), plan.terms)])
  return { ...result, spark, low, high, grain }
}

export function breakdown(rows, columns, spec, all = false) {
  if (!spec.groups?.length) throw new Error('Choose a grouping field.')
  const lookup = schema(rows, columns)
  const dimensions = spec.groups.map(({ key, grain = 'value' }) => {
    const field = lookup.check(key, grain === 'value' ? undefined : 'date')
    if (grain !== 'value' && !dateGrains.has(grain)) throw new Error('Unknown time period.')
    return { field, grain, read: grain === 'value' ? field.read : dateBuckets(grain) }
  })
  const plan = metricPlan(spec.metrics?.length ? spec.metrics : [{ agg: 'count' }], lookup.check)
  const grouped = new Set(dimensions.map(({ field }) => field.key))
  const getMixed = mixedUnits(rows, lookup.names)
  const skip = new Set()
  const unitNotices = new Set()
  plan.terms.forEach(({ agg, field }, index) => {
    if (countMetrics.has(agg)) return
    for (const unit of getMixed(field)) {
      if (!grouped.has(unit.key)) {
        throw new Error(
          `${field.name} uses multiple values of ${unit.name}. Group by ${unit.name} or filter to one value before aggregating.`,
        )
      }
      skip.add(index)
      unitNotices.add(`Grand total omitted for ${field.name} because ${unit.name} varies.`)
    }
  })
  const notices = [...unitNotices]
  for (const { field, grain } of dimensions) {
    if (all || grain === 'value') continue
    const { low, high, missing } = dateRange(rows, field.key)
    if (low != null) {
      notices.push(
        `${field.name} spans ${noticeDate(low)} to ${noticeDate(high)}. Period totals include only the supplied records.`,
      )
    }
    if (missing)
      notices.push(
        `${missing.toLocaleString('en-US')} records have no date and appear in the blank group.`,
      )
  }
  const names = dimensions.map(({ field, grain }) =>
    grain === 'value' ? field.name : `${field.name} (${grain})`,
  )
  for (const { agg, field } of plan.terms)
    names.push(agg === 'count' ? 'Rows' : `${agg} · ${field.name}`)
  const order = Math.trunc(Number(spec.order ?? dimensions.length))
  if (!Number.isInteger(order) || order < 0 || order >= names.length) {
    throw new Error('Select a valid sort column for the report.')
  }
  const desc = spec.desc ?? true
  const groups = [
    ...groupRows(rows, (row) => dimensions.map(({ field, read }) => read(row[field.key]))),
  ].map((group) => [...group.values, ...calculate(group.rows, plan)])
  groups.sort((a, b) => {
    const first = compare(a[order], b[order], desc)
    if (first) return first
    for (let i = 0; i < dimensions.length; i += 1) {
      const tie = compare(a[i], b[i])
      if (tie) return tie
    }
    return 0
  })
  const size = Math.min(2000, Math.max(1, Math.trunc(Number(spec.limit ?? 50))))
  const offset = Math.max(0, Math.trunc(Number(spec.offset ?? 0)))
  const page = all ? groups : groups.slice(offset, offset + size)
  const results = page.map((group) => [
    ...dimensions.map(({ field }, index) => field.output(group[index])),
    ...displayMetrics(group.slice(dimensions.length), plan.terms),
  ])
  if (all) return { names, rows: results }
  const totals = displayMetrics(calculate(rows, plan), plan.terms)
  for (const index of skip) totals[index] = null
  return { names, rows: results, groups: groups.length, totals, notices }
}

export function profile(rows, columns) {
  const lookup = schema(rows, columns)
  const getMixed = mixedUnits(rows, lookup.names)
  const fields = [...lookup.fields.values()].map((field) => {
    const mixed = field.type === 'number' && getMixed(field).length > 0
    const metrics = new Set(['filled', 'distinct'])
    if (!mixed && field.type !== 'text') {
      metrics.add('min')
      metrics.add('max')
      if (field.type === 'number') for (const agg of profileNumbers) metrics.add(agg)
    }
    const values = fieldStats(rows, field, metrics, true)
    const result = {
      key: field.key,
      filled: values.filled,
      distinct: values.distinct,
      placeholders: values.placeholders,
    }
    for (const agg of metrics) result[agg] = field.output(values[agg])
    if (field.type === 'number')
      Object.assign(result, { zeros: values.zeros, negative: values.negative })
    if (mixed) result.mixed = true
    return result
  })
  let repeatedGroups = 0
  let extraCopies = 0
  const typedFields = [...lookup.fields.values()]
  const counts = new Map()
  for (const row of rows) {
    const key = JSON.stringify(typedFields.map((field) => field.identity(row[field.key])))
    const previous = counts.get(key) ?? 0
    if (previous === 1) repeatedGroups += 1
    if (previous > 0) extraCopies += 1
    counts.set(key, previous + 1)
  }
  return { fields, duplicates: [repeatedGroups, extraCopies], total: rows.length }
}
