const assert = require('node:assert/strict'),
  test = require('node:test')
const { collect } = require('../src/core/discovery/alerts'),
  { initial, match } = require('../src/core/matching/engine')
const { extract, normalize } = require('../src/core/discovery/alert-parser')
const fixtures = [
  [
    'Naukri',
    'naukri.com',
    'https://www.naukri.com/job-listings-cloud-intern-123',
    'Cloud Intern',
    'Pune',
  ],
  [
    'Indeed',
    'indeed.com',
    'https://in.indeed.com/rc/clk?jk=abc123',
    'Java Intern',
    'Hyderabad',
  ],
  [
    'LinkedIn',
    'linkedin.com',
    'https://www.linkedin.com/comm/jobs/view/1234/?trk=test',
    'DevOps Intern',
    'Remote India',
  ],
  [
    'Internshala',
    'internshala.com',
    'https://internshala.com/internship/detail/software-123',
    'Software Development',
    'Noida',
  ],
]
const msg = ([site, domain, url, title, loc]) => ({
  payload: {
    headers: [{ name: 'From', value: 'Jobs <alerts@updates.' + domain + '>' }],
    parts: [
      {
        mimeType: 'text/html',
        body: {
          data: Buffer.from(
            '<table><tr><td><a href="' +
              url +
              '">' +
              title +
              '</a></td><td>' +
              site +
              ' Labs</td><td>' +
              loc +
              '</td><td>0-1 years · AWS · ₹22,000/month</td></tr><tr><td><a href="' +
              url.replace('123', '456') +
              '">Senior Java Developer</a></td><td>Other</td><td>Delhi</td></tr></table>',
          ).toString('base64url'),
        },
      },
    ],
  },
})
for (const f of fixtures)
  test(f[0] + ' converts one alert to a review-only vacancy', () => {
    const [a] = extract(msg(f), [f[0]]),
      p = initial.profiles[initial.active]
    const j = normalize(a, p)
    assert.equal(j.company, f[0] + ' Labs')
    assert.equal(j.location, f[4])
    assert.equal(j.type, 'Internship')
    assert.equal(j.pay, 22000)
    assert.equal(j.years, 0)
    assert.deepEqual(match(j, p, initial.candidate).why, [])
    assert.equal(
      match(j, { ...p, threshold: 0 }, initial.candidate).target,
      false,
    )
  })
test('collector honors site choices, cache, duplicates, filters, scan limits and pause', async () => {
  let selected = fixtures.map((f) => f[0]),
    cache = new Map(),
    calls = 0
  const q = async (sql, args) => {
    if (sql.includes('select options'))
      return [{ options: { sites: selected, alerts: true } }]
    if (sql.includes('from mailbox')) return [{ account: 'test@example.org' }]
    if (sql.startsWith('select cards'))
      return cache.has(args[0]) ? [{ cards: cache.get(args[0]) }] : []
    if (sql.startsWith('insert into alert_cache'))
      cache.set(args[0], JSON.parse(args[1]))
  }
  const client = async () => async (path) => {
    if (path.startsWith('messages?'))
      return {
        messages: [
          { id: fixtures.findIndex((f) => path.includes(f[1])).toString() },
        ],
      }
    calls++
    return msg(fixtures[Number(path.split('/')[1].split('?')[0])])
  }
  const settings = structuredClone(initial),
    saved = new Set()
  const run = (limit = 50, active = () => true) =>
    collect(q, null, {
      settings,
      limit,
      active,
      client,
      ingest: async (j) => {
        const fresh = !saved.has(j.url)
        saved.add(j.url)
        return fresh
      },
    })
  assert.equal((await run(2)).added, 2)
  assert.equal((await run()).added, 2)
  assert.equal((await run()).duplicates, 4)
  assert.equal(calls, 4)
  selected = ['LinkedIn', 'Indeed']
  settings.profiles[settings.active].modes = 'Remote'
  assert.equal((await run()).duplicates, 1)
  assert.equal((await run(10, () => false)).duplicates, 0)
})
