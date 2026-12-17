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
  if (group.type === 'unknown')
    return ['Destination unavailable', 'Buyer unidentified', 'Supplier unidentified'][depth]
  if (group.type === 'withheld') return 'Buyer withheld'
  return depth === 0 ? title(group.label) : group.label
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
              <p className="muted">No confirmed company address for this group.</p>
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
function EntityTable({ items, depth, choose }) {
  const max = Math.max(0, ...items.map((group) => Number(group.stats.fob) || 0))
  return (
    <div className="dir-scroll">
      <table className="dir-table">
        <thead>
          <tr>
            <th scope="col">{names[depth]}</th>
            <th scope="col">FOB in INR</th>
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
export function Directory({ q, path, setPath, openRows }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('fob')
  const [offset, setOffset] = useState(0)
  const [limit, setLimit] = useState(25)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const depth = path.length
  const searchMode = searchable[depth]
  const term = useDebounce(search, 230)
  const scoped = { ...q, directoryScope: null }
  const directory = { path, search: term, sort, offset, limit }
  const { data, error, busy, retry } = useData({ ...scoped, action: 'directory', directory }, true, true)
  useEffect(() => {
    if (!busy && data && offset >= data.total && offset) setOffset(0)
  }, [data, offset, busy])
  function navigate(next) {
    setOffset(0)
    setSearch('')
    setExportError('')
    setPath(next)
  }
  async function exportSummary() {
    setExporting(true)
    setExportError('')
    try {
      const blob = await api('export', { ...scoped, format: 'csv', directory })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'Atlas-trade-directory.csv'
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
            ? 'Suppliers for ' + label(trail[1], 1)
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
                ? 'Choose a buyer group to see all linked suppliers.'
                : depth === 2
                  ? 'Choose a supplier to inspect the relationship.'
                  : 'Recorded addresses, quantities, and shipment rows for this relationship.'}
          </p>
        </div>
        <div className="dir-actions">
          <button
            onClick={exportSummary}
            disabled={!data || busy || !current || exporting || (depth < 3 && !data.total)}
          >
            <Download /> {exporting ? 'Exporting…' : 'Export summary'}
          </button>
          {depth > 0 && (
            <button
              className="primary"
              disabled={!data?.stats.rows || busy || !current}
              onClick={() => openRows(path, trail.map((entry, i) => label(entry, i)).join(' / '))}
            >
              View source rows <ArrowRight />
            </button>
          )}
        </div>
      </div>
      <ErrorBox text={error || exportError} retry={error ? retry : undefined} />
      {data && current && <DirectoryMetrics stats={data.stats} depth={depth} details={data.details} />}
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
