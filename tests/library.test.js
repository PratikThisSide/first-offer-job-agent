const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { documents, match, initial } = require('../src/core/matching/engine')
const { seal, open } = require('../src/core/services/backup')
const candidate = {
  name: 'Test',
  contact: 'demo',
  degree: 'CS',
  year: 2027,
  verified: true,
  skills: 'SQL',
  library: [
    {
      file: 'A',
      facts: 'AWS cloud storage project',
      skills: 'AWS',
      approved: true,
    },
    {
      file: 'B',
      facts: 'Spring Boot REST project',
      skills: 'Spring Boot',
      approved: true,
    },
    { file: 'C', facts: 'Conflicting work', skills: 'Kafka', approved: false },
  ],
}
const draft = (title) =>
  documents({ title, description: 'SQL', company: 'Example' }, candidate)
test('different target selects different lead project', () => {
  assert.equal(draft('AWS').selected[0].sources[0], 'A')
  assert.equal(draft('Spring Boot').selected[0].sources[0], 'B')
})
test('unapproved facts and skills excluded', () =>
  assert.doesNotMatch(JSON.stringify(draft('Engineer')), /Kafka|Conflicting/))
test('exact repeats keep attribution', () => {
  const c = structuredClone(candidate)
  c.library[1].facts = c.library[0].facts
  assert.deepEqual(
    documents({ title: 'AWS', description: '' }, c).selected[0].sources,
    ['A', 'B'],
  )
})
test('backup authenticated roundtrip', () => {
  const k = Buffer.alloc(32, 1),
    b = seal(candidate, k)
  assert.deepEqual(open(b, k), candidate)
  b[30] ^= 1
  assert.throws(() => open(b, k))
})
test('role context prioritizes cloud deployment and QA testing separately', () => {
  const c = {
    ...candidate,
    evidence:
      'Deployed AWS EC2 infrastructure\nRan unit tests and request validation',
  }
  const first = (title) =>
    documents({ title, description: '', company: 'Example' }, c).selected[0]
      .line
  assert.match(first('DevOps'), /AWS/)
  assert.match(first('QA'), /tests/)
})
