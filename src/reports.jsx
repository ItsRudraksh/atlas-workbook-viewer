import { useEffect, useState, useRef } from 'react'
import * as ec from 'echarts/core'
import { LineChart, BarChart, PieChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import {
  Plus,
  X,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ArrowRight,
  Download,
  Filter,
  TriangleAlert,
  ChartColumn,
  ChartSpline,
  ChartPie,
  ChevronRight,
  Search,
  ChevronDown,
} from 'lucide-react'
import {
  api,
  Busy,
  Empty,
  ErrorBox,
  useData,
  Fields,
  Options,
  Pager,
  period,
  day,
  num,
  amount,
  compact,
  grains,
  aggs,
  timeKey,
  title,
  short,
  exp,
  bill,
  country,
  cash,
  range,
  Country,
  Cell,
} from './ui'
ec.use([
  LineChart,
  BarChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  CanvasRenderer,
])
const palette = [
  '#3863ef',
  '#05a48b',
  '#865be5',
  '#e99b38',
  '#489ddf',
  '#e06a73',
  '#606b85',
  '#aa69a7',
  '#008685',
  '#c87743',
]
const get = (cols, k) => cols.find((c) => c.key === k)
function validAgg(c) {
  return Object.fromEntries(
    Object.entries(aggs).filter(
      ([k]) =>
        k !== 'count' &&
        (c?.type === 'number' || ['distinct', 'filled', 'missing', 'min', 'max'].includes(k)),
    ),
  )
}
export function Measure({ cols, m, set }) {
  const c = get(cols, m.key)
  return (
    <div className="flex measure">
      <select
        value={m.agg === 'count' ? '' : m.key}
        aria-label="Metric field"
        onChange={(e) => {
          let k = e.target.value
          set(
            k ? { key: k, agg: get(cols, k).type === 'number' ? 'sum' : 'distinct' } : { agg: 'count' },
          )
        }}
      >
        <Fields cols={cols} blank="Row count" />
      </select>
      {m.agg !== 'count' && (
        <select
          aria-label="Calculation"
          value={m.agg}
          onChange={(e) => set({ ...m, agg: e.target.value })}
        >
          <Options items={validAgg(c)} />
        </select>
      )}
    </div>
  )
}
const mlabel = (cols, m) => (m.agg === 'count' ? 'Rows' : aggs[m.agg] + ' · ' + short(get(cols, m.key)))
function val(m, cols, v, small = false) {
  if (v == null) return '—'
  const c = get(cols, m.key)
  if (['min', 'max'].includes(m.agg) && c?.type !== 'number')
    return c?.type === 'date' ? day(v) : String(v)
  const prefix = ['count', 'filled', 'missing', 'distinct', 'var_pop'].includes(m.agg) ? '' : cash(c)
  return small ? compact(v, 2, prefix) : prefix ? amount(v, prefix) : num(v, 5)
}
function groupLabel(g, c, v) {
  return v == null
    ? '(Blank)'
    : g.grain && g.grain !== 'value'
      ? period(v, g.grain)
      : c.type === 'date'
        ? day(v) + (String(v).length > 10 ? ' ' + String(v).slice(11, 19) : '')
        : [country, exp, 'Mode', 'Region', 'Indian Port', 'Importer Names', 'Foreign Port'].includes(
              c.name,
            )
          ? title(v)
          : String(v)
}
function groupFilter(g, v) {
  if (v == null) return { key: g.key, op: 'blank' }
  if (!g.grain || g.grain === 'value' || g.grain === 'day')
    return {
      key: g.key,
      op: g.grain !== 'day' && g.isDate && String(v).length > 10 ? 'timestamp' : 'eq',
      v,
    }
  const end = new Date(v + 'T00:00:00Z')
  if (g.grain === 'week') end.setUTCDate(end.getUTCDate() + 6)
  else end.setUTCMonth(end.getUTCMonth() + { year: 12, quarter: 3, month: 1 }[g.grain], 0)
  return { key: g.key, op: 'between', v, b: end.toISOString().slice(0, 10) }
}
function Plot({ labels, values, kind = 'bar', prefix = '', onPick, caption }) {
  const el = useRef(),
    chart = useRef(),
    pick = useRef(onPick)
  pick.current = onPick
  useEffect(() => {
    const c = (chart.current = ec.init(el.current, null, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(2, window.devicePixelRatio || 1),
    }))
    const ob = new ResizeObserver(() => c.resize())
    ob.observe(el.current)
    c.on('click', (p) => pick.current?.(p.dataIndex))
    return () => {
      ob.disconnect()
      c.dispose()
    }
  }, [])
  useEffect(() => {
    const pie = kind === 'pie',
      h = kind === 'h',
      line = kind === 'line',
      zoom = !pie && !h && labels.length > 35
    const value = {
      type: 'value',
      splitLine: { lineStyle: { color: '#e8ecf3', type: 'dashed' } },
      axisLabel: { formatter: (v) => compact(v, 1, prefix), fontSize: 11, color: '#637085' },
    }
    const cat = {
      type: 'category',
      data: labels,
      axisLabel: {
        width: h ? 134 : 95,
        overflow: 'truncate',
        fontSize: 11,
        color: '#57647b',
        hideOverlap: true,
        interval: h ? 0 : 'auto',
        rotate: !h && labels.some((x) => x.length > 9) ? 26 : 0,
      },
      axisTick: { show: false },
      axisLine: { show: false },
      inverse: h,
      boundaryGap: !line,
    }
    const series = pie
      ? {
          type: 'pie',
          radius: ['52%', '79%'],
          center: ['37%', '50%'],
          label: { show: false },
          itemStyle: { borderWidth: 2, borderColor: 'white' },
          data: labels.map((name, i) => ({ name, value: values[i] })),
        }
      : {
          type: line ? 'line' : 'bar',
          data: values,
          name: caption,
          showSymbol: values.length <= 40,
          symbol: 'circle',
          symbolSize: 6,
          barMaxWidth: h ? 16 : 44,
          lineStyle: { width: 2.5 },
          areaStyle: line
            ? {
                color: new ec.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#3863ef45' },
                  { offset: 1, color: '#3863ef02' },
                ]),
              }
            : undefined,
          itemStyle: { borderRadius: h ? [0, 4, 4, 0] : [4, 4, 0, 0] },
        }
    chart.current.setOption(
      {
        animation: false,
        color: palette,
        textStyle: { fontFamily: 'Inter, sans-serif' },
        tooltip: {
          trigger: pie ? 'item' : 'axis',
          renderMode: 'richText',
          confine: true,
          formatter: (p) => {
            const i = (Array.isArray(p) ? p[0] : p).dataIndex
            return (
              labels[i].slice(0, 65) +
              '\n' +
              (values[i] == null ? 'No value' : prefix ? amount(values[i], prefix) : num(values[i], 5))
            )
          },
        },
        ...(pie
          ? {
              legend: {
                orient: 'vertical',
                type: 'scroll',
                right: 0,
                top: 'center',
                width: 120,
                textStyle: { width: 110, overflow: 'truncate' },
                icon: 'circle',
              },
            }
          : {
              grid: { left: 6, right: 20, bottom: zoom ? 44 : 8, top: 18, containLabel: true },
              xAxis: h ? value : cat,
              yAxis: h ? cat : value,
              dataZoom: zoom
                ? [
                    { type: 'slider', bottom: 0, height: 20, startValue: 0, endValue: 34 },
                    { type: 'inside' },
                  ]
                : [],
            }),
        series: [series],
      },
      true,
    )
  }, [JSON.stringify([labels, values, kind, prefix, caption])])
  return (
    <div className="plot">
      <div className="chart" role="img" aria-label={caption} ref={el} />
      <button
        className="ico png"
        title="Download chart as PNG"
        onClick={() => {
          const link = document.createElement('a')
          link.href = chart.current.getDataURL({ pixelRatio: 2, backgroundColor: '#fff' })
          link.download = 'Atlas-chart.png'
          link.click()
        }}
      >
        <Download />
      </button>
    </div>
  )
}
function Kinds({ kind, set, allowPie = true }) {
  return (
    <div className="segment">
      {[
        ['bar', ChartColumn, 'Bar'],
        ['line', ChartSpline, 'Line'],
        ...(allowPie ? [['pie', ChartPie, 'Donut']] : []),
      ].map(([k, I, t]) => (
        <button
          key={k}
          aria-label={t + ' chart'}
          title={t + ' chart'}
          aria-pressed={k === kind}
          onClick={() => set(k)}
        >
          <I />
        </button>
      ))}
    </div>
  )
}
function ChartReport({ data, spec, cols, drill, kind, metric = 0 }) {
  const { rows, groups } = data,
    m = spec.metrics[metric],
    field = get(cols, m.key),
    n = spec.groups.length
  if (!rows.length) return <Empty>No groups match these filters.</Empty>
  if (['min', 'max'].includes(m.agg) && field.type !== 'number')
    return <Empty>This metric returns {field.type} values. Pick a numeric metric for a chart.</Empty>
  const labels = rows.map((r) =>
    spec.groups.map((g, i) => groupLabel(g, get(cols, g.key), r[i])).join(' / '),
  )
  const values = rows.map((r) => (r[n + metric] == null ? null : Number(r[n + metric])))
  if (
    kind === 'pie' &&
    (values.some((v) => v < 0) ||
      !values.some((v) => v > 0) ||
      !['sum', 'count', 'filled', 'missing'].includes(m.agg))
  )
    return <Empty>Donut charts need positive, additive values. Try a bar chart.</Empty>
  const prefix = ['count', 'distinct', 'filled', 'missing', 'var_pop'].includes(m.agg) ? '' : cash(field)
  return (
    <>
      <Plot
        {...{ labels, values, kind, prefix }}
        caption={mlabel(cols, m)}
        onPick={(i) =>
          drill(
            spec.groups.map((g, j) =>
              groupFilter({ ...g, isDate: timeKey(get(cols, g.key)) }, rows[i][j]),
            ),
          )
        }
      />
      {groups > rows.length && (
        <small>
          Showing {num(rows.length)} of {num(groups)} groups.{' '}
          {kind === 'pie' ? 'Shares reflect only the displayed groups.' : ''} Export the pivot for all
          groups.
        </small>
      )}
    </>
  )
}
export function Overview({ cols, q, conf, setConf, drill, summary, openPivot }) {
  const { dim, measure, grain, chart, other } = conf
  const patch = (v) => setConf({ ...conf, ...v })
  const named = (n) => cols.find((c) => c.name === n)
  const date = q.date,
    trend = date || dim
  const dims = [dim, other, ...[exp, 'HS Code', 'Indian Port', 'Region'].map((n) => named(n)?.key)]
    .filter((k, i, a) => k && a.indexOf(k) === i)
    .slice(0, 5)
  const specs = [
    {
      groups: [{ key: trend, grain: date ? grain : 'value' }],
      metrics: [measure],
      limit: date ? 2000 : 15,
      order: date ? 0 : 1,
      desc: !date,
    },
    ...dims.map((key) => ({
      groups: [{ key, grain: 'value' }],
      metrics: [measure, { agg: 'count' }],
      limit: 10,
      order: 1,
      desc: true,
    })),
  ]
  const { data, busy, error, retry } = useData({ ...q, action: 'reports', specs })
  const label = mlabel(cols, measure)
  return (
    <>
      <div className="reportControls">
        <Measure cols={cols} m={measure} set={(m) => patch({ measure: m })} />
        <label className="inline">
          Rank by
          <select value={dim} onChange={(e) => patch({ dim: e.target.value })}>
            <Fields cols={cols} />
          </select>
        </label>
        {date && (
          <label className="inline">
            Period
            <select value={grain} onChange={(e) => patch({ grain: e.target.value })}>
              <Options items={Object.fromEntries(Object.entries(grains).slice(1))} />
            </select>
          </label>
        )}
      </div>
      <ErrorBox text={error} retry={retry} />
      {busy ? (
        <Busy />
      ) : (
        data &&
        (data.total === 0 ? (
          <Empty>No matching records. Change your search or filters.</Empty>
        ) : (
          <div className="reportgrid">
            <section className="box plotbox">
              <div className="between wrap">
                <div>
                  <h3>{date ? 'Trend over time' : short(get(cols, trend))}</h3>
                  <small>{label}</small>
                </div>
                <Kinds kind={chart} set={(x) => patch({ chart: x })} allowPie={false} />
              </div>
              <ChartReport
                spec={specs[0]}
                data={data.reports[0]}
                cols={cols}
                drill={drill}
                kind={chart}
              />
              <div className="between wrap note">
                <span>
                  {date
                    ? summary?.low
                      ? range(summary.low, summary.high) + ' · Observed dates only'
                      : 'Records without dates appear as blank'
                    : 'No date field detected. Showing category totals.'}
                </span>
                <button className="bare" onClick={() => openPivot(specs[0])}>
                  View table
                  <ArrowRight />
                </button>
              </div>
            </section>
            {dims.map((key, i) => {
              const spec = specs[i + 1],
                r = data.reports[i + 1],
                c = get(cols, key)
              return (
                <section className="box plotbox" key={key}>
                  <div className="between">
                    <div>
                      <h3>{short(c)} ranking</h3>
                      <small>
                        {label} · {num(r.groups)} groups
                      </small>
                    </div>
                    <button className="ico" title="Open pivot table" onClick={() => openPivot(spec)}>
                      <ArrowUpRight />
                    </button>
                  </div>
                  {i === 0 ? (
                    <ChartReport spec={spec} data={r} cols={cols} drill={drill} kind="h" />
                  ) : i === 1 &&
                    ['count', 'sum'].includes(measure.agg) &&
                    r.groups <= 10 &&
                    r.rows.every((x) => +x[1] >= 0) ? (
                    <ChartReport spec={spec} data={r} cols={cols} drill={drill} kind="pie" />
                  ) : (
                    <div className="ranking">
                      {r.rows.map(([v, a, b], j) => (
                        <button
                          key={j}
                          title={String(v) + ' — ' + num(b) + ' rows'}
                          onClick={() => drill([groupFilter(spec.groups[0], v)])}
                        >
                          <span>{j + 1}</span>
                          <span>
                            {c.name === country && v ? (
                              <Country v={v} />
                            ) : (
                              groupLabel(spec.groups[0], c, v)
                            )}
                          </span>
                          <strong>{val(measure, cols, a)}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        ))
      )}
    </>
  )
}
function Matrix({ rows, spec, cols, metric, drill }) {
  const [a, b] = spec.groups,
    m = spec.metrics[metric],
    matrix = new Map(),
    heads = new Set()
  for (const [x, y, ...values] of rows) {
    if (!matrix.has(x)) matrix.set(x, new Map())
    matrix.get(x).set(y, values[metric])
    heads.add(y)
  }
  const labels = [...heads].sort()
  return (
    <div className="scroll">
      <table className="simple">
        <thead>
          <tr>
            <th>{short(get(cols, a.key))}</th>
            {labels.map((v, i) => (
              <th key={i}>{groupLabel(b, get(cols, b.key), v)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...matrix].map(([x, values], i) => (
            <tr key={i}>
              <td>{groupLabel(a, get(cols, a.key), x)}</td>
              {labels.map((v, j) => (
                <td key={j}>
                  {values.has(v) ? (
                    <button
                      className="bare"
                      onClick={() =>
                        drill([
                          groupFilter({ ...a, isDate: timeKey(get(cols, a.key)) }, x),
                          groupFilter({ ...b, isDate: timeKey(get(cols, b.key)) }, v),
                        ])
                      }
                    >
                      {val(m, cols, values.get(v))}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Pivot({ cols, q, spec, setSpec, drill, reset }) {
  const [kind, setKind] = useState('bar'),
    [metric, setMetric] = useState(0),
    [matrix, setMatrix] = useState(false)
  const { groups, metrics, offset, limit } = spec,
    n = groups.length,
    me = metric < metrics.length ? metric : 0
  const cross = matrix && n === 2
  const req = cross ? { ...spec, limit: 2000, offset: 0 } : spec
  const { data, busy, error, retry } = useData({ ...q, action: 'reports', specs: [req] })
  const report = data?.reports[0]
  function update(o) {
    setSpec({ ...spec, offset: 0, ...o })
  }
  function setGroup(i, g) {
    const a = groups.slice()
    if (g) a[i] = g
    else a.splice(i, 1)
    update({
      groups: a,
      order: timeKey(get(cols, a[0].key)) ? 0 : a.length,
      desc: !timeKey(get(cols, a[0].key)),
    })
  }
  function setMeasure(i, m) {
    const a = metrics.slice()
    if (m) a[i] = m
    else a.splice(i, 1)
    update({ metrics: a, order: n, desc: true })
    setMetric(0)
  }
  const spare = cols.find((c) => groups.every((g) => g.key !== c.key))
  return (
    <div className="pivotlayout">
      <aside className="box pcontrols">
        <div className="between">
          <h3>Build pivot</h3>
          <button
            className="bare"
            onClick={() => {
              setSpec(reset)
              setMatrix(false)
              setMetric(0)
            }}
          >
            Reset
          </button>
        </div>
        <h4>Group by</h4>
        {groups.map((g, i) => (
          <div className="controlrow" key={i}>
            <div className="stack">
              <select
                aria-label={'Grouping field ' + (i + 1)}
                value={g.key}
                onChange={(e) => {
                  const k = e.target.value
                  setGroup(i, { key: k, grain: timeKey(get(cols, k)) ? 'month' : 'value' })
                }}
              >
                <Fields cols={cols} />
              </select>
              {timeKey(get(cols, g.key)) && (
                <select
                  aria-label="Time period"
                  value={g.grain}
                  onChange={(e) => setGroup(i, { ...g, grain: e.target.value })}
                >
                  <Options items={grains} />
                </select>
              )}
            </div>
            {n > 1 && (
              <button className="ico" title="Remove group" onClick={() => setGroup(i, null)}>
                <X />
              </button>
            )}
          </div>
        ))}
        <button
          className="bare"
          disabled={!spare}
          onClick={() => setGroup(n, { key: spare.key, grain: 'value' })}
        >
          <Plus />
          Add field
        </button>
        <h4>Measures</h4>
        {metrics.map((m, i) => (
          <div className="controlrow" key={i}>
            <Measure cols={cols} m={m} set={(a) => setMeasure(i, a)} />
            {metrics.length > 1 && (
              <button className="ico" title="Remove measure" onClick={() => setMeasure(i, null)}>
                <X />
              </button>
            )}
          </div>
        ))}
        <button className="bare" onClick={() => setMeasure(metrics.length, { agg: 'count' })}>
          <Plus />
          Add measure
        </button>
        <p className="note">
          Select a result to inspect its records. Time groups start on the first day of each calendar
          period. Weeks start on Monday.
        </p>
      </aside>
      <div className="stack resultstack">
        <ErrorBox text={error} retry={retry} />
        {busy && <Busy />}
        {report && (
          <>
            <section className="box plotbox">
              <div className="between wrap">
                <select
                  aria-label="Chart metric"
                  value={me}
                  onChange={(e) => setMetric(+e.target.value)}
                >
                  {metrics.map((m, i) => (
                    <option key={i} value={i}>
                      {mlabel(cols, m)}
                    </option>
                  ))}
                </select>
                <Kinds kind={kind} set={setKind} />
              </div>
              <ChartReport
                spec={spec}
                data={{ ...report, rows: report.rows.slice(0, 100) }}
                cols={cols}
                metric={me}
                drill={drill}
                kind={kind}
              />
              <small>
                Chart uses the first 100 groups on this page. The table includes {num(report.groups)}{' '}
                groups across {num(data.total)} matching rows.
              </small>
            </section>
            {report.notices.map((t) => (
              <div className="info" key={t}>
                {t}
              </div>
            ))}
            <div className="box">
              <div className="between sectionhead">
                <h3>Pivot table</h3>
                {n === 2 && (
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={cross}
                      onChange={(e) => setMatrix(e.target.checked)}
                    />
                    Cross-tab
                  </label>
                )}
              </div>
              {cross ? (
                report.groups > 2000 ? (
                  <Empty>
                    This cross-tab has more than 2,000 combinations. Filter the scope or switch to the
                    grouped table to see and export all results.
                  </Empty>
                ) : (
                  <Matrix rows={report.rows} spec={spec} cols={cols} metric={me} drill={drill} />
                )
              ) : (
                <>
                  <div className="scroll">
                    <table className="simple">
                      <thead>
                        <tr>
                          {report.names.map((name, i) => {
                            const I = spec.order !== i ? ArrowUpDown : spec.desc ? ArrowDown : ArrowUp
                            return (
                              <th key={i}>
                                <button
                                  onClick={() =>
                                    update({ order: i, desc: spec.order === i ? !spec.desc : i >= n })
                                  }
                                >
                                  {i < n ? name : mlabel(cols, metrics[i - n])}
                                  <I />
                                </button>
                              </th>
                            )
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.map((r, i) => (
                          <tr
                            key={i}
                            tabIndex={0}
                            className="click"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.click()
                            }}
                            onClick={() =>
                              drill(
                                groups.map((g, j) =>
                                  groupFilter({ ...g, isDate: timeKey(get(cols, g.key)) }, r[j]),
                                ),
                              )
                            }
                          >
                            {r.map((v, j) => (
                              <td key={j}>
                                {j < n
                                  ? groupLabel(groups[j], get(cols, groups[j].key), v)
                                  : val(metrics[j - n], cols, v)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={n}>All matching rows</td>
                          {report.totals.map((v, i) => (
                            <td key={i}>{val(metrics[i], cols, v)}</td>
                          ))}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <Pager
                    what="groups"
                    total={report.groups}
                    offset={offset}
                    size={limit}
                    onChange={(offset, limit) => update({ offset, limit })}
                  />
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
export function Quality({ q, cols, selected, drill, changeView }) {
  const { data, error, busy, retry } = useData({ ...q, action: 'profile' }),
    [text, find] = useState('')
  const warnings = selected.flatMap((s) => s.warnings.map((w) => s.name + ' — ' + w))
  const fields = data?.fields || []
  const sums = (k) => fields.reduce((a, c) => a + (k === 'blank' ? data.total - c.filled : c[k] || 0), 0)
  return (
    <>
      <div className="box notes">
        <h3>Import notes</h3>
        {selected.map((s) => (
          <p key={s.id}>
            {s.filename} / {s.name} · {num(s.rows)} source records · {s.columns.length} fields ·{' '}
            {s.header ? 'Headers on row ' + s.header : 'No header row'}
          </p>
        ))}
        {warnings.map((w, i) => (
          <div key={i} className="caution">
            <TriangleAlert />
            {w}
          </div>
        ))}
      </div>
      <ErrorBox text={error} retry={retry} />
      {busy && <Busy text="Profiling every field and comparing full rows…" />}
      {data && (
        <>
          <div className="box notes">
            <div className="between wrap">
              <div>
                <h3>
                  {num(data.duplicates[1])} extra copies in {num(data.duplicates[0])} identical groups
                </h3>
                <p>
                  {num(sums('blank'))} blank cells and {num(sums('placeholders'))} placeholder values
                  across {num(data.total)} matching records.
                </p>
              </div>
              <div className="flex">
                {data.duplicates[1] > 0 && (
                  <>
                    <button onClick={() => changeView('repeated')}>Inspect repeats</button>
                    <button onClick={() => changeView('unique')}>Keep one copy</button>
                  </>
                )}
                {q.dups !== 'all' && (
                  <button onClick={() => changeView('all')}>Restore all copies</button>
                )}
              </div>
            </div>
            <p className="note">
              Exact matches compare every field. Placeholders include N/A, NA, #N/A, NULL, NONE, NIL, a
              dash and NOT AVAILABLE. Click a count to inspect its rows. Mixed units require a grouped
              pivot.
            </p>
          </div>
          <div className="box">
            <div className="sectionhead between wrap">
              <h3>Field profiles</h3>
              <input
                placeholder="Find a field…"
                type="search"
                value={text}
                onChange={(e) => find(e.target.value)}
              />
            </div>
            <div className="scroll">
              <table className="simple profile">
                <thead>
                  <tr>
                    {[
                      'Field',
                      'Type',
                      'Distinct',
                      'Blanks',
                      'Placeholders',
                      'Zeros',
                      'Negative',
                      'Minimum',
                      'Maximum',
                      'Sum',
                      'Mean',
                      'Median',
                      'Std. dev.',
                      'P25',
                      'P75',
                      'P95',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {fields.map((r, i) => {
                    const c = cols[i]
                    if (!c.name.toLowerCase().includes(text.toLowerCase())) return null
                    const inspect = (n, op, v) =>
                      n ? (
                        <button className="bare" onClick={() => drill([{ key: c.key, op, v }])}>
                          {num(n)}
                        </button>
                      ) : n === 0 ? (
                        '0'
                      ) : (
                        '—'
                      )
                    return (
                      <tr key={r.key}>
                        <td>{c.name}</td>
                        <td>{c.type}</td>
                        <td>{num(r.distinct)}</td>
                        <td>{inspect(data.total - r.filled, 'blank')}</td>
                        <td>{inspect(r.placeholders, 'placeholder')}</td>
                        <td>{inspect(r.zeros, 'eq', 0)}</td>
                        <td>{inspect(r.negative, 'lt', 0)}</td>
                        {['min', 'max', 'sum', 'avg', 'median', 'stddev_pop', 'p25', 'p75', 'p95'].map(
                          (k) => (
                            <td key={k} title={String(r[k] ?? '')}>
                              {r.mixed
                                ? 'Mixed units'
                                : r[k] == null
                                  ? '—'
                                  : c.type === 'date'
                                    ? day(r[k])
                                    : cash(c)
                                      ? amount(r[k], cash(c))
                                      : num(r[k], 5)}
                            </td>
                          ),
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  )
}
