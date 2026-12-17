import { useState, useEffect, useRef } from 'react'
import {
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plane,
  Ship,
  Truck,
  Container,
  TrainFront,
  Globe2,
  ChartNoAxesCombined,
  Factory,
  FileText,
  Boxes,
  Rows3,
  Hash,
  CalendarDays,
} from 'lucide-react'
import countries from 'i18n-iso-countries'
import en from 'i18n-iso-countries/langs/en.json'
countries.registerLocale(en)
export const usd = 'Total Value in USD (Exchange)',
  country = 'Foreign Country',
  exp = 'Exporter Names',
  bill = 'Bill No.',
  dates = 'Shipping Bill Date',
  inr = 'FOB in INR'
export const modes = {
  smart: 'Smart search',
  all: 'All words',
  any: 'Any word',
  phrase: 'Phrase',
  exact: 'Exact cell',
  fuzzy: 'Fuzzy',
  regex: 'Regex',
}
export const ops = {
  eq: 'Equals',
  neq: 'Does not equal',
  in: 'Is one of',
  notin: 'Is not one of',
  contains: 'Contains',
  excludes: 'Does not contain',
  starts: 'Starts with',
  ends: 'Ends with',
  gt: 'Greater than',
  gte: 'At least',
  lt: 'Less than',
  lte: 'At most',
  between: 'Between',
  blank: 'Is blank',
  present: 'Is filled',
  placeholder: 'Is a placeholder',
  regex: 'Regular expression',
}
export const aggs = {
  count: 'Row count',
  distinct: 'Distinct count',
  filled: 'Filled count',
  missing: 'Blank count',
  sum: 'Sum',
  avg: 'Average',
  median: 'Median',
  min: 'Minimum',
  max: 'Maximum',
  stddev_pop: 'Std. deviation',
  var_pop: 'Variance',
  p25: '25th percentile',
  p75: '75th percentile',
  p90: '90th percentile',
  p95: '95th percentile',
  p99: '99th percentile',
}
export const grains = {
  value: 'Exact value',
  day: 'Daily',
  week: 'Weekly',
  month: 'Monthly',
  quarter: 'Quarterly',
  year: 'Yearly',
}
export const names = {
  [inr]: 'FOB (INR)',
  [usd]: 'Value (USD)',
  [country]: 'Destination',
  [exp]: 'Exporter',
  [dates]: 'Bill date',
  [bill]: 'Bill no.',
  'HS Code': 'HS code',
  'Product Description': 'Product description',
  'Indian Port': 'Indian port',
  'Importer Names': 'Importer',
  'Foreign Port': 'Foreign port',
  'Unit Quantity': 'Unit',
}
export const short = (c) => (Object.hasOwn(names, c?.name) ? names[c.name] : c?.name || '')
export const num = (v, d = 2, fix = 0) =>
  v == null
    ? '—'
    : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: fix })
const currency = (symbol) => (symbol === '₹' ? 'INR' : 'USD')
const locale = (symbol) => (symbol === '₹' ? 'en-IN' : 'en-US')
export const amount = (v, symbol) =>
  v == null
    ? '—'
    : new Intl.NumberFormat(locale(symbol), { style: 'currency', currency: currency(symbol) }).format(v)
export function compact(v, dp = 2, symbol = '') {
  if (v == null) return '—'
  const n = Number(v)
  if (symbol === '₹') {
    const [divisor, suffix] =
      Math.abs(n) >= 1e7 ? [1e7, ' cr'] : Math.abs(n) >= 1e5 ? [1e5, ' lakh'] : [1, '']
    return (
      new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 0,
        maximumFractionDigits: dp,
      }).format(n / divisor) + suffix
    )
  }
  return n.toLocaleString('en-US', {
    ...(symbol ? { style: 'currency', currency: currency(symbol), minimumFractionDigits: 0 } : {}),
    notation: 'compact',
    maximumFractionDigits: dp,
  })
}
export const day = (v, year = true) =>
  v
    ? new Date(String(v).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: year ? 'numeric' : undefined,
        timeZone: 'UTC',
      })
    : '—'
export const range = (a, b) =>
  a && b
    ? day(a, a.slice(0, 4) !== b.slice(0, 4)) + ' – ' + day(b)
    : a
      ? 'From ' + day(a)
      : b
        ? 'Until ' + day(b)
        : 'All dates'
