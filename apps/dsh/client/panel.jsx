import { ui } from "../../web/src/lib/ui-tokens";
import { plot } from "../../web/src/lib/chart-tokens";
import { ProductMark } from '../../web/src/app/shell/ProductMark'
import { ErrorBar } from '@molcrafts/ui/react-error'
import { dark, light } from "../../web/src/lib/brand";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Badge,
  Tooltip,
  Button,
  Field,
  FluentProvider,
  Input,
  Link,
  Menu,
  MenuDivider,
  MenuGroupHeader,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  PortalMountNodeProvider,
  ProgressBar,
  Subtitle2,
  Tab,
  TabList,
  ToggleButton,
  Toolbar,
  ToolbarButton,
  createCSSRuleFromTheme,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components'
import {
  ArrowClockwiseRegular,
  BeakerRegular,
  CheckmarkRegular,
  ChevronDownRegular,
  ChevronRightRegular,
  EyeOffRegular,
  FolderRegular,
  LinkRegular,
  OpenRegular,
} from '@fluentui/react-icons'
import documentReset from '../../web/src/styles/document-reset.css'
import { runStatus } from './run-status.js'

export const inject = ['sidebarRightTabs', 'slots', 'theme']
const id = '@molcrafts/molab-dsh'
const title = () => 'MolAb'
const REFRESH = ui.timing.liveRefresh

