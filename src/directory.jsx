import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Building2,
  ChevronRight,
  CircleHelp,
  Download,
  FileText,
  Globe2,
  IndianRupee,
  Package,
  Search,
  ShieldQuestion,
  Truck,
} from 'lucide-react'
import {
  amount,
  api,
  Busy,
  compact,
  Country,
  day,
  Empty,
  ErrorBox,
  num,
  Pager,
  title,
  useData,
  useDebounce,
} from './ui'
import './directory.css'

const requiredFields = ['Foreign Country', 'Importer Names', 'Exporter Names', 'FOB in INR', 'Bill No.']
const names = ['Destination', 'Buyer', 'Supplier']
const searchable = ['destinations', 'buyers', 'suppliers']
const allBuyers = '1:all:'

export function directoryAvailable(columns) {
  return requiredFields.every((field) =>
    columns.some(
      (c) =>
        c.name.trim().toLowerCase() === field.toLowerCase() &&
        (field !== 'FOB in INR' || c.type === 'number'),
    ),
  )
}
function label(group, depth) {
  if (group.id === allBuyers) return 'All buyers'
  if (group.type === 'unknown')
    return ['Destination unavailable', 'Buyer unidentified', 'Supplier unidentified'][depth]
  if (group.type === 'withheld') return 'Buyer withheld'
  return depth === 0 ? title(group.label) : group.label
}
export function Quantities({ stats, visible = 2 }) {
  const values = stats.quantities || []
  if (!values.length) return <span className="muted">—</span>
  const entry = ({ unit, quantity }) => (
    <span className="dir-unit" key={unit} title={quantity + ' ' + unit}>
      <span>{num(quantity, 4)}</span>
      <small>{unit}</small>
    </span>
  )
  return (
    <div className="dir-unit-list">
      {values.slice(0, visible).map(entry)}
      {values.length > visible && (
        <details>
          <summary>{values.length - visible} more units</summary>
          {values.slice(visible).map(entry)}
        </details>
      )}
    </div>
  )
}
function QuantityTotals({ stats }) {
  return (
    <section className="box dir-total-quantity" aria-label="Total quantity by unit">
      <div>
        <h3>
          <Package />
          Total quantity by unit
        </h3>
        <p>
          {stats.missingQuantityRows
            ? num(stats.missingQuantityRows) + ' lines without both a quantity and a unit'
            : 'Quantities are shown separately for each recorded unit.'}
        </p>
      </div>
      <Quantities stats={stats} visible={5} />
    </section>
  )
}
function Rates({ rates }) {
  if (!rates?.rows) return <span className="muted">No comparable rates</span>
  return (
    <span
      className="dir-rate"
      title={num(rates.rows) + ' eligible lines; ' + num(rates.excluded) + ' excluded'}
    >
      <strong>{amount(rates.weighted, '₹')} avg</strong>
      <small>
        {amount(rates.min, '₹')} min · {amount(rates.max, '₹')} max
      </small>
    </span>
  )
}
function ComparisonControls({ options, settings, update }) {
  return (
    <section className="box dir-comparison" aria-label="Quantity and price comparison">
      <div>
        <h3>Compare quantities and rates</h3>
        <p>
          {settings.unit && settings.hs
            ? 'INR rates use the recorded unit price. The average is weighted by positive shipment quantities.'
            : 'Choose one unit and one HS code to see minimum, weighted average, and maximum INR rates.'}
        </p>
      </div>
      <div className="dir-compare-fields">
        {[
          ['unit', 'Quantity unit', 'All units', options?.units],
          ['hs', 'HS code', 'All HS codes', options?.hs],
        ].map(([field, caption, hint, choices]) => (
          <label key={field}>
            {caption}
            <select
              aria-label={caption}
              value={settings[field] || ''}
              onChange={(e) => update({ [field]: e.target.value })}
            >
              <option value="">{hint}</option>
              {settings[field] && !choices?.some(({ value }) => value === settings[field]) && (
                <option value={settings[field]}>{settings[field]}</option>
              )}
              {choices?.map(({ value }) => (
                <option value={value} key={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Compare by period
          <select
            aria-label="Compare by period"
            value={settings.grain || ''}
            onChange={(e) => update({ grain: e.target.value })}
          >
            <option value="">Off</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
        </label>
        {(settings.unit || settings.hs || settings.grain) && (
          <button className="bare" onClick={() => update({ unit: '', hs: '', grain: '' })}>
            Reset comparison
          </button>
        )}
      </div>
    </section>
  )
}
function PeriodTable({ periods, settings, selectPeriod, exportPeriods, busy }) {
  if (!settings.grain) return null
  return (
    <section className="box dir-periods" aria-label="Period comparison">
      <header>
        <div>
          <h3>Period comparison</h3>
          <p>
            Only periods with matching records appear. Choose a period to see its buyers and suppliers.
          </p>
        </div>
        <button onClick={exportPeriods} disabled={!periods?.length || busy}>
          <Download />
          Export periods
        </button>
      </header>
      {periods?.length ? (
        <div className="dir-scroll">
          <table className="dir-table">
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">FOB in INR</th>
                <th scope="col">Quantity by unit</th>
                <th scope="col">Shipment lines</th>
                {settings.unit && settings.hs && <th scope="col">INR per {settings.unit}</th>}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period.start}>
                  <th scope="row">
                    <button className="bare" onClick={() => selectPeriod(period)} disabled={busy}>
                      {day(period.start)} – {day(period.end)}
                    </button>
                  </th>
                  <td>{amount(period.stats.fob, '₹')}</td>
                  <td>
                    <Quantities stats={period.stats} />
                  </td>
                  <td>{num(period.stats.rows)}</td>
                  {settings.unit && settings.hs && (
                    <td>
                      <Rates rates={period.stats.rates} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="dir-no-periods">
          {busy ? 'Calculating period totals…' : 'No periods match the current filters.'}
        </p>
      )}
    </section>
  )
}
function Metric({ icon: Icon, label, value, exact, caption, accent = false }) {
  return (
    <div className={'dir-kpi' + (accent ? ' dir-kpi-main' : '')} title={exact}>
      <div className="dir-kpi-label">
        <Icon />
        <span>{label}</span>
      </div>
      <strong>{value}</strong>
      <small>{caption}</small>
    </div>
  )
}
function DirectoryMetrics({ stats, depth, details }) {
  const third =
    depth === 3
      ? ['Quantity units', details.quantities.length, 'Quantities kept separate by unit']
      : depth === 2
        ? ['Distinct bill numbers', stats.bills, 'Within this buyer group']
        : ['Named buyer groups', stats.buyers, 'Grouped by name and destination']
  return (
    <div className="dir-metrics">
      <Metric
        icon={IndianRupee}
        label="FOB in INR"
        value={compact(stats.fob, 2, '₹')}
        exact={amount(stats.fob, '₹')}
        caption="Recorded export value"
        accent
      />
      <Metric
        icon={FileText}
        label="Shipment lines"
        value={num(stats.rows)}
        caption={depth === 2 ? 'Matching source rows' : num(stats.bills) + ' distinct bill numbers'}
      />
      <Metric
        icon={depth === 3 ? Package : depth === 2 ? FileText : Building2}
        label={third[0]}
        value={num(third[1])}
        caption={third[2]}
      />
      <Metric
        icon={Truck}
        label="Named suppliers"
        value={num(stats.suppliers)}
        caption="Grouped by exporter name"
      />
    </div>
  )
}
function Visibility({ stats }) {
  const known = stats.rows - stats.withheld - stats.unidentified
  const parts = [
    ['Named buyer', known, 'named'],
    ['Buyer withheld', stats.withheld, 'withheld'],
    ['Buyer unidentified', stats.unidentified, 'missing'],
  ]
  return (
    <aside className="box dir-aside">
      <h3>Buyer visibility</h3>
      <p>How buyers are recorded in the matching shipment lines.</p>
      <div className="dir-meter" aria-hidden="true">
        {parts.map(([text, n, tone]) =>
          n > 0 ? <span key={text} className={tone} style={{ flexGrow: n, flexBasis: 0 }} /> : null,
        )}
      </div>
      <dl>
        {parts.map(([text, n, tone]) => (
          <div key={text}>
            <dt>
              <i className={tone} />
              {text}
            </dt>
            <dd>{num(n)}</dd>
          </div>
        ))}
      </dl>
      <div className="dir-method">
        <CircleHelp />
        <p>“To Order” lines stay in trade totals. Buyer counts include named groups only.</p>
      </div>
    </aside>
  )
}
function Relationship({ data }) {
  const { trail, details } = data
  return (
    <div className="dir-detail">
      <div className="box dir-addresses">
        {[
          [trail[1], 1, details.buyerAddresses],
          [trail[2], 2, details.supplierAddresses],
        ].map(([group, depth, addresses]) => (
          <section key={depth}>
            <small>{names[depth]}</small>
            <h3>{label(group, depth)}</h3>
            <h4>Addresses in the matching records</h4>
            {group.type !== 'known' ? (
              <p className="muted">
                {group.id === allBuyers
                  ? 'This view includes every buyer group.'
                  : 'No confirmed company address for this group.'}
              </p>
            ) : addresses.length ? (
              <ul>
                {addresses.map((address) => (
                  <li key={address}>{address}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">No address recorded.</p>
            )}
          </section>
        ))}
      </div>
      <div className="box dir-quantities">
        <h3>
          <Package /> Quantity by unit
        </h3>
        <div className="dir-scroll">
          <table className="dir-table">
            <thead>
              <tr>
                <th scope="col">Unit</th>
                <th scope="col">Quantity</th>
                <th scope="col">Shipment lines</th>
              </tr>
            </thead>
            <tbody>
              {details.quantities.map(({ unit, quantity, rows }) => (
                <tr key={unit}>
                  <td>{unit}</td>
                  <td title={quantity}>{num(quantity, 6)}</td>
                  <td>{num(rows)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!details.quantities.length && (
          <p className="muted">No rows with a recorded quantity and unit.</p>
        )}
        <p className="note">Quantities are totaled separately for each recorded unit.</p>
      </div>
    </div>
  )
}
function EntityTable({ items, depth, choose, rateUnit }) {
  const max = Math.max(0, ...items.map((group) => Number(group.stats.fob) || 0))
  return (
    <div className="dir-scroll">
      <table className="dir-table">
        <thead>
          <tr>
            <th scope="col">{names[depth]}</th>
            <th scope="col">FOB in INR</th>
            <th scope="col">Quantity by unit</th>
            {rateUnit && <th scope="col">INR per {rateUnit}</th>}
            <th scope="col">Lines</th>
            {depth === 0 && <th scope="col">Named buyers</th>}
            {depth < 2 && <th scope="col">Named suppliers</th>}
            {depth === 2 && <th scope="col">Distinct bills</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((group) => {
            const { stats } = group
            const name = label(group, depth)
            const rank =
              max && stats.fob ? Math.max(0, Math.min(100, (100 * Number(stats.fob)) / max)) : 0
            return (
              <tr key={group.id}>
                <th scope="row">
                  <button className="dir-entity" aria-label={name} onClick={() => choose(group.id)}>
                    {depth === 0 && group.type === 'known' ? (
                      <Country v={group.label} />
                    ) : (
                      <>
                        <span className={'dir-party ' + group.type}>
                          {group.type === 'withheld' ? (
                            <ShieldQuestion />
                          ) : depth === 0 ? (
                            <Globe2 />
                          ) : depth === 1 ? (
                            <Building2 />
                          ) : (
                            <Truck />
                          )}
                        </span>
                        <span>{name}</span>
                      </>
                    )}
                    <ChevronRight className="dir-chevron" aria-hidden="true" />
                  </button>
                </th>
                <td className="dir-money">
                  <span>{amount(stats.fob, '₹')}</span>
                  {rank > 0 && <i aria-hidden="true" style={{ width: rank + '%' }} />}
                </td>
                <td>
                  <Quantities stats={stats} />
                </td>
                {rateUnit && (
                  <td>
                    <Rates rates={stats.rates} />
                  </td>
                )}
                <td>{num(stats.rows)}</td>
                {depth === 0 && <td>{num(stats.buyers)}</td>}
                {depth < 2 && <td>{num(stats.suppliers)}</td>}
                {depth === 2 && <td>{num(stats.bills)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
export function Directory({ q, path, setPath, openRows, settings, update, seed, selectPeriod }) {
  const [search, setSearch] = useState(seed || '')
  const [sort, setSort] = useState('fob')
  const [offset, setOffset] = useState(0)
  const [limit, setLimit] = useState(25)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const depth = path.length
  const searchMode = searchable[depth]
  const term = useDebounce(search, 230)
  const scoped = { ...q, directoryScope: null }
  const directory = { path, search: term, sort, offset, limit, ...settings }
  const { data, error, busy, retry } = useData({ ...scoped, action: 'directory', directory }, true, true)
  useEffect(() => {
    if (!busy && data && offset >= data.total && offset) setOffset(0)
  }, [data, offset, busy])
  useEffect(() => {
    setSearch(seed || '')
    setOffset(0)
  }, [seed])
  function navigate(next) {
    setOffset(0)
    setSearch('')
    setExportError('')
    setPath(next)
  }
  async function exportSummary(periods = false) {
    setExporting(true)
    setExportError('')
    try {
      const blob = await api('export', {
        ...scoped,
        format: 'csv',
        directory: { ...directory, periods },
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = periods ? 'Atlas-trade-periods.csv' : 'Atlas-trade-directory.csv'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setExportError(e.message)
    } finally {
      setExporting(false)
    }
  }
  const trail = data?.trail || []
  const current = trail.length === depth && trail.every((entry, i) => entry.id === path[i])
  const heading =
    depth === 0
      ? 'Destinations'
      : !current
        ? names[depth - 1]
        : depth === 1
          ? 'Buyers in ' + label(trail[0], 0)
          : depth === 2
            ? trail[1].id === allBuyers
              ? 'Suppliers in ' + label(trail[0], 0)
              : 'Suppliers for ' + label(trail[1], 1)
            : 'Supplier relationship'
  return (
    <section className="directory" aria-label="Trade directory results">
      <div className="dir-crumbs" aria-label="Directory path">
        {depth === 0 ? (
          <span className="dir-current">
            <Globe2 /> All destinations
          </span>
        ) : (
          <button className="bare" onClick={() => navigate([])}>
            <Globe2 /> All destinations
          </button>
        )}
        {trail.map((entry, i) => (
          <div key={entry.id}>
            <ChevronRight aria-hidden="true" />
            {i + 1 === depth ? (
              <span className="dir-current" aria-current="location">
                {label(entry, i)}
              </span>
            ) : (
              <button className="bare" onClick={() => navigate(path.slice(0, i + 1))}>
                {label(entry, i)}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="dir-heading">
        <div>
          <h2>{heading}</h2>
          <p>
            {depth === 0
              ? 'Choose a destination to see its buyers and suppliers.'
              : depth === 1
                ? 'Choose a buyer to see its suppliers, or see all suppliers for this destination.'
                : depth === 2
                  ? 'Choose a supplier to inspect the relationship.'
                  : 'Recorded addresses, quantities, and shipment rows for this relationship.'}
          </p>
        </div>
        <div className="dir-actions">
          <button
            onClick={() => exportSummary()}
            disabled={!data || busy || !current || exporting || (depth < 3 && !data.total)}
          >
            <Download /> {exporting ? 'Exporting…' : 'Export summary'}
          </button>
          {depth === 1 && current && (
            <button onClick={() => navigate([...path, allBuyers])} disabled={busy}>
              <Truck /> All suppliers in this destination
            </button>
          )}
          {depth > 0 && (
            <button
              className="primary"
              disabled={!data?.stats.rows || busy || !current}
              onClick={() =>
                openRows(path, trail.map((entry, i) => label(entry, i)).join(' / '), settings)
              }
            >
              View source rows <ArrowRight />
            </button>
          )}
        </div>
      </div>
      <ErrorBox text={error || exportError} retry={error ? retry : undefined} />
      {data?.searchApproximate && (
        <p className="dir-suggestions">Matching shipment rows include spelling variants.</p>
      )}
      {data && current && <DirectoryMetrics stats={data.stats} depth={depth} details={data.details} />}
      {data && current && <QuantityTotals stats={data.stats} />}
      <ComparisonControls options={data?.options} settings={settings} update={update} />
      {data && current && settings.unit && settings.hs && (
        <section className="box dir-scope-rates" aria-label="Comparable INR rates">
          <div>
            <h3>Rates for HS {settings.hs}</h3>
            <p>
              INR per {settings.unit} · {num(data.stats.rates?.rows || 0)} eligible of{' '}
              {num(data.stats.rows)} lines
            </p>
          </div>
          {data.hasRateField ? (
            <Rates rates={data.stats.rates} />
          ) : (
            <span className="muted">This worksheet does not contain Unit Rate in INR.</span>
          )}
        </section>
      )}
      <PeriodTable
        periods={current ? data?.periods : []}
        settings={settings}
        selectPeriod={selectPeriod}
        exportPeriods={() => exportSummary(true)}
        busy={busy || exporting}
      />
      {depth === 3 && busy && <Busy text="Finding matching shipment records…" />}
      {depth === 3 && data && current && <Relationship data={data} />}
      {depth < 3 && (
        <div className="dir-layout">
          <div className="box dir-results">
            <div className="dir-controls">
              <label className="dir-search">
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  aria-label={'Search ' + searchMode}
                  placeholder={'Search ' + searchMode + '…'}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setOffset(0)
                  }}
                />
              </label>
              <select
                aria-label="Sort directory"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value)
                  setOffset(0)
                }}
              >
                <option value="fob">Highest FOB</option>
                <option value="rows">Most shipment lines</option>
                <option value="name">Name A–Z</option>
              </select>
              <span className="dir-count" aria-live="polite">
                {busy ? 'Searching…' : data && current ? num(data.total) + ' ' + searchMode : ''}
              </span>
            </div>
            {data?.approximate && current && (
              <p className="dir-suggestions">
                Showing similar names. Select a result to inspect its own records.
              </p>
            )}
            {busy && <Busy text="Finding matching trade records…" />}
            {!busy &&
              data &&
              current &&
              (data.total ? (
                <>
                  <EntityTable
                    items={data.items}
                    depth={depth}
                    rateUnit={settings.unit && settings.hs ? settings.unit : ''}
                    choose={(id) => navigate([...path, id])}
                  />
                  <Pager
                    total={data.total}
                    offset={offset}
                    size={limit}
                    onChange={(i, n) => {
                      setOffset(i)
                      setLimit(n)
                    }}
                    what={searchMode}
                  />
                </>
              ) : (
                <Empty>
                  <Search />
                  <h3>No matching {searchMode}</h3>
                  <p>Try a different spelling or broaden your filters.</p>
                </Empty>
              ))}
          </div>
          {data && current && <Visibility stats={data.stats} />}
        </div>
      )}
      {data && !busy && !current && (
        <Empty>
          <h3>This group has no records in the current filters</h3>
          <p>Return to the directory or broaden the filters above.</p>
          <button onClick={() => navigate([])}>All destinations</button>
        </Empty>
      )}
    </section>
  )
}
