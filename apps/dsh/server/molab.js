// The configured pair identifies one served workspace. The browser and host may reach it at different addresses.
export function baseUrl(value) {
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('Expected an HTTP(S) base URL without credentials or query')
  return url.href.replace(/\/+$/, '')
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[\w-][\w.-]{0,199}$/.test(value)) throw new Error('Invalid molab identifier')
  return value
}

export function runRef(input) {
  return {
    project: identifier(input.project), experiment: identifier(input.experiment), run: identifier(input.run),
    attempt: input.attempt == null || input.attempt === '' ? null : identifier(input.attempt),
  }
}

export function fromDashboard(link, dashboard) {
  const url = new URL(link)
  const prefix = dashboard + '/projects/'
  if (!url.href.startsWith(prefix)) throw new Error('Use a link from the configured molab workspace')
  const parts = url.href.slice(prefix.length).split(/[?#]/, 1)[0].split('/')
  if (parts.length === 1) return { project: identifier(decodeURIComponent(parts[0])) }
  const monitor = parts.length === 8 && parts[5] === 'executions' && parts[7] === 'monitor'
  if ((!monitor && parts.length !== 5) || parts[1] !== 'experiments' || parts[3] !== 'runs')
    throw new Error('Copy a URL from a molab project, run, or monitor page')
  return runRef({project: decodeURIComponent(parts[0]), experiment: decodeURIComponent(parts[2]),
    run: decodeURIComponent(parts[4]), attempt: monitor ? decodeURIComponent(parts[6]) : url.searchParams.get('attempt')})
}

function pathOf(ref) {
  return '/projects/' + ref.project + '/experiments/' + ref.experiment + '/runs/' + ref.run
}

export class Molab {
  constructor({ api, dashboard, token }) {
    this.api = baseUrl(api)
    this.dashboard = baseUrl(dashboard || api)
    this.token = token
  }

  async get(path, signal) {
    const response = await fetch(this.api + '/api' + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), redirect: 'error',
      headers: this.token ? { authorization: 'Bearer ' + this.token } : {},
    })
    if (!response.ok) throw Object.assign(new Error('molab HTTP ' + response.status), { status: response.status })
    return response.json()
  }

  href(ref, attempt = ref.attempt) {
    return this.dashboard + pathOf(ref) + (attempt ? '?attempt=' + encodeURIComponent(attempt) : '')
  }

  async inspect(ref, signal) {
    const path = pathOf(ref)
    const run = await this.get(path, signal)
    if (run.id !== ref.run || run.projectId !== ref.project || run.experimentId !== ref.experiment)
      throw new Error('molab returned a different run')
    const attempt = ref.attempt ? run.executions.find(item => item.id === ref.attempt) : run.executions.at(-1)
    if (ref.attempt && !attempt) throw Object.assign(new Error('Execution not found in molab'), { status: 404 })
    const row = { name: run.name || run.id, status: attempt?.status ?? 'pending', attempt: attempt?.id ?? null,
      updated: attempt?.finishedAt || attempt?.startedAt || attempt?.createdAt || run.created,
      href: this.href(ref, attempt?.id), nodes: [] }
    if (attempt) {
      // A missing journal should not hide the known run status.
      try {
        const { workflow } = await this.get(path + '/executions/' + identifier(attempt.id) + '/workflow', signal)
        const tasks = workflow?.task_configs || []
        row.tasks = tasks.map(task => ({ name: task.task_id, status: task.status }))
        row.nodes = tasks.filter(task => task.status === 'running').map(task => task.task_id)
        const stamps = [row.updated, workflow?.finished_at, ...tasks.flatMap(task => [task.started_at, task.finished_at])]
        row.updated = stamps.filter(value => Number.isFinite(Date.parse(value))).sort((a,b) => Date.parse(b) - Date.parse(a))[0] ?? row.updated
      } catch (error) {
        signal.throwIfAborted()
        row.journalUnavailable = true
      }
    }
    return row
  }
}