async function request(session, { view, method = 'GET', body, signal } = {}) {
  const url =
    '/molab-tasks/session?session=' + encodeURIComponent(session) + (view ? '&view=' + view : '')
  const response = await fetch(url, {
    method,
    signal,
    credentials: 'same-origin',
    ...(body
      ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not reach molab')
  return result
}

/** Poll one view every REFRESH ms while the tab is visible; keep the last good value on failure. */
function usePoll(session, view, active) {
  const [state, setState] = useState({ data: null, error: '' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active || !session) return
    const control = new AbortController()
    let timer
    const load = async () => {
      try {
        const data = await request(session, { view, signal: control.signal })
        setState({ data, error: '' })
      } catch (error) {
        if (control.signal.aborted) return
        setState(previous => ({ ...previous, error: error.message }))
      }
      if (!control.signal.aborted && document.visibilityState === 'visible')
        timer = setTimeout(load, REFRESH)
    }
    const wake = () => {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer)
        load()
      }
    }
    load()
    document.addEventListener('visibilitychange', wake)
    return () => {
      control.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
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

const useStyles = makeStyles({
  panel: {
    ...typographyStyles.body1,
    height: '100%',
    overflow: 'auto',
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  body: {
    display: 'flex',
    minHeight: '100%',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  content: { padding: tokens.spacingHorizontalM },
  instruments: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: tokens.spacingHorizontalS,
  },
  item: { width: '100%', justifyContent: 'flex-start', textAlign: 'start', flexWrap: 'wrap' },
  name: { minWidth: 0, overflowWrap: 'anywhere', flexGrow: 1 },
  muted: { color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200 },
  dial: {
    width: ui.row.medium,
    height: ui.row.medium,
    fill: 'none',
    stroke: tokens.colorNeutralStroke2,
    strokeWidth: plot.line.heavy,
  },
  fill: { stroke: tokens.colorStatusSuccessForeground1 },
  metrics: { width: '100%', border: 0 },
  mix: {
    display: 'flex',
    height: ui.marker.small,
    minWidth: ui.row.spacious,
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusCircular,
  },
  footer: {
    marginTop: 'auto',
    padding: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
})

function RunStatus({ status }) {
  const { label, color, ink, icon: Icon } = runStatus(status)
  return (
    <Badge appearance="ghost" color={color} icon={<Icon color={ink} />}>
      {label}
    </Badge>
  )
}

function EmptyState({ title, action }) {
  const styles = useStyles()
  return (
    <section className={styles.content}>
      <Subtitle2 as="h3" block>{title}</Subtitle2>
      {action}
    </section>
  )
}

function MixBar({ byStatus }) {
  const styles = useStyles()
  const parts = Object.entries(byStatus).filter(([, count]) => count > 0)
  const total = parts.reduce((sum, [, count]) => sum + count, 0)
  if (!total) return null
  return (
    <div
      className={styles.mix}
      role="img"
      aria-label={parts.map(([status, count]) => count + ' ' + status).join(', ')}
    >
      {parts.map(([status, count]) => (
        <span key={status} style={{ flexGrow: count, backgroundColor: runStatus(status).ink }} />
      ))}
    </div>
  )
}

function Dial({ value }) {
  const styles = useStyles()
  // A 240° gauge with the gap at the bottom; lengths are in degrees.
  return (
    <svg className={styles.dial} viewBox="0 0 36 36" aria-hidden>
      <circle
        cx="18"
        cy="18"
        r="15"
        pathLength="360"
        strokeDasharray="240 360"
        transform="rotate(150 18 18)"
      />
      {value > 0 && (
        <circle
          cx="18"
          cy="18"
          r="15"
          className={styles.fill}
          pathLength="360"
          strokeDasharray={(240 * value) / 100 + ' 360'}
          transform="rotate(150 18 18)"
        />
      )}
    </svg>
  )
}

function Overview({ data, error, onExperiment, onLink }) {
  const styles = useStyles()
  if (error || !data)
    return error ? (
      <ErrorBar sentence="Could not load the MolAb workspace." detail={error} />
    ) : (
      <p role="status">Loading overview…</p>
    )
  if (!data.project)
    return (
      <EmptyState
        title="No project yet"
        action={
          <Button appearance="primary" onClick={onLink}>
            Link a run
          </Button>
        }
      />
    )
  const rate = data.finished ? Math.round((100 * data.succeeded) / data.finished) : 0
  const attention = data.attention.length
  return (
    <div className={styles.content}>
      <p>
        {plural(data.experiments.length, 'experiment')} · {plural(data.runs, 'run')}
        {data.fromSession > 0 && <> · {data.fromSession} from this chat</>}
      </p>
      <div className={styles.instruments}>
        <div className={styles.stack}>
          <span className={styles.muted}>In flight</span>
          <strong>{data.inFlight}</strong>
          <ProgressBar aria-label="Runs in flight" value={Math.min(12, data.inFlight)} max={12} />
        </div>
        <div className={styles.stack}>
          <span className={styles.muted}>Success</span>
          <span className={styles.row}>
            <strong>{data.finished ? rate + '%' : '–'}</strong>
            <Dial value={rate} />
          </span>
          <span className={styles.muted}>of {data.finished} finished</span>
        </div>
        <div className={styles.stack}>
          <span className={styles.muted}>Attention</span>
          <strong>{attention}</strong>
          <span className={styles.muted}>failed or cancelled</span>
        </div>
      </div>
      <div>
        <section aria-labelledby="ml-exp">
          <Subtitle2 as="h3" block id="ml-exp">Experiments</Subtitle2>
          <ul>
            {data.experiments.map(experiment => {
              const failed = Object.entries(experiment.byStatus)
                .filter(([status]) => ATTENTION.has(status))
                .reduce((sum, [, count]) => sum + count, 0)
              return (
                <li key={experiment.id}>
                  <Button
                    appearance="subtle"
                    type="button"
                    className={styles.item}
                    onClick={() => onExperiment(experiment.id)}
                  >
                    <BeakerRegular />
                    <span className={styles.name}>{experiment.name}</span>
                    {failed > 0 && (
                      <Badge appearance="tint" color="danger">
                        {Math.round((100 * failed) / experiment.runs)}% failed
                      </Badge>
                    )}
                    <span className={styles.muted}>{experiment.runs}</span>
                    <MixBar byStatus={experiment.byStatus} />
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
        <section aria-labelledby="ml-att">
          <Subtitle2 as="h3" block id="ml-att">Needs attention</Subtitle2>
          {attention ? (
            <ul>
              {data.attention.slice(0, 8).map(row => (
                <li key={row.run}>
                  <Link className={styles.item} href={row.href} target="_blank" rel="noreferrer">
                    <RunStatus status={row.status} />
                    <span className={styles.stack}>
                      <span className={styles.name}>{row.name}</span>
                      <span className={styles.muted}>
                        {row.experimentName}
                        {row.fromSession && ' · this chat'}
                      </span>
                    </span>
                    <span className={styles.muted}>{age(row.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing failed or cancelled.</p>
          )}
        </section>
      </div>
    </div>
  )
}

/** molab's own metrics view for one attempt, so every format molab can read is plotted the same way. */
function Metrics({ href, attempt }) {
  const styles = useStyles()
  const frame = useRef(null)
  const [height, setHeight] = useState(180)
  const [unavailable, setUnavailable] = useState(false)
  const url = new URL(href)
  url.search = '?view=metrics'
  url.pathname += '/executions/' + encodeURIComponent(attempt) + '/monitor'
  const origin = url.origin
  useEffect(() => {
    const timeout = setTimeout(() => setUnavailable(true), ui.timing.embedTimeout)
    function resize(event) {
      const data = event.data
      if (
        event.origin !== origin ||
        event.source !== frame.current?.contentWindow ||
        data?.type !== 'molab:monitor-size' ||
        !Number.isFinite(data.height)
      )
        return
      clearTimeout(timeout)
      setUnavailable(false)
      setHeight(Math.max(60, Math.min(1500, Math.ceil(data.height) + 2)))
    }
    window.addEventListener('message', resize)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('message', resize)
    }
  }, [origin])
  return (
    <>
      {unavailable && (
        <p role="status">Metrics did not load. Open the run in molab to check the connection.</p>
      )}
      <iframe
        ref={frame}
        title="Live metrics"
        className={styles.metrics}
        src={url.href}
        referrerPolicy="origin"
        style={{ height }}
      />
    </>
  )
}

function RunDetail({ item }) {
  const styles = useStyles()
  const tasks = item.tasks ?? []
  const done = tasks.filter(task => DONE.has(task.status)).length
  const failedTask = tasks.find(task => ATTENTION.has(task.status))
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <RunStatus status={item.status} />
        {item.nodes?.[0] && <code>{item.nodes[0]}</code>}
        {item.attempt && <span className={styles.muted}>attempt {item.attempt}</span>}
      </div>
      {item.error && (
        <ErrorBar sentence={`Could not load ${item.name || item.run}.`} detail={item.error} />
      )}
      {!item.error && ATTENTION.has(item.status) && (
        <ErrorBar
          sentence={failedTask ? `Task ${failedTask.name} ${failedTask.status}.` : 'The attempt did not finish.'}
          explanation="Open the run log in MolAb to inspect the attempt."
        />
      )}
      {tasks.length > 0 && (
        <div className={styles.row}>
          <ProgressBar value={done} max={tasks.length} aria-label="Finished tasks" />
          <span className={styles.muted}>
            {done} of {plural(tasks.length, 'task')}
          </span>
        </div>
      )}
      {item.attempt && <Metrics href={item.href} attempt={item.attempt} />}
      <div className={styles.row}>
        <Button appearance="outline" as="a" target="_blank" rel="noreferrer" href={item.href}>
          <OpenRegular />
          Open in molab
        </Button>
      </div>
    </div>
  )
}

function RunRow({ item, selected, onSelect }) {
  const styles = useStyles()
  const tasks = item.tasks ?? []
  const done = tasks.filter(task => DONE.has(task.status)).length
  return (
    <li>
      <Button
        appearance="subtle"
        type="button"
        className={styles.item}
        aria-expanded={selected}
        onClick={onSelect}
      >
        <RunStatus status={item.error ? 'unavailable' : item.status} />
        <span className={styles.name}>{item.name}</span>
        {item.attempt && <span className={styles.muted}>#{item.attempt.replace(/^e0*/, '')}</span>}
        {!selected && tasks.length > 0 && (
          <span className={styles.row}>
            <ProgressBar value={done} max={tasks.length} aria-label="Finished tasks" />
            <span className={styles.muted}>
              {done}/{tasks.length}
              {item.nodes?.[0] && <span> · {item.nodes[0]}</span>}
            </span>
          </span>
        )}
        <span className={styles.muted}>{age(item.updated)}</span>
      </Button>
      {selected && <RunDetail item={item} />}
    </li>
  )
}

function Experiment({ name, items, selected, onSelect, open, onToggle }) {
  const styles = useStyles()
  const [unfolded, unfold] = useState(false)
  const succeeded = items.filter(item => DONE.has(item.status) && !item.error)
  const rest = items.filter(item => !succeeded.includes(item))
  const visible = unfolded ? items : [...rest, ...succeeded.slice(0, ui.list.brief)]
  const hidden = items.length - visible.length
  const tally = items.reduce(
    (map, item) => map.set(item.status, (map.get(item.status) ?? 0) + 1),
    new Map(),
  )
  return (
    <li>
      <Button
        appearance="subtle"
        type="button"
        className={styles.item}
        aria-expanded={open}
        onClick={onToggle}
      >
        {open ? <ChevronDownRegular /> : <ChevronRightRegular />}
        <BeakerRegular />
        <span className={styles.name}>{name}</span>
        <span className={styles.row}>
          {[...tally].map(([status, count]) => (
            <span key={status}>
              <RunStatus status={status} />
              {count}
            </span>
          ))}
        </span>
      </Button>
      {open && (
        <ul>
          {visible.map(item => (
            <RunRow
              key={item.key}
              item={item}
              selected={selected === item.key}
              onSelect={() => onSelect(item.key)}
            />
          ))}
          {hidden > 0 && (
            <li>
              <Button appearance="subtle" type="button" onClick={() => unfold(true)}>
                {hidden} more succeeded
              </Button>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

function Runs({ data, error, hideFinished, clearFilter, focus, onLink, onSwitch }) {
  const styles = useStyles()
  const [selected, select] = useState(null)
  const [closed, setClosed] = useState(() => new Set())
  const [showOther, setShowOther] = useState(false)
  useEffect(() => {
    if (focus)
      setClosed(previous => {
        const next = new Set(previous)
        next.delete(focus.id)
        return next
      })
  }, [focus])
  if (error || !data)
    return error ? (
      <ErrorBar sentence="Could not load the MolAb workspace." detail={error} />
    ) : (
      <p role="status">Loading runs…</p>
    )
  const items = hideFinished
    ? data.items.filter(item => !DONE.has(item.status) || item.error)
    : data.items
  const groups = new Map()
  for (const item of items) {
    const group = groups.get(item.experiment) ?? { name: item.experimentName, items: [] }
    group.items.push(item)
    groups.set(item.experiment, group)
  }
  return (
    <div>
      {data.discoveryError && (
        <ErrorBar sentence="Could not discover runs from this conversation." detail={data.discoveryError} />
      )}
      {!data.items.length ? (
        <EmptyState
          title="No runs from this chat yet"
          action={
            <Button appearance="primary" onClick={onLink}>
              <LinkRegular />
              Link a run
            </Button>
          }
        />
      ) : !items.length ? (
        <EmptyState
          title="No unfinished runs"
          action={<Button onClick={clearFilter}>Clear filter</Button>}
        />
      ) : (
        <ul>
          {[...groups].map(([key, group]) => (
            <Experiment
              key={key}
              {...group}
              selected={selected}
              onSelect={item => select(current => (current === item ? null : item))}
              open={!closed.has(key)}
              onToggle={() =>
                setClosed(previous => {
                  const next = new Set(previous)
                  next.has(key) ? next.delete(key) : next.add(key)
                  return next
                })
              }
            />
          ))}
        </ul>
      )}
      {data.other.length > 0 && (
        <div className={styles.content}>
          <Button
            appearance="subtle"
            type="button"
            className={styles.item}
            aria-expanded={showOther}
            onClick={() => setShowOther(value => !value)}
          >
            {showOther ? <ChevronDownRegular /> : <ChevronRightRegular />}
            <span className={styles.name}>Other projects</span>
            <span className={styles.muted}>
              {data.other.reduce((sum, project) => sum + project.runs, 0)}
            </span>
          </Button>
          {showOther && (
            <ul>
              {data.other.map(project => (
                <li key={project.id}>
                  <Button
                    appearance="subtle"
                    type="button"
                    className={styles.item}
                    onClick={() => onSwitch(project.id)}
                    title="Switch to this project"
                  >
                    <FolderRegular />
                    <span className={styles.name}>{project.name}</span>
                    <span className={styles.muted}>
                      {plural(project.runs, 'run')}
                      {project.failed > 0 && ' · ' + project.failed + ' failed'}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function ProjectMenu({ session, current, other, onSwitch }) {
  const [projects, setProjects] = useState(null)
  const [error, setError] = useState('')
  const load = () =>
    request(session, { view: 'projects' }).then(setProjects, failure => setError(failure.message))
  const here = new Set([current?.id, ...other.map(project => project.id)])
  return (
    <Menu
      onOpenChange={(_, data) => {
        if (data.open) load()
      }}
    >
      <MenuTrigger disableButtonEnhancement>
        <Button appearance="subtle" aria-label="Switch project" icon={<FolderRegular />}>
          {current?.name ?? 'Choose a project'} <ChevronDownRegular />
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuGroupHeader>This conversation</MenuGroupHeader>
          {current && <MenuItem icon={<CheckmarkRegular />}>{current.name} · Bound</MenuItem>}
          {other.map(project => (
            <MenuItem key={project.id} onClick={() => onSwitch(project.id)}>
              {project.name} · {plural(project.runs, 'run')} here
            </MenuItem>
          ))}
          <MenuDivider />
          <MenuGroupHeader>Other projects</MenuGroupHeader>
          {error ? (
            <ErrorBar sentence="Could not list projects." detail={error} />
          ) : !projects ? (
            <MenuItem disabled>Loading…</MenuItem>
          ) : (
            projects
              .filter(project => !here.has(project.id))
              .map(project => (
                <MenuItem key={project.id} onClick={() => onSwitch(project.id)}>
                  {project.name}
                </MenuItem>
              ))
          )}
          {current && (
            <>
              <MenuDivider />
              <MenuItem
                as="a"
                href={current.href.replace(/\/[^/]*$/, '')}
                target="_blank"
                rel="noreferrer"
                icon={<OpenRegular />}
              >
                Browse projects in molab
              </MenuItem>
            </>
          )}
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}

function LinkForm({ session, onDone }) {
  const styles = useStyles()
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async event => {
    event.preventDefault()
    setBusy(true)
    try {
      await request(session, { method: 'POST', body: { link } })
      onDone()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className={styles.row} onSubmit={submit}>
      <Field label="Molab run link">
        <Input appearance="underline"
          autoFocus
          value={link}
          onChange={(_, data) => {
            setLink(data.value)
            setError('')
          }}
          placeholder="Paste a molab run link"
        />
      </Field>
      {error && <ErrorBar sentence="Could not link the run." detail={error} />}
      <Button appearance="primary" type="submit" disabled={!link || busy}>
        Link
      </Button>
    </form>
  )
}

function Panel({ session, visible }) {
  const styles = useStyles()
  const [tab, setTab] = useState('overview')
  const [linking, setLinking] = useState(false)
  const [hideFinished, setHideFinished] = useState(false)
  const [focus, setFocus] = useState(null)
  const [switchError, setSwitchError] = useState('')
  // The run list also names the bound project and the session's other projects for the header.
  const runs = usePoll(session, null, visible)
  const overview = usePoll(session, 'overview', visible && tab === 'overview')
  const project = runs.data?.project
  const switchTo = async next => {
    try {
      await request(session, { method: 'PUT', body: { project: next } })
      setSwitchError('')
      runs.reload()
      overview.reload()
    } catch (failure) {
      setSwitchError(failure.message)
    }
  }
  const host = project ? new URL(project.href).host : ''
  return (
    <div className={styles.body}>
      <Toolbar aria-label="Project actions">
        <Tooltip content="Refresh panel" relationship="label">
          <ToolbarButton
            aria-label="Refresh panel"
            icon={<ArrowClockwiseRegular />}
            onClick={() => {
              runs.reload()
              overview.reload()
            }}
          />
        </Tooltip>
        <ProjectMenu
          session={session}
          current={project}
          other={runs.data?.other ?? []}
          onSwitch={switchTo}
        />

        <Tooltip content="Link a run" relationship="label">
          <ToggleButton
            appearance="subtle"
            icon={<LinkRegular />}
            aria-label="Link a run"
            checked={linking}
            onClick={() => setLinking(value => !value)}
          />
        </Tooltip>
        {tab === 'runs' && (
          <Tooltip content="Hide finished" relationship="label">
            <ToggleButton
              appearance="subtle"
              icon={<EyeOffRegular />}
              aria-label="Hide finished"
              checked={hideFinished}
              onClick={() => setHideFinished(value => !value)}
            />
          </Tooltip>
        )}
        {project && (
          <Tooltip content="Open project in molab" relationship="label">
            <ToolbarButton
              as="a"
              target="_blank"
              rel="noreferrer"
              icon={<OpenRegular />}
              aria-label="Open project in molab"
              href={project.href}
            />
          </Tooltip>
        )}
      </Toolbar>
      {linking && (
        <LinkForm
          session={session}
          onDone={() => {
            setLinking(false)
            setTab('runs')
            runs.reload()
          }}
        />
      )}
      {switchError && (
        <ErrorBar sentence="Could not switch projects." detail={switchError} />
      )}
      <TabList
        aria-label="molab views"
        selectedValue={tab}
        onTabSelect={(_, data) => setTab(data.value)}
      >
        <Tab id="molab-overview-tab" value="overview">
          Overview
        </Tab>
        <Tab id="molab-runs-tab" value="runs">
          Runs {runs.data?.items.length > 0 && <Badge>{runs.data.items.length}</Badge>}
        </Tab>
      </TabList>
      {tab === 'overview' ? (
        <div role="tabpanel" aria-labelledby="molab-overview-tab">
          <Overview
            onLink={() => setLinking(true)}
            key={project?.id}
            data={overview.data}
            error={overview.error}
            onExperiment={experiment => {
              setFocus({ id: experiment })
              setTab('runs')
            }}
          />
        </div>
      ) : (
        <div role="tabpanel" aria-labelledby="molab-runs-tab">
          <Runs
            data={runs.data}
            error={runs.error}
            hideFinished={hideFinished}
            clearFilter={() => setHideFinished(false)}
            focus={focus}
            onLink={() => setLinking(true)}
            onSwitch={switchTo}
          />
        </div>
      )}
      <footer className={styles.footer}>
        {runs.error ? 'Offline · retrying' : 'Live · refresh ' + REFRESH / 1000 + ' s'}
        {host && <span className={styles.muted}>{host}</span>}
      </footer>
    </div>
  )
}

export function apply(ctx) {
  const readTheme = () => ctx.theme.getTheme().active.colorScheme
  const subscribe = notify => ctx.on('theme/change', notify)
  function SessionTab({ sessionId, useTabInfo }) {
    const styles = useStyles()
    const scheme = useSyncExternalStore(subscribe, readTheme)
    const theme = scheme === 'dark' ? dark : light
    const id = useId()
    const [mount, setMount] = useState(null)
    useLayoutEffect(() => {
      if (!mount) return
      const doc = mount.ownerDocument
      const selector = '#' + CSS.escape(id)
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(
        createCSSRuleFromTheme(selector, theme) + '\n@scope (' + selector + ') { ' + documentReset + ' }',
      )
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]
      return () => {
        doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(item => item !== sheet)
      }
    }, [id, mount, theme])
    const { tab } = useTabInfo()
    return (
      <div id={id} ref={setMount} className={styles.panel}>
        <FluentProvider theme={theme}>
          <PortalMountNodeProvider value={mount}>
            {sessionId ? (
              <Panel key={sessionId} session={sessionId} visible={tab.visible} />
            ) : (
              <EmptyState
                title="Open a conversation"

              />
            )}
          </PortalMountNodeProvider>
        </FluentProvider>
      </div>
    )
  }
  ctx.effect(() =>
    ctx.sidebarRightTabs.register({
      id,
      kind: 'molab-tasks',
      title,
      guide: [{ id: 'molab', title, order: 45 }],
    }),
  )
  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register({ name: 'sidebar.right.pane.tab', key: id }, SessionTab),
  )
  ctx.slots.inject('sidebar.right.pane.tab.title', () =>
    ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: id }, ProductMark),
  )
}
