import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Button, Callout, EmptyState, Glyph, IconAction, Menu, MenuDivider, MenuItem, MenuLabel, Meter, StatusBadge, TabList,
  TabPanel, tone,
} from './ui.jsx'
import { ArrowClockwise, Beaker, Checkmark, ChevronDown, ChevronRight, EyeOff, Folder, Link, Open } from './icons.js'
import tokens from '@molcrafts/ui-tokens/runtime.css'
import panelStyles from './panel.css'

// Tokens are scoped to the panel so the host page keeps its own; dark mode follows the host.
const styles = '@scope (.ml-panel) {' +
  tokens.replaceAll(':where(:root, :host)', ':scope').replaceAll('.dark,', ':scope:is(.dark *, [data-theme="dark"] *, [data-color-scheme="dark"] *), .dark,') +
  panelStyles + '}'
export const inject = ['sidebarRightTabs', 'slots']
const id = '@molcrafts/molab-dsh'
const title = () => 'molab'
const REFRESH = 5000
const SHOWN_SUCCEEDED = 3

async function request(session, { view, method = 'GET', body, signal } = {}) {
  const url = '/molab-tasks/session?session=' + encodeURIComponent(session) + (view ? '&view=' + view : '')
  const response = await fetch(url, {
    method, signal, credentials: 'same-origin',
    ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not reach molab')
  return result
}

/** Poll one view every REFRESH ms while the tab is visible; keep the last good value on failure. */
function usePoll(session, view, active) {
  const [state, setState] = useState({ data: null, error: '', at: 0 })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active || !session) return
    const control = new AbortController()
    let timer
    const load = async () => {
      try {
        const data = await request(session, { view, signal: control.signal })
        setState({ data, error: '', at: Date.now() })
      } catch (error) {
        if (control.signal.aborted) return
        setState(previous => ({ ...previous, error: error.message }))
      }
      if (!control.signal.aborted && document.visibilityState === 'visible') timer = setTimeout(load, REFRESH)
    }
    const wake = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); load() } }
    load()
    document.addEventListener('visibilitychange', wake)
    return () => { control.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', wake) }
  }, [session, view, active, tick])
  return { ...state, reload: useCallback(() => setTick(value => value + 1), []) }
}

const DONE = new Set(['succeeded', 'completed', 'cached', 'skipped'])
const ATTENTION = new Set(['failed', 'cancelled', 'interrupted'])

function age(value) {
  const seconds = (Date.now() - Date.parse(value)) / 1000
  if (!Number.isFinite(seconds)) return ''
  if (seconds < 60) return 'now'
  if (seconds < 3600) return Math.round(seconds / 60) + 'm'
  if (seconds < 86400) return Math.round(seconds / 3600) + 'h'
  return Math.round(seconds / 86400) + 'd'
}

function plural(count, word) {
  return count + ' ' + word + (count === 1 ? '' : 's')
}

function MixBar({ byStatus }) {
  const parts = Object.entries(byStatus).filter(([, count]) => count > 0)
  const total = parts.reduce((sum, [, count]) => sum + count, 0)
  if (!total) return null
  return <div className="ml-mix" role="img" aria-label={parts.map(([status, count]) => count + ' ' + status).join(', ')}>
    {parts.map(([status, count]) => <span key={status} data-tone={tone(status)} style={{ flexGrow: count }} />)}
  </div>
}

function Dial({ value }) {
  // A 240° gauge with the gap at the bottom; lengths are in degrees.
  return <svg className="ml-dial" viewBox="0 0 36 36" aria-hidden>
    <circle cx="18" cy="18" r="15" pathLength="360" strokeDasharray="240 360" transform="rotate(150 18 18)" />
    {value > 0 && <circle cx="18" cy="18" r="15" data-fill pathLength="360"
      strokeDasharray={(240 * value / 100) + ' 360'} transform="rotate(150 18 18)" />}
  </svg>
}

