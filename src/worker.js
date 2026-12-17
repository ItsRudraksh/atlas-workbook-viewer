import { summary, breakdown, profile } from './metrics.js'
import { filterRows, sortRows, facets } from './search.js'
import { createDirectory, directoryReport, filterDirectory } from './directory-data.js'
let sheets = [],
  scopeCache = null
async function init(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  const contents = JSON.parse(await new Response(stream).text())
  if (!contents.length) throw Error('The owner published an empty dataset.')
  for (const sheet of contents) {
    const { meta, rows } = sheet
    if (rows.length !== meta.rows) throw Error('Source counts do not match the published table.')
    for (let i = 0; i < rows.length; i++) {
      const values = rows[i],
        r = { _row: values[0], _src: 0 }
      for (let j = 0; j < meta.columns.length; j++) r[meta.columns[j].key] = values[j + 1]
      rows[i] = r
    }
  }
  sheets = contents
  return true
}
function getScope(p) {
  const sig = JSON.stringify([
    p.ids,
    p.q,
    p.mode,
    p.scope,
    p.filters,
    p.logic,
    p.constraints,
    p.date,
    p.start,
    p.end,
    p.selection,
    p.dups,
    p.directoryScope?.path,
  ])
  if (scopeCache?.sig === sig) return scopeCache
  const selected = p.ids.map((id) => sheets.find((s) => s.meta.id === id))
  if (!selected.length || selected.some((s) => !s))
    throw Error('Reopen a sheet in this shared workbook.')
  const columns = selected[0].meta.columns
  const all =
    selected.length === 1
      ? selected[0].rows
      : selected.flatMap(({ rows, meta }, i) => {
          const byName = new Map(meta.columns.map((c) => [c.name.toLowerCase(), c]))
          const map = columns.map((c) => byName.get(c.name.toLowerCase()))
          if (
            columns.length !== meta.columns.length ||
            map.some((x, j) => !x || x.type !== columns[j].type)
          )
            throw Error('Only compatible tables can be combined.')
          if (!i) return rows
          return rows.map((row) => {
            const r = { _row: row._row, _src: i }
            columns.forEach((c, j) => (r[c.key] = row[map[j].key]))
            return r
          })
        })
  const matching = filterRows(all, columns, p)
  const rows = p.directoryScope ? filterDirectory(matching, columns, p.directoryScope.path) : matching
  scopeCache = {
    sig,
    columns,
    rows,
    sources: selected.map(({ meta: m }) => m.filename + ' / ' + m.name),
  }
  return scopeCache
}
function records(scope, p) {
  const sig = JSON.stringify([p.sort, p.desc])
  if (scope.sortKey !== sig) {
    scope.sorted = sortRows(scope.rows, scope.columns, p)
    scope.sortKey = sig
  }
  return scope.sorted
}
function exportBlob(scope, p) {
  let names, rows
  if (p.directory) {
    const report = directoryReport(directoryIndex(scope), p.directory, true)
    names = [
      'Destination',
      'Buyer',
      'Supplier',
      'Buyer identity status',
      'Supplier identity status',
      'FOB in INR',
      'Shipment lines',
      'Distinct bill numbers',
      'Named buyer groups',
      'Named supplier groups',
      'Buyer withheld lines',
      'Buyer unavailable lines',
    ]
    const groups = report.trail.length === 3 ? [report.trail[2]] : report.items
    rows = groups.map((group) => {
      const { stats } = group
      const [country, buyer, supplier] = [...report.trail.slice(0, 2), group]
      return [
        country.label,
        buyer?.label,
        supplier?.label,
        buyer?.type,
        supplier?.type,
        stats.fob,
        stats.rows,
        stats.bills,
        stats.buyers,
        stats.suppliers,
        stats.withheld,
        stats.unidentified,
      ]
    })
  } else if (p.spec) {
    const report = breakdown(scope.rows, scope.columns, p.spec, true)
    names = report.names
    rows = report.rows
  } else {
    names = ['Source sheet', 'Source row', ...scope.columns.map((c) => c.name)]
    rows = records(scope, p)
  }
  const used = new Set()
  names = names.map((n) => {
    let label = n,
      i = 2
    while (used.has(label)) label = n + ' (' + i++ + ')'
    used.add(label)
    return label
  })
  const isJSON = p.format === 'json'
  const escape = (v) => {
    let s = String(v ?? '')
    if (typeof v === 'string' && /^(?:\s*[+=@-]|[\t\r\n])/.test(s) && !/^-\d+(\.\d+)?$/.test(s))
      s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  const blocks = [isJSON ? '[' : '\uFEFF' + names.map(escape).join(',') + '\r\n']
  let chunk = ''
  for (let i = 0; i < rows.length; i++) {
    let r = rows[i]
    if (!p.spec && !p.directory)
      r = [scope.sources[r._src], r._row, ...scope.columns.map((c) => r[c.key])]
    chunk += isJSON
      ? (i ? ',\n' : '') + JSON.stringify(Object.fromEntries(names.map((n, j) => [n, r[j]])))
      : r.map(escape).join(',') + '\r\n'
    if (chunk.length > 262144) {
      blocks.push(chunk)
      chunk = ''
    }
  }
  blocks.push(chunk + (isJSON ? ']' : ''))
  return new Blob(blocks, { type: isJSON ? 'application/json' : 'text/csv;charset=utf-8' })
}
function directoryIndex(scope) {
  return (scope.directory ??= createDirectory(scope.rows, scope.columns))
}
async function run(path, p) {
  if (path === 'init') return init(p)
  if (path === 'library') return { sheets: sheets.map((s) => s.meta), errors: [], elastic: false }
  const scope = getScope(p),
    { columns, rows } = scope
  if (path === 'export') return exportBlob(scope, p)
  if (path !== 'query') throw Error('This shared workbook is read-only.')
  if (p.action === 'directory') return directoryReport(directoryIndex(scope), p.directory)
  if (p.action === 'facets') return facets(rows, columns, p)
  if (p.action === 'reports')
    return { total: rows.length, reports: p.specs.map((x) => breakdown(rows, columns, x)) }
  if (p.action === 'profile') return (scope.profile ??= profile(rows, columns))
  const start = p.offset || 0
  const page = records(scope, p).slice(start, start + (p.limit || 50))
  const statsKey = JSON.stringify([p.cards, p.date])
  if (scope.statsKey !== statsKey) {
    scope.stats = summary(rows, columns, p)
    scope.statsKey = statsKey
  }
  return { ...scope.stats, total: rows.length, rows: page }
}
self.onmessage = async ({ data: { id, path, data } }) => {
  try {
    self.postMessage({ id, value: await run(path, data) })
  } catch (e) {
    self.postMessage({ id, error: e.message || 'Processing failed. Reload the page and try again.' })
  }
}
