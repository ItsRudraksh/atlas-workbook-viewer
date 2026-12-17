import React, { lazy, Suspense, useEffect, useState, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Globe2,
  Building2,
  MapPin,
  MessagesSquare,
  Table2,
  ChartNoAxesCombined,
  PanelsTopLeft,
  ShieldCheck,
  Bookmark,
  LockKeyhole,
  ChevronDown,
  Download,
  CalendarDays,
  FileSpreadsheet,
  Search,
  SlidersHorizontal,
  Columns3,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  X,
  Plus,
  BookOpen,
  Copy,
  Check,
  Rows3,
  LayoutGrid,
  FileUp,
  Filter,
  Database,
  ChevronsUpDown,
  CircleHelp,
  ChartColumn,
  Maximize2,
  Minimize2,
  Combine,
  Sheet,
  PanelRightOpen,
} from 'lucide-react'
import {
  ErrorBox,
  Empty,
  Busy,
  Panel,
  Cell,
  api,
  useData,
  useDebounce,
  defaults,
  num,
  day,
  range,
  short,
  ops,
  modes,
  timeKey,
  idOf,
  usd,
  country,
  exp,
  bill,
  dates,
  inr,
  Cards,
} from './ui'
import {
  Filters,
  Dates,
  Columns,
  RowDetails,
  Views,
  SearchSettings,
  Library,
  ExportPanel,
} from './tools'
import { Overview, Pivot, Quality } from './reports'
import './style.css'
import { Directory, directoryAvailable } from './directory'
import { Network } from './network'
import { Unlock } from './unlock'
import { lock, saveLocal, readLocal } from './session'

const TradeQuestion = __ATLAS_ASK_ENABLED__ ? lazy(() => import('./trade-question')) : null

