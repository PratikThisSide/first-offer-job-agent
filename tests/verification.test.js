const assert = require('node:assert/strict'),
  test = require('node:test')
const { publicUrl, verify } = require('../src/core/services/public-web')
const { discover, eligible, validate } = require('../src/core/applications/rules')
const rule = {
  domain: 'example.org',
  company: 'Example',
  parent: 'Example',
  prefix: 'https://example.org/jobs/',
  directory: 'https://staff.example.org/team',
  authorized: true,
}
const contact = {
  email: 'alex@example.org',
  name: 'Alex Lee',
  source: rule.directory,
}
const page = async () => ({
  html: '<article>Alex Lee • Recruiter • alex@example.org</article>',
})
const mx = async () => [{ exchange: 'mail.example.org' }]
test('verify published identity and reject mixed or mismatched attribution', async () => {
  assert.equal((await discover(rule, page, mx)).email, contact.email)
  await assert.rejects(
    verify({ ...contact, name: 'Alex Foo' }, rule.domain, page, mx),
  )
  await assert.rejects(verify(contact, rule.domain, page, async () => []))
  await assert.rejects(verify(contact, 'other.org', page, mx))
  await assert.rejects(
    verify(
      contact,
      rule.domain,
      async () => ({
        html: '<p>Alex Lee • HR • alex@example.org x@example.org</p>',
      }),
      mx,
    ),
  )
})
test('employer scope cannot use other orgs, redirects in path, or unsafe URLs', () => {
  assert.ok(validate(rule))
  assert.ok(eligible(rule, { company: 'Example', url: rule.prefix + '1' }))
  for (const url of [
    'http://example.org/jobs/',
    'https://example.org/jobs/../other',
    'https://example.org.evil.example/jobs/',
    'https://127.0.0.1/jobs/',
  ])
    assert.equal(eligible(rule, { company: 'Example', url }), false)
  for (const x of [
    'https://localhost/',
    'http://example.org',
    'https://[::1]/',
    'https://u:p@example.org/',
  ])
    assert.throws(() => publicUrl(x))
})
