import { createHash } from 'node:crypto'
import { runRef } from './molab.js'

// molab execution states that need a person to look (DESIGN.md "Attention").
const ATTENTION = new Set(['failed', 'cancelled', 'interrupted'])
const FINISHED = new Set(['succeeded', ...ATTENTION])

export class SessionTasks {
  constructor(table, molab, projects) {
    this.table = table
    this.molab = molab
    this.projects = projects
    this.bindingWrites = new Map()
  }

  projectKey(session) {
    return createHash('sha256').update(JSON.stringify([this.molab.api, session])).digest('hex')
  }

  projectHref(id) {
    return this.molab.dashboard + '/projects/' + encodeURIComponent(id)
  }

  /** The session's project. An implicit bind only claims an unbound session; an explicit one switches it. */
  async bind(session, project, { explicit = false, name } = {}) {
    const key = this.projectKey(session)
    // Domain writes become visible after durability. Serialize claims for the same session.
    const previous = this.bindingWrites.get(key) ?? Promise.resolve()
    const write = previous.catch(() => {}).then(async () => {
      const current = this.projects.get(key)?.project
      if (current === project || (current && !explicit)) return
      await this.projects.put(key, name ? { project, name } : { project })
    })
    this.bindingWrites.set(key, write)
    try { await write } finally { if (this.bindingWrites.get(key) === write) this.bindingWrites.delete(key) }
  }

  async attach(session, input, signal) {
    if (!session) throw new Error('A DSH session is required')
    const ref = runRef(input)
    const live = await this.molab.inspect(ref, signal)
    await this.bind(session, ref.project)
    await this.saveLink(session, ref)
    return live
  }

  linkKey(session, ref) {
    const identity = { session, workspace: this.molab.api, ...runRef(ref) }
    return createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  }

  async saveLink(session, ref) {
    await this.table.put(this.linkKey(session, ref), { session, workspace: this.molab.api, ...runRef(ref) })
  }

  /** Every attempt this session submitted (discovered by `dsh_session_id`) or linked, newest attempt per run. */
  async sessionRefs(session, signal) {
    const linked = [...this.table.entries()].map(([, row]) => row)
      .filter(row => row.session === session && row.workspace === this.molab.api)
    const catalog = new Map()
    const attempts = new Map()
    const add = ref => attempts.set(JSON.stringify(runRef(ref)), ref)
    let discoveryError
    try {
      for (let offset = 0; ; ) {
        const page = await this.molab.get('/workspace/runs?limit=500&offset=' + offset, signal)
        for (const run of page.runs) {
          catalog.set(run.id, run)
          for (const execution of run.executions) {
            if (execution.backendMetadata?.dsh_session_id === session)
              add({ project: run.projectId, experiment: run.experimentId, run: run.id, attempt: execution.executionId })
          }
        }
        if (!page.truncated || !page.runs.length) break
        offset += page.runs.length
      }
    } catch (error) {
      signal.throwIfAborted()
      discoveryError = error.message
    }
    // Links hidden by the retired "clear failed" action stay hidden.
    const hidden = new Set(linked.filter(ref => ref.dismissed).map(ref => this.molab.href(ref)))
    for (const ref of linked.filter(ref => !ref.dismissed)) {
      const last = catalog.get(ref.run)?.executions.at(-1)
      add({ ...ref, attempt: ref.attempt ?? last?.executionId ?? null })
    }
    const refs = [...attempts.values()].filter(ref => !hidden.has(this.molab.href(ref)))
    return { refs, catalog, discoveryError }
  }

  async boundProject(session, refs, catalog) {
    const key = this.projectKey(session)
    if (!this.projects.get(key) && refs.length) {
      // The most recently created run decides an unbound session's project.
      const newest = refs.map(ref => catalog.get(ref.run)).filter(Boolean)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
      await this.bind(session, newest?.projectId ?? refs[0].project)
    }
    const binding = this.projects.get(key)
    if (!binding) return null
    const name = [...catalog.values()].find(run => run.projectId === binding.project)?.projectName
    return { id: binding.project, name: name || binding.name || binding.project, href: this.projectHref(binding.project) }
  }