function Overview({ session, active, onExperiment }) {
  const { data, error, reload } = usePoll(session, 'overview', active)
  if (!data) return error ? <Unreachable error={error} onRetry={reload} /> : <p className="ml-note" role="status">Loading overview…</p>
  if (!data.project) return <EmptyState title="No project yet" description="Link a run, or choose a project from the menu above." />
  const rate = data.finished ? Math.round(100 * data.succeeded / data.finished) : 0
  const attention = data.attention.length
  return <div className="ml-overview" data-stale={error ? '' : undefined}>
    {error && <Unreachable error={error} onRetry={reload} />}
    <p className="ml-meta">
      {plural(data.experiments.length, 'experiment')} · {plural(data.runs, 'run')}
      {data.fromSession > 0 && <> · {data.fromSession} from this chat</>}
    </p>
    <div className="ml-instruments">
      <div className="ml-instrument">
        <span className="ml-label">In flight</span>
        <strong>{data.inFlight}</strong>
        <span className="ml-units" aria-hidden>
          {Array.from({ length: Math.min(12, data.inFlight) }, (_, i) => <i key={i} />)}
        </span>
      </div>
      <div className="ml-instrument">
        <span className="ml-label">Success</span>
        <span className="ml-figure"><strong>{data.finished ? rate + '%' : '–'}</strong><Dial value={rate} /></span>
        <span className="ml-caption">of {data.finished} finished</span>
      </div>
      <div className="ml-instrument" data-alert={attention ? '' : undefined}>
        <span className="ml-label">Attention</span>
        <strong>{attention}</strong>
        <span className="ml-caption">failed or cancelled</span>
      </div>
    </div>
    <div className="ml-columns">
      <section aria-labelledby="ml-exp">
        <h3 id="ml-exp" className="ml-section">Experiments</h3>
        <ul className="ml-list">
          {data.experiments.map(experiment => {
            const failed = Object.entries(experiment.byStatus).filter(([status]) => ATTENTION.has(status)).reduce((sum, [, count]) => sum + count, 0)
            return <li key={experiment.id}>
              <button type="button" className="ml-experiment" onClick={() => onExperiment(experiment.id)}>
                <Beaker className="ml-icon" />
                <span className="ml-name">{experiment.name}</span>
                {failed > 0 && <span className="ml-failed">{Math.round(100 * failed / experiment.runs)}% failed</span>}
                <span className="ml-count">{experiment.runs}</span>
                <MixBar byStatus={experiment.byStatus} />
              </button>
            </li>
          })}
        </ul>
      </section>
      <section aria-labelledby="ml-att">
        <h3 id="ml-att" className="ml-section">Needs attention</h3>
        {attention ? <ul className="ml-list">
          {data.attention.slice(0, 8).map(row => <li key={row.run}>
            <a className="ml-attention" href={row.href} target="_blank" rel="noreferrer">
              <Glyph status={row.status} />
              <span className="ml-stack">
                <span className="ml-name">{row.name}</span>
                <span className="ml-sub">{row.experimentName}{row.fromSession && ' · this chat'}</span>
              </span>
              <span className="ml-time">{age(row.at)}</span>
            </a>
          </li>)}
        </ul> : <p className="ml-note">Nothing failed or cancelled.</p>}
      </section>
    </div>
  </div>
}

/** molab's own metrics view for one attempt, so every format molab can read is plotted the same way. */
function Metrics({ href, attempt }) {
  const frame = useRef(null)
  const [height, setHeight] = useState(180)
  const [unavailable, setUnavailable] = useState(false)
  const url = new URL(href)
  url.search = '?view=metrics'
  url.pathname += '/executions/' + encodeURIComponent(attempt) + '/monitor'
  const origin = url.origin
  useEffect(() => {
    const timeout = setTimeout(() => setUnavailable(true), 12000)
    function resize(event) {
      const data = event.data
      if (event.origin !== origin || event.source !== frame.current?.contentWindow ||
          data?.type !== 'molab:monitor-size' || !Number.isFinite(data.height)) return
      clearTimeout(timeout)
      setUnavailable(false)
      setHeight(Math.max(60, Math.min(1500, Math.ceil(data.height) + 2)))
    }
    window.addEventListener('message', resize)
    return () => { clearTimeout(timeout); window.removeEventListener('message', resize) }
  }, [origin])
  return <>
    {unavailable && <p className="ml-note" role="status">Metrics did not load. Open the run in molab to check the connection.</p>}
    <iframe ref={frame} title="Live metrics" className="ml-metrics" src={url.href} referrerPolicy="origin" style={{ height }} />
  </>
}

