import test from 'node:test'
import assert from 'node:assert/strict'
import { fromDashboard, Molab, runRef } from '../server/molab.js'
import { SessionTasks } from '../server/tasks.js'

const url = 'https://molab.example/lab'
const ref = { project: 'p1', experiment: 'x1', run: 'r1', attempt: 'e02' }
const signal = new AbortController().signal

function table() {
  const data = new Map()
  return { entries: () => data.entries(), get: key => data.get(key), put: (key, value) => data.set(key, value) }
}

function setup(runs = []) {
  const molab = new Molab({ api: url })
  molab.get = async () => ({ runs })
  molab.inspect = async input => ({ name: input.run, attempt: input.attempt, status: 'running', href: molab.href(input) })
  const links = table()
  const projects = table()
  return { molab, links, projects, tasks: new SessionTasks(links, molab, projects) }
}

const submitted = (id, project, session, createdAt = '2026-01-01') => ({ id, projectId: project, projectName: project,
  experimentId: 'x1', experimentName: 'Melt', createdAt, executions: [{ executionId: 'e01', backendMetadata: { dsh_session_id: session } }] })

test('only links from the configured workspace parse', () => {
  const molab = new Molab({ api: url })
  assert.deepEqual(fromDashboard(molab.href(ref), url), ref)
  assert.deepEqual(fromDashboard(molab.href(ref, null) + '/executions/e02/monitor', url), ref)
  assert.throws(() => fromDashboard(molab.href(ref), 'https://another.example'))
  assert.throws(() => runRef({ ...ref, run: '../escape' }))
})

test('a session sees its own submissions and links, once each', async () => {
  const { tasks, links, molab } = setup([submitted('r1', 'p1', 'a'), submitted('r2', 'p1', 'b')])
  await tasks.attach('a', { ...ref, attempt: 'e01' }, signal)
  await links.put('hidden', { session: 'a', workspace: molab.api, ...ref, run: 'gone', dismissed: true })
  assert.deepEqual((await tasks.list('a', signal)).items.map(item => item.run), ['r1'])
  assert.deepEqual((await tasks.list('b', signal)).items.map(item => item.run), ['r2'])
})

test('the newest run binds the project; others are listed, and an explicit switch persists', async () => {
  const { tasks, links, projects, molab } = setup([submitted('old', 'p0', 'a', '2026-01-01'), submitted('new', 'p1', 'a', '2026-02-01')])
  const first = await tasks.list('a', signal)
  assert.equal(first.project.id, 'p1')
  assert.deepEqual(first.other.map(project => [project.id, project.runs]), [['p0', 1]])
  await tasks.bind('a', 'p0', { explicit: true })
  const reopened = new SessionTasks(links, molab, projects)
  assert.deepEqual((await reopened.list('a', signal)).items.map(item => item.run), ['old'])
})

test('the overview counts from molab stats', async () => {
  const { tasks, molab } = setup()
  assert.deepEqual(await tasks.overview('a', signal), { project: null })
  await tasks.bind('a', 'p1')
  const run = (id, status) => ({ ...submitted(id, 'p1', id === 'bad' ? 'a' : 'z'), executions: [{ executionId: 'e01', status, createdAt: '2026-01-01', backendMetadata: { dsh_session_id: id === 'bad' ? 'a' : 'z' } }] })
  molab.get = async path => {
    assert.match(path, /projectId=p1/)
    return { runs: [run('bad', 'failed'), run('ok', 'succeeded')], stats: { totalRuns: 2, activeExecutions: 0, byStatus: { failed: 1, succeeded: 1 } } }
  }
  const view = await tasks.overview('a', signal)
  assert.deepEqual([view.runs, view.finished, view.succeeded, view.fromSession], [2, 2, 1, 1])
  assert.deepEqual(view.attention.map(row => [row.run, row.fromSession]), [['bad', true]])
})

test('inspect follows the displayed attempt', async () => {
  const molab = new Molab({ api: url })
  const run = { id: 'r1', projectId: 'p1', experimentId: 'x1', executions: [{ id: 'e01', status: 'failed' }, { id: 'e02', status: 'running' }] }
  molab.get = async path => path.endsWith('/workflow') ? { workflow: { task_configs: [{ status: 'running', task_id: 'sample' }] } } : run
  assert.deepEqual((await molab.inspect({ ...ref, attempt: null }, signal)).nodes, ['sample'])
  assert.equal((await molab.inspect({ ...ref, attempt: 'e01' }, signal)).status, 'failed')
  await assert.rejects(molab.inspect({ ...ref, attempt: 'e03' }, signal))
})