  async list(session, signal) {
    const { refs, catalog, discoveryError } = await this.sessionRefs(session, signal)
    const project = await this.boundProject(session, refs, catalog)
    const items = []
    for (let i = 0; i < refs.length; i += 4) {
      signal.throwIfAborted()
      items.push(...await Promise.all(refs.slice(i, i + 4).map(async ref => {
        const run = catalog.get(ref.run)
        const names = { ...runRef(ref), projectName: run?.projectName ?? ref.project, experimentName: run?.experimentName ?? ref.experiment }
        try {
          const row = await this.molab.inspect(ref, signal)
          return { ...names, ...row, key: row.href }
        } catch (error) {
          signal.throwIfAborted()
          const href = this.molab.href(ref)
          return { ...names, key: href, href, name: run?.name ?? ref.run, attempt: ref.attempt, error: error.message }
        }
      })))
    }
    const unique = [...new Map(items.map(item => [item.key, item])).values()]
    unique.sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running')
      || (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0))
    const own = unique.filter(item => item.project === project?.id)
    const other = new Map()
    for (const item of unique.filter(item => item.project !== project?.id)) {
      const entry = other.get(item.project) ?? { id: item.project, name: item.projectName, href: this.projectHref(item.project), runs: 0, failed: 0, running: 0 }
      entry.runs++
      if (ATTENTION.has(item.status) || item.error) entry.failed++
      if (item.status === 'running') entry.running++
      other.set(item.project, entry)
    }
    return { session, project, items: own, other: [...other.values()], discoveryError }
  }

  /** The bound project's overview, from molab's own run listing and its aggregate stats. */
  async overview(session, signal) {
    const project = this.projects.get(this.projectKey(session))?.project
    if (!project) return { project: null }
    const runs = []
    let stats
    for (let offset = 0; ; ) {
      const page = await this.molab.get('/workspace/runs?projectId=' + encodeURIComponent(project) + '&limit=500&offset=' + offset, signal)
      stats ??= page.stats
      runs.push(...page.runs)
      if (!page.truncated || !page.runs.length) break
      offset += page.runs.length
    }
    const session_ids = new Set(runs.filter(run => run.executions.some(e => e.backendMetadata?.dsh_session_id === session)).map(run => run.id))
    for (const [, row] of this.table.entries()) if (row.session === session && row.project === project) session_ids.add(row.run)
    const by = stats?.byStatus ?? {}
    const finished = [...FINISHED].reduce((sum, status) => sum + (by[status] ?? 0), 0)
    const experiments = new Map()
    const attention = []
    for (const run of runs) {
      const latest = run.executions.at(-1)
      const status = latest?.status ?? 'pending'
      const entry = experiments.get(run.experimentId) ?? { id: run.experimentId, name: run.experimentName, runs: 0, byStatus: {},
        href: this.projectHref(project) + '/experiments/' + encodeURIComponent(run.experimentId) }
      entry.runs++
      entry.byStatus[status] = (entry.byStatus[status] ?? 0) + 1
      experiments.set(run.experimentId, entry)
      if (ATTENTION.has(status)) attention.push({ run: run.id, name: run.name, experimentName: run.experimentName, status,
        at: latest.finishedAt ?? latest.createdAt, fromSession: session_ids.has(run.id),
        href: this.molab.href({ project, experiment: run.experimentId, run: run.id, attempt: null }) })
    }
    attention.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    return {
      project: { id: project, name: runs[0]?.projectName ?? project, href: this.projectHref(project) },
      runs: stats?.totalRuns ?? runs.length,
      fromSession: session_ids.size,
      inFlight: stats?.activeExecutions ?? 0,
      finished,
      succeeded: by.succeeded ?? 0,
      experiments: [...experiments.values()],
      attention,
    }
  }
}
