import { useState } from 'react'
import { ArrowRight, Download, Search } from 'lucide-react'
import { amount, api, Busy, Country, Empty, ErrorBox, num, Pager, useData, useDebounce } from './ui'
import { Quantities } from './directory'
import './directory.css'
import './network.css'

function Addresses({ values }) {
  if (!values.length) return <small>No recorded address</small>
  if (values.length === 1)
    return (
      <div>
        <small>{values[0]}</small>
      </div>
    )
  return (
    <details>
      <summary>{num(values.length) + ' recorded addresses'}</summary>
      {values.map((a) => (
        <p key={a}>{a}</p>
      ))}
    </details>
  )
}
export function Network(props) {
  return <Explorer key={JSON.stringify([props.mode, props.scope, props.q, props.seed])} {...props} />
}
function Explorer({ q, mode, scope, setScope, openRows, compareRows, seed }) {
  const states = mode === 'states',
    role = states ? 'supplier' : scope?.role || 'buyer',
    path = scope?.path || []
  const [search, find] = useState(path.length ? '' : seed || ''),
    [sort, order] = useState('fob'),
    [offset, page] = useState(0),
    [limit, size] = useState(25),
    [chosen, pick] = useState([]),
    [issue, fail] = useState(''),
    [saving, save] = useState(false)
  const current = { mode, role, path }
  const network = { scope: current, search: useDebounce(search), sort, offset, limit }
  const { data, busy, error, retry } = useData({ ...q, action: 'network', network })
  const company = data?.dim === 1 || data?.dim === 2
  const go = (ids) => setScope({ ...current, path: [...path, ids] })
  const root = states ? 'India by state' : role === 'supplier' ? 'Suppliers' : 'Buyers'
  const label = [root, ...(data?.trail || [])].join(' / ')
  async function download() {
    save(true)
    fail('')
    try {
      const blob = await api('export', { ...q, format: 'csv', network })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'Atlas-' + mode + '.csv'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    } catch (e) {
      fail(e.message)
    } finally {
      save(false)
    }
  }
  const s = data?.stats
  return (
    <section className="directory network">
      <div className="dir-heading">
        <div>
          <h2>{states ? 'India by state' : 'Companies'}</h2>
          <p>
            {states
              ? 'States come from clear state names in exporter addresses. Missing or conflicting locations stay unknown.'
              : 'Explore buyer or supplier names across destinations. Matching names may represent different businesses.'}
          </p>
        </div>
        <div className="dir-actions">
          {!states &&
            ['buyer', 'supplier'].map((r) => (
              <button
                key={r}
                aria-pressed={r === role}
                className={r === role ? 'primary' : ''}
                onClick={() => setScope({ mode, role: r, path: [] })}
              >
                {r === 'buyer' ? 'Buyers' : 'Suppliers'}
              </button>
            ))}
          <button disabled={saving || !data?.total || search !== network.search} onClick={download}>
            <Download />
            Export summary
          </button>
        </div>
      </div>
      {!!path.length && (
        <div className="net-trail">
          <button className="bare" onClick={() => setScope({ ...current, path: [] })}>
            {root}
          </button>
          {data?.trail.map((t, i) => (
            <span key={i}>
              {' '}
              /{' '}
              {i === path.length - 1 ? (
                t
              ) : (
                <button
                  className="bare"
                  onClick={() => setScope({ ...current, path: path.slice(0, i + 1) })}
                >
                  {t}
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <ErrorBox text={error || issue} retry={error ? retry : undefined} />
      {busy && <Busy />}
      {data && (
        <div className="box net-info">
          <div className="dir-heading">
            <div>
              <h2 title={s.fob}>{amount(s.fob, '₹')} FOB</h2>
              <p>
                {num(s.lines)} shipment lines · {num(s.bills)} bill numbers · {num(s.countries)}{' '}
                destinations · {num(s.suppliers)} named suppliers · {num(s.buyers)} named buyers ·{' '}
                {num(s.unknown)} lines without a named buyer
              </p>
              {states && !path.length && (
                <p>
                  <strong>
                    State identified on {num(s.lines - s.unmappedStates)} of {num(s.lines)} lines.
                  </strong>{' '}
                  Use State unknown to inspect the rest.
                </p>
              )}
            </div>
            {!!path.length && (
              <button className="primary" disabled={!s.lines} onClick={() => openRows(current, label)}>
                View source rows <ArrowRight />
              </button>
            )}
          </div>
          <div className="net-quant">
            <strong>Total quantity by unit</strong>
            <Quantities stats={s} visible={3} />
          </div>
          {!!path.length && !!s.lines && (
            <button onClick={() => compareRows(current, label)}>Compare rates and periods</button>
          )}
          {data.profiles.map((g) => (
            <div className="net-profile" key={g.id}>
              <b>
                {g.role} · {g.label}
              </b>
              <Addresses values={g.addresses} />
            </div>
          ))}
        </div>
      )}
      {path.length < (states ? 4 : 3) && (
        <div className="box dir-results">
          <div className="dir-controls">
            <label className="dir-search">
              <Search />
              <input
                type="search"
                aria-label="Search groups"
                placeholder="Search names or addresses…"
                value={search}
                onChange={(e) => {
                  find(e.target.value)
                  page(0)
                }}
              />
            </label>
            <select
              aria-label="Sort groups"
              value={sort}
              onChange={(e) => {
                order(e.target.value)
                page(0)
              }}
            >
              <option value="fob">Highest FOB</option>
              <option value="rows">Most shipment lines</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
          {company && (
            <div className="net-note">
              Review names and addresses before selecting groups to view together. Source names stay
              separate.
              {!!chosen.length && (
                <>
                  <button
                    disabled={chosen.length < 2}
                    className="primary"
                    onClick={() => go(chosen.map((g) => g.id))}
                  >
                    View together ({chosen.length})
                  </button>
                  <button onClick={() => pick([])}>Clear</button>
                  <p>{chosen.map((g) => g.label).join(' + ')}</p>
                </>
              )}
            </div>
          )}
          {data &&
            (data.total ? (
              <>
                <div className="net-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{data.heading}</th>
                        <th>FOB (INR)</th>
                        <th>Quantity by unit</th>
                        <th>Lines</th>
                        <th>Destinations</th>
                        <th>Buyers</th>
                        <th>Suppliers</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((g) => (
                        <tr key={g.id}>
                          <td>
                            {company && g.type === 'known' && (
                              <input
                                aria-label={'Select ' + g.label}
                                type="checkbox"
                                checked={chosen.some((x) => x.id === g.id)}
                                onChange={(e) =>
                                  pick(
                                    e.target.checked
                                      ? [...chosen, { id: g.id, label: g.label }]
                                      : chosen.filter((x) => x.id !== g.id),
                                  )
                                }
                              />
                            )}
                            <button className="bare" onClick={() => go([g.id])}>
                              {data.dim === 0 ? <Country v={g.label} /> : g.label}
                              <ArrowRight />
                            </button>
                            {g.reason && <strong>{g.reason}</strong>}
                            {company && g.type === 'known' && <Addresses values={g.addresses} />}
                          </td>
                          <td title={g.stats.fob}>{amount(g.stats.fob, '₹')}</td>
                          <td>
                            <Quantities stats={g.stats} />
                          </td>
                          <td>{num(g.stats.lines)}</td>
                          <td>{num(g.stats.countries)}</td>
                          <td>{num(g.stats.buyers)}</td>
                          <td>{num(g.stats.suppliers)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager
                  total={data.total}
                  what="groups"
                  offset={offset}
                  size={limit}
                  onChange={(o, l) => {
                    page(o)
                    size(l)
                  }}
                />
              </>
            ) : (
              <Empty>No groups found.</Empty>
            ))}
        </div>
      )}
    </section>
  )
}
