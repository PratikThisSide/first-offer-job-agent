const test = require('node:test'),
  assert = require('node:assert/strict'),
  { answerPlan } = require('../src/core/applications/answers')
test('unknown answers pause', () =>
  assert.equal(
    answerPlan('Expected salary?', 'City => Pune')[0].status,
    'Review required',
  ))
test('exact verified answer', () =>
  assert.equal(answerPlan('City?', 'City => Pune')[0].answer, 'Pune'))
test('conflicting answers pause', () =>
  assert.equal(
    answerPlan('City?', 'City => Pune\nCity => Delhi')[0].status,
    'Review required',
  ))
test('human checkpoints override answers', () => {
  for (const x of [
    'CAPTCHA',
    'OTP',
    'I agree',
    'Assessment',
    'Signature',
    'Legal declaration',
  ])
    assert.equal(answerPlan(x, x + ' => yes')[0].status, 'Human checkpoint')
})
