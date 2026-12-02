import test from 'node:test'
import assert from 'node:assert/strict'
import { runStatus } from '../client/run-status.js'

test('C7.1 C7.2 every DSH run state has a label and a Fluent badge color', () => {
  const cases = [
    ['pending', 'Pending', 'informative'],
    ['queued', 'Queued', 'informative'],
    ['running', 'Running', 'brand'],
    ['finalizing', 'Finalizing', 'brand'],
    ['succeeded', 'Succeeded', 'success'],
    ['failed', 'Failed', 'danger'],
    ['interrupted', 'Interrupted', 'warning'],
    ['cancelled', 'Cancelled', 'informative'],
    [undefined, 'Unknown', 'informative'],
  ]
  for (const [status, label, color] of cases) {
    assert.equal(runStatus(status).label, label)
    assert.equal(runStatus(status).color, color)
  }
})