export const title = (v) =>
  String(v).replace(/\b[A-Z]{2,}\b/g, (t) =>
    [
      'LLP',
      'USA',
      'UK',
      'UAE',
      'ICD',
      'SEZ',
      'JNPT',
      'PVT',
      'SRF',
      'USA',
      'LLC',
      'LCS',
      'BASF',
      'UPL',
    ].includes(t)
      ? t
      : t[0] + t.slice(1).toLowerCase(),
  )
export const period = (v, g) =>
  v == null
    ? '(Blank)'
    : g == 'year'
      ? v.slice(0, 4)
      : g == 'quarter'
        ? 'Q' + Math.ceil(Number(v.slice(5, 7)) / 3) + ' ' + v.slice(0, 4)
        : g == 'month'
          ? day(v).slice(2)
          : g && g != 'value'
            ? day(v)
            : String(v)
export const cash = (c) => (c?.name === inr ? '₹' : c?.name === usd ? '$' : '')
export const timeKey = (c) => c?.type === 'date'
export const idOf = (r) => r._src + ':' + r._row
export function useDebounce(val, ms = 260) {
  let [s, set] = useState(val)
  useEffect(() => {
    let h = setTimeout(() => set(val), ms)
    return () => clearTimeout(h)
  }, [val, ms])
  return s
}
import { api } from './session'
export { api }
export function useData(body, enabled = true, retainData = false) {
  const [s, set] = useState({ busy: true }),
    [tick, retry] = useState(0)
  const sig = JSON.stringify(body)
  useEffect(() => {
    if (!enabled) return
    const ac = new AbortController()
    set((previous) => ({ busy: true, ...(retainData ? { data: previous.data } : {}) }))
    api('query', body, ac.signal)
      .then((data) => {
        if (!ac.signal.aborted) set({ data, busy: false })
      })
      .catch((e) => {
        if (!ac.signal.aborted) set({ busy: false, error: e.message })
      })
    return () => ac.abort()
  }, [sig, enabled, tick, retainData])
  return { ...s, retry: () => retry((x) => x + 1) }
}
export function ErrorBox({ text, retry, close }) {
  return text ? (
    <div role="alert" className="alert">
      <AlertCircle size={18} />
      <span>{text}</span>
      {retry && <button onClick={retry}>Retry</button>}
      {close && (
        <button aria-label="Dismiss" className="ico" onClick={close}>
          <X />
        </button>
      )}
    </div>
  ) : null
}
export function Busy({ text = 'Calculating matching records…' }) {
  return (
    <div className="loading" role="status">
      <div className="loadbar" />
      {text}
    </div>
  )
}
export function Empty({ children }) {
  return <div className="empty">{children}</div>
}
export function Panel({ title, children, close, wide = false, footer, side = false }) {
  const el = useRef()
  useEffect(() => {
    const d = el.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={el}
      aria-label={title}
      className={(wide ? 'wide ' : '') + (side ? 'side' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="inside">
        <div className="panelhead">
          <h2>{title}</h2>
          <button className="ico" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="panelbody">{children}</div>
        {footer && <div className="panelfoot">{footer}</div>}
      </div>
    </dialog>
  )
}
export function Options({ items }) {
  return Object.entries(items).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ))
}
export function Fields({ cols, blank }) {
  return (
    <>
      {blank && <option value="">{blank}</option>}
      {cols.map((c) => (
        <option key={c.key} value={c.key}>
          {c.name}
        </option>
      ))}
    </>
  )
}
export function Pager({ total, offset, size, onChange, what = 'rows' }) {
  let page = Math.floor(offset / size) + 1,
    n = Math.ceil(total / size) || 1
  const [jump, set] = useState(String(page))
  useEffect(() => set(String(page)), [page, total])
  function go(p) {
    const j = Math.min(n, Math.max(1, parseInt(p) || 1))
    set(String(j))
    onChange((j - 1) * size, size)
  }
  return (
    <div className="pager">
      <span>
        {total ? num(offset + 1) + '–' + num(Math.min(offset + size, total)) : '0'} of{' '}
        <b>{num(total)}</b> {what}
      </span>
      <div className="flex">
        <select aria-label="Rows per page" value={size} onChange={(e) => onChange(0, +e.target.value)}>
          {[25, 50, 100, 250, 500].map((n) => (
            <option key={n} value={n}>
              {n} per page
            </option>
          ))}
        </select>
        <button className="ico" title="First page" onClick={() => go(1)} disabled={page === 1}>
          <ChevronsLeft />
        </button>
        <button className="ico" title="Previous page" onClick={() => go(page - 1)} disabled={page === 1}>
          <ChevronLeft />
        </button>
        <input
          className="jump"
          aria-label="Page number"
          value={jump}
          onChange={(e) => set(e.target.value)}
          onBlur={() => go(jump)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur()
          }}
        />
        <span>of {num(n)}</span>
        <button className="ico" title="Next page" onClick={() => go(page + 1)} disabled={page >= n}>
          <ChevronRight />
        </button>
        <button className="ico" title="Last page" onClick={() => go(n)} disabled={page >= n}>
          <ChevronsRight />
        </button>
      </div>
    </div>
  )
}
const flags = {
  'KOREA REPUBLIC OF': 'KR',
  'KOREA DEMOCRATIC PEOPLES REPUBLIC OF': 'KP',
  VIETNAM: 'VN',
  RUSSIA: 'RU',
  TAIWAN: 'TW',
  TURKEY: 'TR',
  'CONGO DEMOCRATIC REPUBLIC OF': 'CD',
  IRAN: 'IR',
  'CZECH REPUBLIC': 'CZ',
  'UNITED STATES': 'US',
  UAE: 'AE',
  SYRIA: 'SY',
  TANZANIA: 'TZ',
  'HONG KONG': 'HK',
  MACAU: 'MO',
  BOLIVIA: 'BO',
  VENEZUELA: 'VE',
  LAOS: 'LA',
  MOLDOVA: 'MD',
  BRUNEI: 'BN',
}
export function Country({ v }) {
  const cc = Object.hasOwn(flags, String(v).toUpperCase())
    ? flags[String(v).toUpperCase()]
    : countries.getAlpha2Code(String(v), 'en')
  return (
    <span className="country">
      {cc && /^[A-Z]{2}$/.test(cc) ? <img alt="" src={'/static/flags/' + cc + '.svg'} /> : <Globe2 />}
      <span>{title(v)}</span>
    </span>
  )
}
export function Cell({ c, v, full = false }) {
  if (v == null) return <span className="muted">—</span>
  if (full) return String(v)
  if (c.name === country) return <Country v={v} />
  if (c.name === 'Mode') {
    const Icon =
      new Map([
        ['AIR', Plane],
        ['SEA', Ship],
        ['ROAD', Truck],
        ['ICD', Container],
        ['LCS', TrainFront],
      ]).get(v) || Boxes
    return (
      <span className={'mode m' + String(v).replace(/[^A-Za-z]/g, '')}>
        <Icon />
        {title(v)}
      </span>
    )
  }
  if (c.type === 'date') return day(v) + (String(v).length > 10 ? ' ' + String(v).slice(11, 19) : '')
  if (c.type === 'number') return cash(c) ? amount(v, cash(c)) : num(v, 8)
  if (c.name === bill) return <span className="bill">{v}</span>
  if ([exp, 'Importer Names', 'Indian Port', 'Foreign Port', 'Region'].includes(c.name)) return title(v)
  if (c.name === 'HS Code') return <span className="code">{v}</span>
  return v
}
function Spark({ a, color, id }) {
  if (a.length < 2) return null
  const vals = a.map((x) => (x == null ? 0 : Number(x))),
    lo = Math.min(...vals),
    diff = Math.max(...vals) - lo || 1
  const points = vals.map((v, i) => [(i * 102) / (a.length - 1) + 1, 35 - (29 * (v - lo)) / diff])
  const d = points.map(([x, y], i) => (i ? 'L' + x + ' ' + y : 'M' + x + ' ' + y)).join(' ')
  return (
    <svg className="spark" viewBox="0 0 104 43" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={'fill' + id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".20" />
          <stop offset="1" stopColor={color} stopOpacity=".015" />
        </linearGradient>
      </defs>
      <path d={d + ' L103 43 L1 43Z'} fill={'url(#fill' + id + ')'} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.85"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}
export function Cards({ data, cards, onOpen }) {
  return (
    <div className="metrics">
      {cards.map((m, i) => {
        const Icon = [ChartNoAxesCombined, FileText, Factory, Globe2][i],
          color = ['#3866f6', '#8552ec', '#00a483', '#e98526'][i],
          v = data?.stats?.[i],
          exact = m.prefix ? amount(v, m.prefix) : num(v, 6)
        return (
          <button
            className="metric"
            key={i}
            onClick={() => onOpen(i)}
            style={{ '--tone': color }}
            title={
              m.label +
              ' • ' +
              (v == null ? 'No value' : exact) +
              (data?.spark?.length ? ' • By ' + data.grain : '')
            }
          >
            <div className="metrictext">
              <span>
                <Icon />
                {m.label}
              </span>
              <strong>
                {!data
                  ? '…'
                  : v == null
                    ? '—'
                    : Math.abs(Number(v)) >= (m.prefix === '₹' ? 1e5 : 1e6)
                      ? compact(v, m.prefix === '₹' ? 2 : 3, m.prefix)
                      : exact}
              </strong>
            </div>
            {data?.spark?.length > 1 && (
              <Spark a={data.spark.map((row) => row[i + 1])} id={i} color={color} />
            )}
          </button>
        )
      })}
    </div>
  )
}
export function defaults(s) {
  const cols = s.columns,
    first = cols[0],
    get = (n) => cols.find((c) => c.name === n),
    date = cols.find(timeKey)?.key || '',
    byName = (n) => get(n)?.key
  const primaryCurrency = [inr, usd].map(get).find((c) => c?.type === 'number')
  const trade = Boolean(primaryCurrency && [bill, exp, country].every(get))
  const value =
    primaryCurrency ||
    cols.find((c) => c.type === 'number' && !/year|rate|quantity| in fc/i.test(c.name))
  const secondaryCurrency = get(usd)
  const dim = trade ? get(country) : cols.find((c) => c.type === 'text') || first
  const measure = value ? { agg: 'sum', key: value.key } : { agg: 'count' }
  const cards = trade
    ? [
        { ...measure, label: 'Total ' + short(value), prefix: cash(value) },
        ...[bill, exp, country].map((n, i) => ({
          key: byName(n),
          agg: 'distinct',
          label: ['Shipping bills', 'Exporters', 'Destinations'][i],
        })),
      ]
    : [
        { agg: 'count', label: 'Total rows' },
        ...(value
          ? [
              { ...measure, label: 'Total ' + value.name, prefix: cash(value) },
              { key: value.key, agg: 'avg', label: 'Average ' + value.name, prefix: cash(value) },
            ]
          : []),
        ...cols
          .filter((c) => c.type !== 'number')
          .map((c) => ({ key: c.key, agg: 'distinct', label: 'Unique ' + c.name })),
      ].slice(0, 4)
  const ordered = [
    bill,
    dates,
    exp,
    country,
    'HS Code',
    primaryCurrency?.name,
    'Mode',
    'Indian Port',
    'Product Description',
    'Importer Names',
    'Foreign Port',
    'Quantity',
    'Unit Quantity',
    ...(primaryCurrency?.name === inr ? [usd] : []),
    'Region',
  ]
    .map(byName)
    .filter(Boolean)
  const visible = trade ? ordered.slice(0, 8) : cols.slice(0, 24).map((c) => c.key)
  const pivot = {
    groups: [{ key: dim.key, grain: 'value' }],
    metrics: [
      measure,
      ...(value?.name === inr && secondaryCurrency?.type === 'number'
        ? [{ key: secondaryCurrency.key, agg: 'sum' }]
        : []),
      ...(value ? [{ agg: 'count' }] : []),
      ...(trade ? [{ agg: 'distinct', key: byName(bill) }] : []),
    ],
    order: 1,
    desc: true,
    limit: 50,
    offset: 0,
  }
  return {
    query: {
      ids: [s.id],
      date,
      q: '',
      mode: 'smart',
      scope: '',
      filters: [],
      start: '',
      end: '',
      logic: 'all',
      dups: 'all',
    },
    cards,
    visible,
    pivot,
    dim: dim.key,
    measure,
    trade,
  }
}