function RunDetail({ item }) {
  const tasks = item.tasks ?? []
  const done = tasks.filter(task => DONE.has(task.status)).length
  const failedTask = tasks.find(task => ATTENTION.has(task.status))
  return <div className="ml-detail">
    <div className="ml-detail-head">
      <StatusBadge status={item.status} />
      {item.nodes?.[0] && <code className="ml-task">{item.nodes[0]}</code>}
      {item.attempt && <span className="ml-sub">attempt {item.attempt}</span>}
    </div>
    {item.error && <Callout>{item.error}</Callout>}
    {!item.error && ATTENTION.has(item.status) && <Callout>
      {failedTask ? <>Task <code>{failedTask.name}</code> {failedTask.status}.</> : 'This attempt did not finish.'} Open it in molab for the log.
    </Callout>}
    {tasks.length > 0 && <div className="ml-progress">
      <Meter value={100 * done / tasks.length} status={item.status} />
      <span className="ml-sub">{done} of {plural(tasks.length, 'task')}</span>
    </div>}
    {item.attempt && <Metrics href={item.href} attempt={item.attempt} />}
    <div className="ml-actions">
      <Button variant="outline" href={item.href}><Open />Open in molab</Button>
    </div>
  </div>
}

function RunRow({ item, selected, onSelect }) {
  const tasks = item.tasks ?? []
  const done = tasks.filter(task => DONE.has(task.status)).length
  return <li className="ml-run" data-selected={selected ? '' : undefined}>
    <button type="button" className="ml-run-row" aria-expanded={selected} onClick={onSelect}>
      <Glyph status={item.error ? 'failed' : item.status} />
      <span className="ml-name">{item.name}</span>
      {item.attempt && <span className="ml-attempt">#{item.attempt.replace(/^e0*/, '')}</span>}
      {!selected && tasks.length > 0 && <span className="ml-run-progress">
        <Meter value={100 * done / tasks.length} status={item.status} />
        <span className="ml-sub">{done}/{tasks.length}{item.nodes?.[0] && <span className="ml-wide"> · {item.nodes[0]}</span>}</span>
      </span>}
      <span className="ml-time">{age(item.updated)}</span>
    </button>
    {selected && <RunDetail item={item} />}
  </li>
}

function Experiment({ name, items, selected, onSelect, open, onToggle }) {
  const [unfolded, unfold] = useState(false)
  const succeeded = items.filter(item => DONE.has(item.status) && !item.error)
  const rest = items.filter(item => !succeeded.includes(item))
  const visible = unfolded ? items : [...rest, ...succeeded.slice(0, SHOWN_SUCCEEDED)]
  const hidden = items.length - visible.length
  const tally = items.reduce((map, item) => map.set(item.status, (map.get(item.status) ?? 0) + 1), new Map())
  return <li className="ml-group">
    <button type="button" className="ml-group-row" aria-expanded={open} onClick={onToggle}>
      {open ? <ChevronDown className="ml-icon" /> : <ChevronRight className="ml-icon" />}
      <Beaker className="ml-icon" />
      <span className="ml-name">{name}</span>
      <span className="ml-tally">
        {[...tally].map(([status, count]) => <span key={status}><Glyph status={status} />{count}</span>)}
      </span>
    </button>
    {open && <ul className="ml-list">
      {visible.map(item => <RunRow key={item.key} item={item} selected={selected === item.key} onSelect={() => onSelect(item.key)} />)}
      {hidden > 0 && <li><button type="button" className="ml-fold" onClick={() => unfold(true)}>{hidden} more succeeded</button></li>}
    </ul>}
  </li>
}

function Runs({ data, error, reload, hideFinished, focus, onLink, onSwitch }) {
  const [selected, select] = useState(null)
  const [closed, setClosed] = useState(() => new Set())
  const [showOther, setShowOther] = useState(false)
  useEffect(() => {
    if (focus) setClosed(previous => { const next = new Set(previous); next.delete(focus.id); return next })
  }, [focus])
  if (!data) return error ? <Unreachable error={error} onRetry={reload} /> : <p className="ml-note" role="status">Loading runs…</p>
  const items = hideFinished ? data.items.filter(item => !DONE.has(item.status) || item.error) : data.items
  const groups = new Map()
  for (const item of items) {
    const group = groups.get(item.experiment) ?? { name: item.experimentName, items: [] }
    group.items.push(item)
    groups.set(item.experiment, group)
  }
  return <div data-stale={error ? '' : undefined}>
    {error && <Unreachable error={error} onRetry={reload} />}
    {data.discoveryError && <Callout>Only linked runs are shown: {data.discoveryError}</Callout>}
    {!data.items.length ? <EmptyState title="No runs from this chat yet"
      description="Runs the agent submits appear here. You can also link a run you started yourself."
      action={<Button variant="primary" onClick={onLink}><Link />Link a run</Button>} />
      : !items.length ? <p className="ml-note">Every run has finished. Turn off “Hide finished” to see them.</p>
        : <ul className="ml-list ml-tree">
          {[...groups].map(([key, group]) => <Experiment key={key} {...group} selected={selected}
            onSelect={item => select(current => current === item ? null : item)}
            open={!closed.has(key)} onToggle={() => setClosed(previous => {
              const next = new Set(previous)
              next.has(key) ? next.delete(key) : next.add(key)
              return next
            })} />)}
        </ul>}
    {data.other.length > 0 && <div className="ml-other">
      <button type="button" className="ml-group-row" aria-expanded={showOther} onClick={() => setShowOther(value => !value)}>
        {showOther ? <ChevronDown className="ml-icon" /> : <ChevronRight className="ml-icon" />}
        <span className="ml-name">Other projects</span>
        <span className="ml-count">{data.other.reduce((sum, project) => sum + project.runs, 0)}</span>
      </button>
      {showOther && <ul className="ml-list">
        {data.other.map(project => <li key={project.id}>
          <button type="button" className="ml-other-row" onClick={() => onSwitch(project.id)} title="Switch to this project">
            <Folder className="ml-icon" />
            <span className="ml-name">{project.name}</span>
            <span className="ml-sub">{plural(project.runs, 'run')}{project.failed > 0 && ' · ' + project.failed + ' failed'}</span>
          </button>
        </li>)}
      </ul>}
    </div>}
  </div>
}

function Unreachable({ error, onRetry }) {
  return <div className="ml-unreachable">
    <Callout>Can’t reach molab · {error}</Callout>
    <IconAction icon={<ArrowClockwise />} label="Retry" onClick={onRetry} />
  </div>
}

function ProjectMenu({ session, current, other, onSwitch }) {
  const [projects, setProjects] = useState(null)
  const [error, setError] = useState('')
  const load = () => request(session, { view: 'projects' }).then(setProjects, failure => setError(failure.message))
  const here = new Set([current?.id, ...other.map(project => project.id)])
  return <Menu label="Switch project" onOpen={load} trigger={<>
    <Folder className="ml-icon" />
    <span className="ml-name">{current?.name ?? 'Choose a project'}</span>
    <ChevronDown className="ml-icon" />
  </>}>
    {close => {
      const choose = id => () => { close(); onSwitch(id) }
      return <>
        <MenuLabel>This conversation</MenuLabel>
        {current && <MenuItem onSelect={close}>
          <Checkmark className="ml-icon" /><span className="ml-name">{current.name}</span><span className="ml-sub">Bound</span>
        </MenuItem>}
        {other.map(project => <MenuItem key={project.id} onSelect={choose(project.id)}>
          <span className="ml-menu-gap" /><span className="ml-name">{project.name}</span><span className="ml-sub">{plural(project.runs, 'run')} here</span>
        </MenuItem>)}
        <MenuDivider />
        <MenuLabel>Other projects</MenuLabel>
        {error ? <MenuItem disabled>{error}</MenuItem>
          : !projects ? <MenuItem disabled>Loading…</MenuItem>
            : projects.filter(project => !here.has(project.id)).map(project =>
              <MenuItem key={project.id} onSelect={choose(project.id)}>
                <span className="ml-menu-gap" /><span className="ml-name">{project.name}</span>
              </MenuItem>)}
        {current && <>
          <MenuDivider />
          <MenuItem href={current.href.replace(/\/[^/]*$/, '')} onSelect={close}>
            <span className="ml-menu-gap" /><span className="ml-name">Browse projects in molab</span><Open className="ml-icon" />
          </MenuItem>
        </>}
      </>
    }}
  </Menu>
}

function LinkForm({ session, onDone }) {
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async event => {
    event.preventDefault()
    setBusy(true)
    try {
      await request(session, { method: 'POST', body: { link } })
      onDone()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return <form className="ml-link" onSubmit={submit}>
    <input autoFocus value={link} onChange={event => { setLink(event.target.value); setError('') }}
      placeholder="Paste a molab run link" aria-label="molab run link" aria-invalid={Boolean(error)} />
    <Button variant="primary" type="submit" disabled={!link || busy}>Link</Button>
    {error && <p className="ml-error" role="alert">{error}</p>}
  </form>
}

function Panel({ session, visible }) {
  const [tab, setTab] = useState('overview')
  const [linking, setLinking] = useState(false)
  const [hideFinished, setHideFinished] = useState(false)
  const [focus, setFocus] = useState(null)
  const [switchError, setSwitchError] = useState('')
  // The run list also names the bound project and the session's other projects for the header.
  const runs = usePoll(session, null, visible)
  const project = runs.data?.project
  const switchTo = async next => {
    try {
      await request(session, { method: 'PUT', body: { project: next } })
      setSwitchError('')
      runs.reload()
    } catch (failure) { setSwitchError(failure.message) }
  }
  const host = project ? new URL(project.href).host : ''
  return <div className="ml-body">
    <header className="ml-toolbar">
      <ProjectMenu session={session} current={project} other={runs.data?.other ?? []} onSwitch={switchTo} />
      <span className="ml-spacer" />
      <IconAction icon={<Link />} label="Link a run" selected={linking} onClick={() => setLinking(value => !value)} />
      {tab === 'runs' && <IconAction icon={<EyeOff />} label="Hide finished" selected={hideFinished}
        onClick={() => setHideFinished(value => !value)} />}
      {project && <IconAction icon={<Open />} label="Open project in molab" href={project.href} />}
    </header>
    {linking && <LinkForm session={session} onDone={() => { setLinking(false); setTab('runs'); runs.reload() }} />}
    {switchError && <Callout>{switchError}</Callout>}
    <TabList label="molab views" value={tab} onChange={setTab} tabs={[
      { value: 'overview', label: 'Overview' },
      { value: 'runs', label: <>Runs{runs.data?.items.length ? <span className="ml-counter">{runs.data.items.length}</span> : null}</> },
    ]} />
    {tab === 'overview' ? <TabPanel value="overview">
      <Overview key={project?.id} session={session} active={visible}
        onExperiment={experiment => { setFocus({ id: experiment }); setTab('runs') }} />
    </TabPanel> : <TabPanel value="runs">
      <Runs data={runs.data} error={runs.error} reload={runs.reload} hideFinished={hideFinished} focus={focus}
        onLink={() => setLinking(true)} onSwitch={switchTo} />
    </TabPanel>}
    <footer className="ml-status">
      <span className="ml-live" data-error={runs.error ? '' : undefined} />
      {runs.error ? 'Offline · retrying' : 'Live · refresh ' + REFRESH / 1000 + ' s'}
      {host && <span className="ml-host">{host}</span>}
    </footer>
  </div>
}

function Tab({ sessionId, useTabInfo }) {
  const { tab } = useTabInfo()
  return <>
    <style>{styles}</style>
    <div className="ml-panel">
      {sessionId ? <Panel key={sessionId} session={sessionId} visible={tab.visible} />
        : <EmptyState title="Open a conversation" description="molab follows the runs of the current conversation." />}
    </div>
  </>
}

export function apply(ctx) {
  ctx.effect(() => ctx.sidebarRightTabs.register({ id, kind: 'molab-tasks', title, guide: [{ id: 'molab', title, order: 45 }] }))
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: id }, Tab))
  ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: id }, title))
}
