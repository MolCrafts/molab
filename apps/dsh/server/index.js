import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { z } from 'zod'
import { fromDashboard, Molab } from './molab.js'
import { SessionTasks } from './tasks.js'

export const name = 'molab-tasks'
export const inject = ['webServer', 'connection', 'sessionPersistence', 'workspaceRegistry', 'storageDomain', 'tools']
const record = z.object({
  workspace: z.string(), session: z.string(), project: z.string(), experiment: z.string(), run: z.string(), attempt: z.string().nullable(), dismissed: z.boolean().optional(),
})
const endpoint = '/molab-tasks/session'

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

async function requireSession(ctx, sid) {
  if (!sid || !/^[\w-]{1,160}$/.test(sid)) throw httpError(400, 'Invalid session ID')
  const saved = await ctx.sessionPersistence.stat(sid)
  if (!saved || ctx.workspaceRegistry.deletedSessionIds?.includes(sid)) throw httpError(404, 'Session not found')
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw httpError(415, 'Expected JSON')
  const chunks = []
  let bytes = 0
  for await (const part of req) {
    bytes += part.length
    if (bytes > 8192) throw httpError(413, 'Request too long')
    chunks.push(part)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()) ?? {} }
  catch { throw httpError(400, 'Invalid JSON') }
}

export function sessionHandler(ctx, tasks) {
  return async (req, res) => {
    const control = new AbortController()
    res.once('close', () => control.abort())
    const json = (status, value) => {
      if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value))
    }
    try {
      const admission = ctx.connection.admit(req)
      if ('rejection' in admission) throw httpError(admission.rejection, 'Sign in to WiSE')
      if (admission.peer.principal.kind !== 'owner') throw httpError(403, 'Workspace owner access is required')
      const params = new URL(req.url, 'http://dsh.local').searchParams
      const sid = params.get('session')
      await requireSession(ctx, sid)
      if (req.method === 'GET') {
        const view = params.get('view') ?? 'runs'
        if (view === 'runs') return json(200, await tasks.list(sid, control.signal))
        if (view === 'overview') return json(200, await tasks.overview(sid, control.signal))
        if (view !== 'projects') throw httpError(400, 'Unknown view')
        const projects = await tasks.molab.get('/projects', control.signal)
        return json(200, projects.map(({ id, name }) => ({ id, name, href: tasks.projectHref(id) })))
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') throw httpError(403, 'Invalid request origin')
      const body = await readJson(req)
      if (req.method === 'PUT') {
        // Switch the session's project; other projects stay reachable.
        if (typeof body.project !== 'string' || !body.project) throw httpError(400, 'Choose a project')
        const project = await tasks.molab.get('/projects/' + encodeURIComponent(body.project), control.signal)
        if (project.id !== body.project) throw httpError(502, 'The returned project does not match the requested project')
        await tasks.bind(sid, project.id, { explicit: true, name: project.name })
        return json(200, { project: project.id })
      }
      if (req.method !== 'POST') throw httpError(405, 'Expected GET, POST or PUT')
      let ref
      try { ref = fromDashboard(String(body.link ?? ''), tasks.molab.dashboard) }
      catch { throw httpError(400, 'Paste a run link from this molab dashboard') }
      if (!ref.run) throw httpError(400, 'That is a project link. Switch projects from the project menu.')
      return json(200, await tasks.attach(sid, ref, control.signal))
    } catch (error) {
      json(error.status || 502, { error: error.message })
    }
  }
}

export async function apply(ctx) {
  const api = process.env.MOLAB_API_URL || 'http://127.0.0.1:8000'
  const molab = new Molab({ api, dashboard: process.env.MOLAB_DASHBOARD_URL, token: process.env.MOLAB_API_TOKEN })
  const domain = await ctx.storageDomain.open(defineDomain({ name: 'molab_session_tasks', version: 1, tables: {
    runs: domainTable(record), projects: domainTable(z.object({ project: z.string(), name: z.string().optional() })),
  } }))
  const tasks = new SessionTasks(domain.table('runs'), molab, domain.table('projects'))
  ctx.effect(() => () => domain.close(), 'close molab associations')
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: endpoint, handler: sessionHandler(ctx, tasks) }), 'molab session API')
  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'molab_open_run',
    description: 'Link a molab run to this conversation and read its current status. After creating or submitting a run with molab, call this with the returned identifiers. Supply an attempt to track that execution.',
    parameters: {
      project: { type: 'string', required: true, description: 'molab project ID' },
      experiment: { type: 'string', required: true, description: 'molab experiment ID' },
      run: { type: 'string', required: true, description: 'molab run ID' },
      attempt: { type: 'string', description: 'Optional execution ID, e.g. e02' },
    },
    output: { schema: { type: 'json' }, render: (_args, row) => [{ type: 'text', text: JSON.stringify(row) }] },
    execute(args, execution) {
      return tasks.attach(execution.agent?.session?.header?.id, args, execution.signal)
    },
  })), 'molab run tool')
  ctx.inject(['systemPrompt'], scope => scope.effect(() => scope.systemPrompt.section({
    name: 'molab:session-runs', order: 750, interpolate: false,
    text: 'After you create, submit, or explicitly open a molab run in this session, call molab_open_run with the actual project, experiment and run IDs and the execution ID if known. This links it to the session sidebar. Only link runs the user is working with.',
  }), 'molab session run guidance'))
}