const nav = [
  ['directory', Globe2, 'Directory', 'Trade directory'],
  ['explorer', Table2, 'Explorer', 'Data explorer'],
  ['overview', ChartColumn, 'Overview', 'Overview'],
  ['pivot', PanelsTopLeft, 'Pivot table', 'Pivot table'],
  ['quality', ShieldCheck, 'Data quality', 'Data quality'],
]
const directoryTabs = [
  ['trade', 'Destinations', Globe2],
  ['companies', 'Companies', Building2],
  ['states', 'India by state', MapPin],
]
function sheetYear(filename) {
  const explicit = filename.match(/20\d{2}/)?.[0]
  const suffix = filename.match(/_(\d{2})\.[^.]+$/)?.[1]
  return Number(explicit || (suffix && '20' + suffix)) || new Date().getFullYear()
}
const widths = {
  [bill]: 116,
  [dates]: 120,
  [exp]: 221,
  [country]: 159,
  'HS Code': 106,
  [inr]: 152,
  [usd]: 140,
  Mode: 96,
  'Indian Port': 146,
  'Product Description': 345,
  'Importer Names': 240,
}
function initial(s) {
  const def = defaults(s),
    cols = s.columns
  return {
    q: def.query,
    visible: def.visible,
    sort: { sort: '', desc: false },
    view: directoryAvailable(cols) ? 'directory' : 'explorer',
    directoryPath: [],
    directoryMode: 'trade',
    directorySettings: {},
    networkPath: null,
    lookup: null,
    dense: false,
    pivot: def.pivot,
    conf: {
      dim: def.dim,
      measure: def.measure,
      other:
        cols.find((c) => c.name === 'Mode')?.key ||
        cols.find((c) => c.key !== def.dim && c.type === 'text')?.key,
      grain: cols.find((c) => c.key === def.query.date)?.source === 'Year + Month' ? 'month' : 'day',
      chart: 'line',
    },
  }
}
function Header({ view, go, show, has, hasDirectory }) {
  return (
    <header>
      <div className="top">
        <button className="brand" aria-label="Atlas explorer" onClick={() => go('explorer')}>
          <img src="/static/mark.svg" alt="" />
          Atlas
        </button>
        <nav>
          {nav.map(([v, I, t]) => (
            <button
              key={v}
              className={view === v ? 'active' : ''}
              disabled={!has || (v === 'directory' && !hasDirectory)}
              title={
                v === 'directory' && !hasDirectory ? 'Trade fields unavailable on this sheet' : undefined
              }
              onClick={() => go(v)}
            >
              <I />
              {t}
            </button>
          ))}
        </nav>
        <div className="end">
          <button className="bare saved" onClick={() => show('views')}>
            <Bookmark />
            Saved views
          </button>
          <button className="ico help" title="Help" onClick={() => show('help')}>
            <CircleHelp />
          </button>
          <button className="primary" onClick={lock}>
            <LockKeyhole />
            Lock
          </button>
        </div>
      </div>
    </header>
  )
}
function RecordGrid({
  data,
  cols,
  visible,
  sort,
  sortBy,
  row,
  checked,
  setChecked,
  dense,
  size,
  offset,
  page,
  scrollRef,
}) {
  const order = visible.map((k) => cols.find((c) => c.key === k)).filter(Boolean)
  const all = data?.rows?.length && data.rows.every((r) => checked.includes(idOf(r)))
  function toggle(ids, on) {
    setChecked(on ? [...new Set([...checked, ...ids])] : checked.filter((k) => !ids.includes(k)))
  }
  return (
    <>
      <div className="scroll gridscroll" ref={scrollRef}>
        <table className={'records ' + (dense ? 'dense' : '')}>
          <thead>
            <tr>
              <th className="check">
                <input
                  aria-label="Select this page"
                  type="checkbox"
                  checked={!!all}
                  onChange={(e) => toggle(data.rows.map(idOf), e.target.checked)}
                />
              </th>
              {order.map((c) => {
                let I = sort.sort === c.key ? (sort.desc ? ArrowDown : ArrowUp) : ArrowUpDown
                return (
                  <th
                    key={c.key}
                    aria-sort={sort.sort === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
                    className={c.type === 'number' ? 'right' : ''}
                    style={{
                      width:
                        (Object.hasOwn(widths, c.name) ? widths[c.name] : 0) ||
                        Math.min(
                          300,
                          Math.max(c.type === 'number' ? 140 : 166, short(c).length * 8 + 60),
                        ),
                    }}
                  >
                    <button onClick={() => sortBy(c.key)} title={'Sort by ' + c.name}>
                      <span>{short(c)}</span>
                      <I />
                    </button>
                  </th>
                )
              })}
              <th className="open"></th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => {
              const id = idOf(r),
                on = checked.includes(id)
              return (
                <tr
                  key={id}
                  className={on ? 'selected' : ''}
                  onClick={() => row(r)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.currentTarget === e.target && e.key === 'Enter') row(r)
                  }}
                >
                  <td className="check" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={'Select source row ' + r._row}
                      onChange={(e) => toggle([id], !on)}
                    />
                  </td>
                  {order.map((c) => (
                    <td
                      key={c.key}
                      className={c.type === 'number' ? 'right' : ''}
                      title={c.name + ' · ' + (r[c.key] ?? 'Blank')}
                    >
                      <Cell c={c} v={r[c.key]} />
                    </td>
                  ))}
                  <td className="open">
                    <button className="ico" tabIndex={-1} title="Inspect full row">
                      <ChevronRight />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pager total={data.total} offset={offset} size={size} onChange={page} />
    </>
  )
}
import { Pager } from './ui'
function Help({ close }) {
  return (
    <Panel title="Using Atlas" close={close} wide>
      <div className="guide">
        <h3>Find a record</h3>
        <p>
          Press / to search. Match all words across columns, quote a phrase, or open All fields for
          exact, fuzzy and regular expression searches. Dates in search use YYYY-MM-DD. Select any row to
          see every field and its source row number.
        </p>
        <h3>Analyze a selection</h3>
        <p>
          Check rows, then choose Analyze selection. The same scope follows you through every tab. Click
          charts or pivot rows to drill down. All counts and calculations use every matching row,
          including exact duplicates by default.
        </p>
        <h3>Compare periods</h3>
        <p>
          Choose a date field in the pivot table and select daily, weekly, monthly, quarterly or yearly.
          Annual results include only the supplied dates. Use the workbook name to choose another sheet.
        </p>
        <h3>Shared access</h3>
        <p>
          This read-only snapshot is independent of the desktop application. The owner can publish a new
          version to update it. Data quality lists types, missing values and possible duplicates.
        </p>
        <h3>Privacy</h3>
        <p>
          Records are decrypted and analyzed in this tab. Saved views are encrypted in this browser. Use
          Lock when you finish. Downloaded files are separate and remain accessible after locking.
        </p>
      </div>
    </Panel>
  )
}
function App() {
  const [lib, setLib] = useState(),
    [state, setState] = useState(),
    [modal, show] = useState(''),
    [error, fail] = useState(''),
    [notice, note] = useState(''),
    [views, setViews] = useState([]),
    [text, type] = useState(''),
    [checked, setChecked] = useState([]),
    [offset, jump] = useState(0),
    [size, resize] = useState(50),
    [row, inspect] = useState(),
    [full, expand] = useState(false)
  const input = useRef(),
    scrollRef = useRef()
  const close = () => show('')
  const {
    view = 'explorer',
    q,
    sort,
    visible,
    dense,
    pivot,
    conf,
    directoryPath,
    directoryMode = 'trade',
    directorySettings = {},
    networkPath,
    lookup,
  } = state || {}
  const sheets = lib?.sheets || [],
    selected = q ? q.ids.map((id) => sheets.find((s) => s.id === id)).filter(Boolean) : [],
    s = selected[0],
    cols = s?.columns || [],
    df = useMemo(() => (s ? defaults(s) : null), [s])
  const find = (k) => cols.find((c) => c.key === k)
  const set = (o) => setState((prev) => ({ ...prev, ...o }))
  async function init() {
    fail('')
    try {
      const l = await api('library')
      setLib(l)
      if (l.sheets.length && !state) setState(initial(l.sheets[0]))
      if (l.errors?.length) fail(l.errors.join(' '))
      try {
        setViews(await readLocal())
      } catch (e) {
        fail('Cannot load saved views. ' + e.message)
      }
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    init()
  }, [])
  const resetPage = () => {
    jump(0)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }
  const change = (o) => {
    setState((prev) => ({ ...prev, q: { ...prev.q, ...o }, pivot: { ...prev.pivot, offset: 0 } }))
    resetPage()
    setChecked([])
    if ('q' in o) type(o.q)
  }
  const delayed = useDebounce(text, 320)
  useEffect(() => {
    if (q && delayed === text && delayed !== q.q) change({ q: delayed })
  }, [delayed])
  const go = (v) => {
    if (!s) return
    if (v === 'directory' && (q.directoryScope || (q.networkScope && !q.networkScope.compare))) {
      change({ directoryScope: null, networkScope: q.networkScope?.compare ? q.networkScope : null })
    }
    set({ view: v })
    expand(false)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    document.title = nav.find((n) => n[0] === view)[3] + ' · Atlas'
  }, [view])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') expand(false)
      if (
        e.key === '/' &&
        !modal &&
        !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) &&
        input.current
      ) {
        e.preventDefault()
        input.current.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [modal])
  const showRecords = view === 'explorer' || view === 'overview'
  const {
    data,
    busy,
    error: problem,
    retry,
  } = useData(
    q && {
      ...q,
      ...sort,
      limit: view === 'overview' ? 1 : size,
      offset: view === 'overview' ? 0 : offset,
      cards: df.cards,
    },
    !!s && showRecords,
  )
  function open(ids, l = lib) {
    const first = l.sheets.find((a) => a.id === ids[0])
    if (!first) {
      fail('This sheet is unavailable. Reopen the shared workspace.')
      return
    }
    let next = initial(first)
    next.q.ids = ids
    setState(next)
    setChecked([])
    type('')
    resetPage()
    expand(false)
    close()
    fail('')
    note('')
  }
  function clear() {
    change({
      ...df.query,
      ids: q.ids,
      constraints: [],
      selection: [],
      directoryScope: null,
      networkScope: null,
    })
    set({ sort: { sort: '', desc: false } })
  }
  function switchDirectory(mode) {
    if (mode !== 'trade' && q.networkScope) change({ networkScope: null })
    set({
      directoryMode: mode,
      lookup: null,
      networkPath: null,
      ...(mode === 'trade' ? { directoryPath: [] } : {}),
    })
  }
  async function applyQuestion(intent) {
    const base = { ...df.query, ids: q.ids, directoryScope: null, networkScope: null }
    let mode = intent.mode
    const path = []
    let seed = intent.company || intent.state || ''
    let networkPath = null
    const settings = { unit: intent.unit || '', hs: intent.hs || '', grain: intent.grain || '' }
    try {
      if (intent.mode === 'companies' && intent.company) {
        const roles = ['buyer', 'supplier']
        const candidates = await Promise.all(
          roles.map((role) =>
            api('query', {
              ...base,
              action: 'network',
              network: {
                scope: { mode: 'companies', role, path: [] },
                search: intent.company,
                limit: 1,
              },
            }),
          ),
        )
        const plausible = candidates.map((result) =>
          result.items.some((entry) => entry.reason !== 'Similar name'),
        )
        if (plausible[1] && !plausible[0]) networkPath = { mode, role: 'supplier', path: [] }
      } else if (intent.country) {
        const result = await api('query', {
          ...base,
          action: 'directory',
          directory: { search: intent.country, limit: 100 },
        })
        const group = result.items.find(
          (entry) => entry.label.trim().toUpperCase() === intent.country.toUpperCase(),
        )
        if (group) {
          path.push(group.id)
          if (intent.topic === 'suppliers') path.push('1:all:')
        } else {
          seed = intent.country
        }
      } else if (
        intent.mode === 'trade' &&
        intent.topic === 'suppliers' &&
        !intent.unit &&
        !intent.hs &&
        !intent.grain
      ) {
        mode = 'companies'
        networkPath = { mode, role: 'supplier', path: [] }
      }
      const date = q.date || base.date
      if (!date && (intent.start || intent.end))
        throw Error('This sheet has no date field for the requested period.')
      change({ ...base, date, start: intent.start || '', end: intent.end || '' })
      set({
        view: 'directory',
        directoryMode: mode,
        directoryPath: path,
        directorySettings: settings,
        networkPath,
        lookup: { seed, id: (lookup?.id || 0) + 1 },
      })
      close()
      fail('')
      note(seed && intent.country ? 'Choose the matching destination from the results.' : '')
    } catch (e) {
      close()
      fail(e.message)
    }
  }
  function drill(fs) {
    change({ constraints: [...(q.constraints || []), ...fs] })
    go('explorer')
  }
  function openPivot(spec) {
    set({ pivot: { ...spec, limit: 50, offset: 0 } })
    go('pivot')
  }
  function openCard(i) {
    const m = df.cards[i],
      k = q.date || df.dim
    openPivot({
      groups: [{ key: k, grain: q.date ? 'day' : 'value' }],
      metrics: [m],
      order: q.date ? 0 : 1,
      desc: !q.date,
    })
  }
  const saveViews = async (v) => {
    await saveLocal(v)
    setViews(v)
  }
  function restore(v) {
    if (!v.q.ids.every((id) => sheets.some((x) => x.id === id))) {
      close()
      fail('A sheet used in this view is unavailable. Ask the owner to share an updated copy.')
      return
    }
    setState(v)
    type(v.q.q)
    setChecked([])
    resetPage()
    close()
    expand(false)
    note('Opened ' + v.name)
  }
  const count = (q?.filters.length || 0) + (q?.constraints?.length || 0) + (q?.dups !== 'all' ? 1 : 0)
  const chips = []
  if (q) {
    for (const key of ['filters', 'constraints'])
      (q[key] || []).forEach((f, i) =>
        chips.push([
          short(find(f.key)) +
            ' ' +
            (ops[f.op] || 'Equals').toLowerCase() +
            ' ' +
            (Array.isArray(f.v) ? f.v.join(', ') : (f.v ?? '')) +
            (f.op === 'between' ? ' – ' + f.b : ''),
          () => change({ [key]: q[key].filter((_, j) => j !== i) }),
        ]),
      )
    if (q.dups !== 'all')
      chips.push([
        q.dups === 'unique' ? 'One copy per row' : 'Repeated rows only',
        () => change({ dups: 'all' }),
      ])
    if (q.start || q.end) chips.push([range(q.start, q.end), () => change({ start: '', end: '' })])
    if (q.selection?.length)
      chips.push([q.selection.length + ' selected rows', () => change({ selection: [] })])
    if (q.directoryScope) chips.push([q.directoryScope.label, () => change({ directoryScope: null })])
    if (q.networkScope) chips.push([q.networkScope.label, () => change({ networkScope: null })])
    if (q.scope || (q.mode !== 'all' && q.mode !== 'smart'))
      chips.push([
        modes[q.mode] + ' · ' + (find(q.scope)?.name || 'All fields'),
        () => change({ mode: 'smart', scope: '' }),
      ])
  }
  const props = { close, q, change, cols }
  const toolbar = s ? (
    <>
      <div className="toolbar">
        <div className="searchbox">
          <Search />
          <input
            aria-label="Search records"
            ref={input}
            placeholder={
              'Search across ' + (q.scope ? find(q.scope).name : 'all ' + cols.length + ' fields') + '…'
            }
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') change({ q: text })
              if (e.key === 'Escape') change({ q: '' })
            }}
          />
          {text ? (
            <button title="Clear search" className="ico" onClick={() => change({ q: '' })}>
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
          <button className="searchmode" title="Search options" onClick={() => show('search')}>
            <span>{q.scope ? short(find(q.scope)) : modes[q.mode] || 'All fields'}</span>
            <ChevronDown />
          </button>
        </div>
        <button className={count ? 'chosen' : ''} onClick={() => show('filters')}>
          <SlidersHorizontal />
          Filters{count ? ' (' + count + ')' : ''}
        </button>
        {view === 'explorer' && (
          <>
            <button onClick={() => show('columns')}>
              <Columns3 />
              Columns{' '}
              <span className="colcount">
                {visible.length}/{cols.length}
              </span>
            </button>
            <button
              className="ico maximize"
              title={full ? 'Exit full screen' : 'Expand table'}
              onClick={() => expand(!full)}
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </button>
          </>
        )}
      </div>
      {!!chips.length && (
        <div className="chips applied">
          {chips.map(([label, remove], i) => (
            <button title={label} key={i} onClick={remove}>
              <span>{label}</span>
              <X />
            </button>
          ))}
          <button className="bare" onClick={clear}>
            Reset all
          </button>
        </div>
      )}
      {!!checked.length && (
        <div className="choose">
          <b>{checked.length} selected</b>
          <button
            onClick={() => {
              change({ selection: checked })
              go('overview')
            }}
          >
            Analyze selection
          </button>
          <button onClick={() => show('export')}>Export selection</button>
          <button className="ico" title="Clear selection" onClick={() => setChecked([])}>
            <X />
          </button>
        </div>
      )}
    </>
  ) : null
  return (
    <>
      <Header view={view} go={go} show={show} has={!!s} hasDirectory={directoryAvailable(cols)} />
      <main>
        {error && <ErrorBox text={error} retry={init} close={() => fail('')} />}
        {notice && (
          <div className="info between">
            {notice}
            <button className="ico" onClick={() => note('')}>
              <X />
            </button>
          </div>
        )}
        {!lib && !error ? (
          <Busy text="Opening your data library…" />
        ) : !s ? (
          <Empty>
            <h2>Unable to open the shared workbook</h2>
            <p>Reload and check the access code. Ask the owner for a new copy if this continues.</p>
            <button onClick={lock}>Lock</button>
          </Empty>
        ) : (
          <>
            <div className="intro">
              <div>
                <div className="titleline">
                  <h1>{nav.find((n) => n[0] === view)[3]}</h1>
                  {showRecords && (
                    <span className="count">
                      {data ? num(data.total) + ' rows' : busy ? 'Updating…' : 'Check query'}
                    </span>
                  )}
                </div>
                <button
                  className="source"
                  title="Open or combine data sources"
                  onClick={() => show('library')}
                >
                  <FileSpreadsheet />
                  <span>{selected.length > 1 ? selected.length + ' combined sheets' : s.filename}</span>
                  <span className="divider">/</span>
                  {s.name}
                  {selected.length > 1 ? ' +' + (selected.length - 1) : ''}
                  <ChevronDown />
                </button>
              </div>
              <div className="actions">
                {q.date ? (
                  <button className={q.start || q.end ? 'chosen' : ''} onClick={() => show('dates')}>
                    <CalendarDays />
                    {range(q.start || (!q.end && data?.low), q.end || (!q.start && data?.high))}
                    <ChevronDown />
                  </button>
                ) : (
                  <span className="note" title="Use ISO dates or Excel date cells for time analysis.">
                    No date field detected
                  </span>
                )}
                <button title="Save view" onClick={() => show('save')}>
                  <Bookmark />
                  <span>Save view</span>
                </button>
                {view !== 'directory' && (
                  <button className="dark" onClick={() => show('export')}>
                    <Download />
                    Export
                  </button>
                )}
              </div>
            </div>
            {showRecords && <Cards data={data} cards={df.cards} onOpen={openCard} />}
            <section className={'box gridbox ' + (full ? 'full' : '')}>
              {toolbar}
              {showRecords && data?.searchApproximate && (
                <div className="dir-suggestions" role="status">
                  Showing spelling variants. Switch to All words in search options to require literal
                  matches.
                </div>
              )}
              {showRecords && problem && (
                <>
                  <ErrorBox text={problem} retry={retry} />
                  <button className="add" onClick={clear}>
                    Reset search and filters
                  </button>
                </>
              )}
              {view === 'explorer' &&
                (busy ? (
                  <Busy
                    text={
                      q.mode === 'fuzzy'
                        ? 'Checking spelling across matching fields…'
                        : 'Finding matching records…'
                    }
                  />
                ) : data?.total ? (
                  <RecordGrid
                    {...{
                      data,
                      cols,
                      visible,
                      sort,
                      dense,
                      checked,
                      setChecked,
                      size,
                      offset,
                      scrollRef,
                    }}
                    row={(r) => {
                      inspect(r)
                      show('row')
                    }}
                    sortBy={(k) => {
                      set({
                        sort:
                          sort.sort !== k
                            ? { sort: k, desc: false }
                            : !sort.desc
                              ? { sort: k, desc: true }
                              : { sort: '', desc: false },
                      })
                      resetPage()
                    }}
                    page={(i, n) => {
                      jump(i)
                      resize(n)
                      if (scrollRef.current) scrollRef.current.scrollTop = 0
                    }}
                  />
                ) : (
                  !problem && (
                    <Empty>
                      <Search />
                      <h3>No matching records</h3>
                      <p>Try a shorter search or remove a condition.</p>
                      <button onClick={clear}>Reset all filters</button>
                    </Empty>
                  )
                ))}
            </section>
            {view === 'directory' && (
              <>
                <div className="dir-pick">
                  <div className="dir-pick-tabs" aria-label="Trade directory views">
                    {directoryTabs.map(([mode, label, Icon]) => (
                      <button
                        key={mode}
                        className={mode === directoryMode ? 'chosen' : ''}
                        aria-pressed={mode === directoryMode}
                        onClick={() => switchDirectory(mode)}
                      >
                        <Icon />
                        {label}
                      </button>
                    ))}
                    {__ATLAS_ASK_ENABLED__ && (
                      <button className="dir-ask-button" onClick={() => show('ask')}>
                        <MessagesSquare />
                        Ask Atlas
                      </button>
                    )}
                  </div>
                </div>
                {directoryMode === 'trade' ? (
                  <Directory
                    key={lookup?.id || 0}
                    q={q}
                    path={directoryPath || []}
                    seed={lookup?.seed}
                    settings={directorySettings}
                    update={(patch) => set({ directorySettings: { ...directorySettings, ...patch } })}
                    selectPeriod={({ start, end }) => change({ start, end })}
                    setPath={(directoryPath) => set({ directoryPath })}
                    openRows={(path, label, { unit, hs }) => {
                      change({ directoryScope: { path, label, unit, hs } })
                      go('explorer')
                    }}
                  />
                ) : (
                  <Network
                    key={lookup?.id || 0}
                    q={q}
                    mode={directoryMode}
                    scope={networkPath}
                    seed={lookup?.seed}
                    setScope={(networkPath) => set({ networkPath })}
                    openRows={(scope, label) => {
                      change({ networkScope: { ...scope, label }, directoryScope: null })
                      go('explorer')
                    }}
                    compareRows={(scope, label) => {
                      change({ networkScope: { ...scope, label, compare: true }, directoryScope: null })
                      set({
                        directoryMode: 'trade',
                        directoryPath: [],
                        directorySettings: {},
                        lookup: null,
                      })
                    }}
                  />
                )}
              </>
            )}
            {view === 'overview' && (
              <Overview
                {...{ q, cols, conf, drill, openPivot }}
                setConf={(conf) => set({ conf })}
                summary={data}
              />
            )}
            {view === 'pivot' && (
              <Pivot
                {...{ q, cols, drill }}
                spec={pivot}
                setSpec={(pivot) => set({ pivot })}
                reset={df.pivot}
              />
            )}
            {view === 'quality' && (
              <Quality
                {...{ q, cols, selected, drill }}
                changeView={(dups) => {
                  change({ dups })
                  go('explorer')
                }}
              />
            )}
          </>
        )}
      </main>
      {modal === 'help' && <Help close={close} />}
      {__ATLAS_ASK_ENABLED__ && modal === 'ask' && (
        <Panel title="Find results with a question" close={close} wide>
          <p className="note">Open results starts a fresh lookup on the selected worksheet.</p>
          <Suspense fallback={<Busy />}>
            <TradeQuestion year={sheetYear(s.filename)} apply={applyQuestion} />
          </Suspense>
        </Panel>
      )}
      {modal === 'filters' && <Filters {...props} />}
      {modal === 'dates' && <Dates {...props} />}
      {modal === 'columns' && (
        <Columns
          {...props}
          visible={visible}
          dense={dense}
          setVisible={(visible) => set({ visible })}
          setDense={(dense) => set({ dense })}
          reset={df.visible}
        />
      )}
      {modal === 'row' && (
        <RowDetails {...props} row={row} selected={selected} filter={(f) => drill([f])} />
      )}
      {modal === 'search' && <SearchSettings {...props} elastic={lib.elastic} />}
      {modal === 'library' && <Library {...props} sheets={sheets} ids={q.ids} open={open} />}
      {modal === 'export' && <ExportPanel {...{ q, sort, view, pivot, checked, close }} />}
      {(modal === 'views' || modal === 'save') && (
        <Views
          close={close}
          views={views}
          saving={modal === 'save'}
          store={async (name) => {
            await saveViews([{ ...state, name, filename: s.filename }, ...views])
            note('Saved ' + name)
          }}
          open={restore}
          drop={(i) =>
            saveViews(views.filter((_, j) => j !== i)).catch((e) =>
              fail('Could not remove the view. ' + e.message),
            )
          }
        />
      )}
    </>
  )
}
class Boundary extends React.Component {
  state = { error: null }
  static getDerivedStateFromError(e) {
    return { error: e.message }
  }
  render() {
    return this.state.error ? (
      <main>
        <ErrorBox
          text={'The interface stopped rendering. ' + this.state.error}
          retry={() => location.reload()}
        />
      </main>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')).render(
  <Boundary>
    <Unlock>
      <App />
    </Unlock>
  </Boundary>,
)
