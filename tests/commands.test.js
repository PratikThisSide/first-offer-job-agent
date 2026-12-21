const test = require('node:test'),
  assert = require('node:assert/strict')
const { interpret } = require('../src/core/matching/commands'),
  { suggest } = require('../src/core/matching/suggest')
test('commands require exact supported intent', () => {
  for (const t of [
    'apply to 10 jobs',
    'send 5 emails',
    'start automation and apply',
    'scan 0 jobs',
    'stop all applications',
  ])
    assert.equal(interpret(t), null)
  assert.equal(interpret('Find 20 internships now.').body.interns, true)
  assert.equal(interpret('Pause all activity.').body.value, 'Paused')
  assert.equal(interpret('Prepare 2 drafts').body.count, 2)
})
test('project extraction preserves context and excludes unrelated text', () => {
  const result = suggest(
    'Student Portal | Application\n• Tested the registration API with\nPostman and Java.\nEDUCATION\n• No claims here',
  )
  assert.deepEqual(result.facts, [
    'Student Portal — Tested the registration API with Postman and Java.',
  ])
  assert.ok(result.skills.includes('Java'))
})
