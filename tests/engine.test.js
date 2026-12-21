const { test } = require('node:test'),
  assert = require('node:assert/strict')
const { job, match, initial, documents } = require('../src/core/matching/engine')
const j = job({
  company: 'Example',
  title: 'DevOps Intern',
  location: 'Pune',
  mode: 'Office',
  description: 'AWS fresher',
  url: 'https://example.org/job?utm_source=a',
})
const m = (p = {}, d = {}) =>
  match(
    { ...j, ...d },
    { ...initial.profiles['First job'], ...p },
    initial.candidate,
  )
test('mode changes', () => {
  assert.ok(m({ modes: 'Remote' }).why.length)
  assert.equal(m({ modes: 'Office,Hybrid' }).why.length, 0)
})
test('experience gate', () =>
  assert.ok(
    m({ threshold: 0 }, { description: '2+ years of experience' }).why.length,
  ))
test('unverified', () => {
  assert.throws(() => documents(j, initial.candidate))
  assert.deepEqual(m().hits, [])
})
test('canonical url', () => assert.equal(j.url, 'https://example.org/job'))
test('no inferred remote', () =>
  assert.equal(job({ ...j, mode: '' }).mode, 'Unknown'))
test('experienced titles filtered', () =>
  assert.ok(m({}, { title: 'Software Engineer III - Linux & AWS' }).why.length))
test('range and explicit experience cannot be overridden', () => {
  for (const description of [
    'Experience: 5–8+ years in Linux systems engineering',
    'Minimum of 2 years',
    '3 years working on APIs',
  ])
    assert.ok(m({}, { description, years: 0 }).why.length)
  assert.equal(m({}, { description: '0–2 years of experience' }).why.length, 0)
})
test('JavaScript is distinct from Java', () =>
  assert.ok(m({ roles: 'Java' }, { title: 'JavaScript Intern' }).why.length))
test('internal is not internship', () =>
  assert.equal(
    job({ ...j, title: 'Internal Software Tools', type: '' }).type,
    'Unknown',
  ))
