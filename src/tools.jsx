import { useEffect, useRef, useState } from 'react'
import {
  X,
  Trash2,
  Plus,
  ChevronUp,
  ChevronDown,
  FileSpreadsheet,
  UploadCloud,
  ArrowRight,
  Copy,
  Filter,
  Check,
  Search,
  Download,
  Bookmark,
  LockKeyhole,
  ArrowUp,
  ArrowDown,
  FileText,
  Layers3,
  ChevronRight,
} from 'lucide-react'
import {
  Panel,
  ErrorBox,
  Busy,
  Empty,
  Options,
  Fields,
  api,
  useData,
  useDebounce,
  timeKey,
  ops,
  modes,
  num,
  range,
  short,
  defaults,
  idOf,
} from './ui'
const noVal = ['blank', 'present', 'placeholder']
const listOp = (op) => op === 'in' || op === 'notin'
export function Filters({ cols, q, change, close }) {
  const [rules, set] = useState(q.filters),
    [logic, setLogic] = useState(q.logic),
    [dups, setDups] = useState(q.dups),
    [error, err] = useState('')
  const initial = cols.find((c) => c.name === 'Foreign Country') || cols[0]
  const make = (c) => ({
    key: c.key,
    op: c.type === 'text' ? 'in' : 'eq',
    v: c.type === 'text' ? [] : '',
    b: '',
  })
  function update(i, o) {
    set(rules.map((r, j) => (i === j ? { ...r, ...o } : r)))
    err('')
  }
  function apply() {
    for (const r of rules) {
      if (
        !noVal.includes(r.op) &&
        ((listOp(r.op) ? !r.v.length : r.v === '') || (r.op === 'between' && r.b === ''))
      )
        return err(
          'Complete the filter for ' + cols.find((c) => c.key === r.key).name + ' or remove it.',
        )
    }
    change({ filters: rules, logic, dups })
    close()
  }
  return (
    <Panel
      title="Filter records"
      close={close}
      wide
      footer={
        <>
          <button
            className="bare"
            onClick={() => {
              set([])
              setDups('all')
              err('')
            }}
          >
            Clear filters
          </button>
          <span className="grow" />
          <button onClick={close}>Cancel</button>
          <button className="primary" onClick={apply}>
            Apply filters
          </button>
        </>
      }
    >
      <div className="between wrap">
        <label className="inline">
          Match
          <select value={logic} onChange={(e) => setLogic(e.target.value)}>
            <option value="all">All conditions</option>
            <option value="any">Any condition</option>
          </select>
        </label>
        <label className="inline">
          Exact duplicates
          <select value={dups} onChange={(e) => setDups(e.target.value)}>
            <option value="all">Keep all rows</option>
            <option value="unique">Keep one copy</option>
            <option value="repeated">Only repeated rows</option>
          </select>
        </label>
      </div>
      {rules.map((r, i) => {
        const c = cols.find((c) => c.key === r.key)
        return (
          <div className="rule" key={i}>
            <div className="flex">
              <select
                aria-label="Field"
                className="grow"
                value={r.key}
                onChange={(e) => update(i, make(cols.find((c) => c.key === e.target.value)))}
              >
                <Fields cols={cols} />
              </select>
              <select
                aria-label="Condition"
                value={r.op}
                onChange={(e) =>
                  update(i, { op: e.target.value, v: listOp(e.target.value) ? [] : '', b: '' })
                }
              >
                <Options items={ops} />
              </select>
              <button
                className="ico"
                title="Remove condition"
                onClick={() => set(rules.filter((_, j) => i !== j))}
              >
                <Trash2 />
              </button>
            </div>
            {listOp(r.op) ? (
              <Facets {...{ q, r, i, update }} />
            ) : (
              !noVal.includes(r.op) && (
                <div className="flex">
                  {(r.op === 'between' ? ['v', 'b'] : ['v']).map((k) => (
                    <input
                      key={k}
                      placeholder={k === 'b' ? 'Upper limit' : 'Filter value'}
                      aria-label={k === 'b' ? 'Upper limit' : 'Filter value'}
                      className="grow"
                      type={
                        ['regex', 'contains', 'excludes', 'starts', 'ends'].includes(r.op)
                          ? 'text'
                          : c.type
                      }
                      step="any"
                      value={r[k]}
                      onChange={(e) => update(i, { [k]: e.target.value })}
                    />
                  ))}
                </div>
              )
            )}
          </div>
        )
      })}
      <button className="add" onClick={() => set([...rules, make(initial)])}>
        <Plus />
        Add condition
      </button>
      <p className="note">
        Search and date range apply to every condition. Duplicate checks compare all fields after
        filtering. Keeping one copy uses the earliest matching source row.
      </p>
      <ErrorBox text={error} />
    </Panel>
  )
}
function Facets({ q, r, i, update }) {
  const [needle, set] = useState('')
  const { data, error, busy } = useData({
    ...q,
    action: 'facets',
    filters: [],
    dups: 'all',
    field: r.key,
    needle: useDebounce(needle),
  })
  function toggle(v) {
    update(i, { v: r.v.includes(v) ? r.v.filter((x) => x !== v) : [...r.v, v] })
  }
  return (
    <div className="facets">
      <input
        type="search"
        aria-label="Find values"
        placeholder="Find values…"
        value={needle}
        onChange={(e) => set(e.target.value)}
      />
      {!!r.v.length && (
        <div className="chips">
          {r.v.map((v) => (
            <button key={v} onClick={() => toggle(v)}>
              {v}
              <X />
            </button>
          ))}
        </div>
      )}
      <ErrorBox text={error} />
      <div className="facetlist">
        {busy
          ? 'Loading values…'
          : data?.rows.length
            ? data.rows.map(([v, n]) => (
                <label key={v}>
                  <input type="checkbox" checked={r.v.includes(v)} onChange={() => toggle(v)} />
                  <span>{v}</span>
                  <small>{num(n)}</small>
                </label>
              ))
            : 'No values match.'}
      </div>
      {data?.more && <small>Showing the 100 most frequent matches. Type to find other values.</small>}
    </div>
  )
}
export function Dates({ q, change, cols, close }) {
  const [v, set] = useState({ date: q.date, start: q.start, end: q.end }),
    bad = v.start && v.end && v.end < v.start
  return (
    <Panel
      title="Date range"
      close={close}
      footer={
        <>
          <button
            className="bare"
            onClick={() => {
              change({ start: '', end: '' })
              close()
            }}
          >
            All dates
          </button>
          <span className="grow" />
          <button
            className="primary"
            disabled={!!bad}
            onClick={() => {
              change(v)
              close()
            }}
          >
            Apply dates
          </button>
        </>
      }
    >
      <label>
        Date field
        <select value={v.date} onChange={(e) => set({ ...v, date: e.target.value })}>
          <Fields cols={cols.filter(timeKey)} />
        </select>
      </label>
      <div className="two">
        {['start', 'end'].map((k) => (
          <label key={k}>
            {k === 'start' ? 'From' : 'Through'}
            <input type="date" value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      {bad ? (
        <ErrorBox text="End date precedes the start date." />
      ) : (
        <p className="note">Both dates are included. Leave either side open for an unbounded range.</p>
      )}
    </Panel>
  )
}
export function SearchSettings({ q, change, close, cols, elastic }) {
  const [s, set] = useState({ scope: q.scope, mode: q.mode })
  const desc = {
    smart:
      'Match every word first. If the filters return no matches, try close spellings. Numbers and quoted phrases stay literal.',
    all: 'Match every word anywhere in the row. Use double quotes to keep a phrase together.',
    any: 'Keep rows with at least one matching word.',
    phrase: 'Look for the whole string, including punctuation, within a field.',
    exact: 'Match an entire cell, ignoring case. Dates use YYYY-MM-DD.',
    fuzzy:
      'Allow one edit for words of 3–5 characters and two edits for longer words. All words must match.',
    regex: 'Use a case-insensitive RE2 pattern. Invalid expressions are shown above the results.',
  }
  return (
    <Panel
      title="Search options"
      close={close}
      footer={
        <button
          className="primary"
          disabled={s.mode === 'elastic' && !elastic}
          onClick={() => {
            change(s)
            close()
          }}
        >
          {s.mode === 'elastic' ? 'Use configured server' : 'Apply settings'}
        </button>
      }
    >
      <label>
        Search in
        <select
          disabled={s.mode === 'elastic'}
          value={s.scope}
          onChange={(e) => set({ ...s, scope: e.target.value })}
        >
          <Fields cols={cols} blank="All fields" />
        </select>
      </label>
      <label>
        Match type
        <select
          value={s.mode}
          onChange={(e) =>
            set({ mode: e.target.value, scope: e.target.value === 'elastic' ? '' : s.scope })
          }
        >
          <Options items={modes} />
        </select>
      </label>
      <p className="info">{desc[s.mode]}</p>
    </Panel>
  )
}
export function Columns({ close, cols, visible, setVisible, reset, dense, setDense }) {
  const [v, set] = useState(visible),
    [needle, find] = useState(''),
    [compact, disp] = useState(dense)
  const shown = [
    ...v.map((k) => cols.find((c) => c.key === k)),
    ...cols.filter((c) => !v.includes(c.key)),
  ].filter((c) => c.name.toLowerCase().includes(needle.toLowerCase()))
  function move(i, j) {
    const a = v.slice()
    a.splice(j, 0, ...a.splice(i, 1))
    set(a)
  }
  return (
    <Panel
      title="Columns & density"
      close={close}
      side
      footer={
        <>
          <button onClick={() => set(reset)}>Reset</button>
          <span className="grow" />
          <button
            disabled={!v.length}
            className="primary"
            onClick={() => {
              setVisible(v)
              setDense(compact)
              close()
            }}
          >
            Show {v.length} columns
          </button>
        </>
      }
    >
      <label className="inline">
        Table density
        <select
          value={compact ? 'compact' : 'normal'}
          onChange={(e) => disp(e.target.value === 'compact')}
        >
          <option value="normal">Comfortable</option>
          <option value="compact">Compact</option>
        </select>
      </label>
      <input
        placeholder="Find a column…"
        type="search"
        value={needle}
        onChange={(e) => find(e.target.value)}
      />
      <div className="between">
        <button className="bare" onClick={() => set(cols.map((c) => c.key))}>
          Select all
        </button>
        <button className="bare" onClick={() => set([])}>
          Clear all
        </button>
      </div>
      <div className="checklist">
        {shown.map((c) => {
          const i = v.indexOf(c.key)
          return (
            <div key={c.key} className="flex">
              <label>
                <input
                  type="checkbox"
                  checked={i >= 0}
                  onChange={() => set(i < 0 ? [...v, c.key] : v.filter((k) => k !== c.key))}
                />
                {c.name}
              </label>
              {i >= 0 && (
                <>
                  <button
                    className="ico"
                    title="Move up"
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    className="ico"
                    title="Move down"
                    disabled={i === v.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown />
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
export function RowDetails({ row, cols, selected, close, filter }) {
  const [term, set] = useState(''),
    [message, msg] = useState('')
  const s = selected[row._src]
  return (
    <Panel title={'Source row ' + num(row._row)} close={close} side>
      <div className="sourceInfo">
        <FileSpreadsheet />
        {s.filename} / {s.name}
      </div>
      <input
        type="search"
        placeholder="Find a field or value…"
        value={term}
        onChange={(e) => set(e.target.value)}
      />
      {message && (
        <div role="status" className="info">
          {message}
        </div>
      )}
      <div className="details">
        {cols
          .filter((c) => (c.name + ' ' + row[c.key]).toLowerCase().includes(term.toLowerCase()))
          .map((c) => {
            let v = row[c.key]
            return (
              <div key={c.key}>
                <small>{c.name}</small>
                <div className="flex">
                  <span>{v ?? '(Blank)'}</span>
                  <button
                    className="ico"
                    title="Filter by this value"
                    onClick={() => {
                      filter({
                        key: c.key,
                        op:
                          v == null
                            ? 'blank'
                            : c.type === 'date' && String(v).length > 10
                              ? 'timestamp'
                              : 'eq',
                        v,
                      })
                      close()
                    }}
                  >
                    <Filter />
                  </button>
                  <button
                    className="ico"
                    title="Copy value"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(String(v ?? ''))
                        msg('Copied ' + c.name)
                      } catch (e) {
                        msg('Copy failed. ' + e.message)
                      }
                    }}
                  >
                    <Copy />
                  </button>
                </div>
              </div>
            )
          })}
      </div>
    </Panel>
  )
}
export function Library({ sheets, ids, open, close }) {
  const [v, set] = useState(ids),
    [needle, find] = useState('')
  const sig = (s) => JSON.stringify(s.columns.map((c) => [c.name.toLowerCase(), c.type]).sort())
  const primary = sheets.find((s) => s.id === v[0])
  return (
    <Panel
      title="Data sources"
      close={close}
      wide
      footer={
        <>
          <span className="grow" />
          <button disabled={!v.length} className="primary" onClick={() => open(v)}>
            Open {v.length > 1 ? v.length + ' sheets' : 'sheet'}
            <ArrowRight />
          </button>
        </>
      }
    >
      <input
        type="search"
        placeholder="Find a file or sheet…"
        value={needle}
        onChange={(e) => find(e.target.value)}
      />
      <div className="sheets">
        {sheets
          .filter((s) => (s.filename + s.name).toLowerCase().includes(needle.toLowerCase()))
          .map((s) => {
            const active = v.includes(s.id),
              eligible = !primary || sig(s) === sig(primary)
            return (
              <div className={'sheet ' + (active ? 'checked' : '')} key={s.id}>
                <input
                  type="checkbox"
                  aria-label={'Combine ' + s.name}
                  checked={active}
                  disabled={!eligible}
                  onChange={() => set(active ? v.filter((x) => x !== s.id) : [...v, s.id])}
                />
                <button className="sheetname" title="Open this sheet alone" onClick={() => open([s.id])}>
                  <span>
                    <b>{s.name}</b> {s.filename}
                  </span>
                  <small>
                    {num(s.rows)} rows · {s.columns.length} fields ·{' '}
                    {s.header ? 'Header on row ' + s.header : 'No header'}
                    {s.date_order === 'dmy'
                      ? ' · Day first'
                      : s.date_order === 'mdy'
                        ? ' · Month first'
                        : ''}
                    {!eligible ? ' · Different schema' : ''}
                  </small>
                </button>
                <ChevronRight />
              </div>
            )
          })}
      </div>
      <p className="note">
        Open a sheet by name or check multiple sheets to combine. Names and data types must match across
        sheets. Combined results retain overlapping records unless you filter duplicates.
      </p>
    </Panel>
  )
}
export function ExportPanel({ close, q, sort, pivot, view, checked }) {
  const [kind, set] = useState(view === 'pivot' ? 'pivot' : checked.length ? 'selected' : 'all'),
    [fmt, format] = useState('csv'),
    [busy, wait] = useState(false),
    [error, err] = useState('')
  async function run() {
    wait(true)
    err('')
    try {
      const blob = await api('export', {
        ...q,
        ...sort,
        format: fmt,
        ...(kind === 'pivot' ? { spec: pivot } : kind === 'selected' ? { selection: checked } : {}),
      })
      const url = URL.createObjectURL(blob),
        a = document.createElement('a')
      a.href = url
      a.download = 'Atlas-' + (kind === 'pivot' ? 'report' : 'records') + '.' + fmt
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      close()
    } catch (e) {
      err(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Panel
      title="Export results"
      close={close}
      footer={
        <button className="primary" disabled={busy} onClick={run}>
          <Download />
          {busy ? 'Preparing…' : 'Download ' + fmt.toUpperCase()}
        </button>
      }
    >
      <label>
        Include
        <select value={kind} onChange={(e) => set(e.target.value)}>
          <option value="all">All matching rows and fields</option>
          {checked.length > 0 && <option value="selected">{checked.length} selected rows</option>}
          <option value="pivot">All groups in the pivot table</option>
        </select>
      </label>
      <label>
        Format
        <select value={fmt} onChange={(e) => format(e.target.value)}>
          <option value="csv">CSV spreadsheet</option>
          <option value="json">JSON records</option>
        </select>
      </label>
      <p className="note">
        Exports cover every matching page.{' '}
        {fmt === 'csv'
          ? 'CSV prefixes formula-like text with an apostrophe for spreadsheet safety.'
          : 'JSON keeps text intact and stores decimals as strings for precision.'}
      </p>
      <ErrorBox text={error} />
    </Panel>
  )
}
export function Views({ close, saving, views, open, store, drop }) {
  const [name, set] = useState(''),
    [error, err] = useState('')
  async function save() {
    if (!name.trim()) return
    try {
      await store(name.trim())
      close()
    } catch (e) {
      err(e.message)
    }
  }
  return (
    <Panel
      title={saving ? 'Save view' : 'Saved views'}
      close={close}
      footer={
        saving ? (
          <button className="primary" disabled={!name.trim()} onClick={save}>
            <Bookmark />
            Save view
          </button>
        ) : null
      }
    >
      {saving ? (
        <>
          <label>
            View name
            <input
              autoFocus
              value={name}
              placeholder="e.g. Air exports to Europe"
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </label>
          <p className="note">
            Saves your sources, search, filters, sorting, columns and report settings in this browser.
          </p>
        </>
      ) : views.length ? (
        views.map((v, i) => (
          <div className="between viewitem" key={i}>
            <button onClick={() => open(v)}>
              {v.name}
              <small>
                {v.filename} · {v.view}
              </small>
            </button>
            <button title="Remove saved view" className="ico" onClick={() => drop(i)}>
              <Trash2 />
            </button>
          </div>
        ))
      ) : (
        <Empty>Use Save view in the explorer to keep a search or report here.</Empty>
      )}
      <ErrorBox text={error} />
    </Panel>
  )
}
