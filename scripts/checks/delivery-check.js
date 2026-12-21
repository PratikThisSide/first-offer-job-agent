// Isolated PostgreSQL schema and loopback transports only.
const { Pool } = require('pg'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  http = require('http')
const { initial, job, documents } = require('../../src/core/matching/engine'),
  { delivery } = require('../../src/core/applications/delivery'),
  { seal } = require('../../src/core/services/backup')
const name = 'delivery_test_' + Date.now()
const pool = new Pool({
  host: 'db',
  user: 'postgres',
  password: fs.readFileSync('/vault/db', 'utf8').trim(),
  options: '-c search_path=' + name,
})
const q = async (s, p) => (await pool.query(s, p)).rows
let mailed = 0,
  posted = 0,
  ambiguous = false,
  raw = '',
  attachment = false
const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks)
  if (req.url === '/job' || req.url === '/careers/job')
    return res.end(
      '<h1>Cloud Intern</h1><form method="post" action="/apply" enctype="multipart/form-data"><label>Full name<input name="name" required></label><label>Email<input type="email" name="email" required></label><label>Resume<input name="resume" type="file" required></label><button>Submit application</button></form>',
    )
  if (req.url === '/apply') {
    posted++
    attachment =
      body.includes('Resume.docx') &&
      body.includes('test@example.org') &&
      body.includes('PK')
    return res.end('<h1>Application received</h1>')
  }
  if (req.url === '/team')
    return res.end(
      '<p>Alex Lee • Recruiter • alex@example.org</p><p>Jay Test • Recruiter • jay@demo.org</p>',
    )
  if (req.url === '/token')
    return res.end(JSON.stringify({ access_token: 'fixture' }))
  if (req.url.endsWith('/send')) {
    mailed++
    raw = Buffer.from(JSON.parse(body).raw, 'base64url').toString()
    if (ambiguous) return res.destroy()
    return res.end(JSON.stringify({ id: 'mock1', threadId: 't1' }))
  }
  if (req.url.includes('rfc822msgid'))
    return res.end(
      JSON.stringify({ messages: [{ id: 'mock2', threadId: 't2' }] }),
    )
  res.writeHead(404)
  res.end()
})
async function test() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const fetcher = async (url, options = {}) => {
    if (options.guard) assert.ok(await options.guard())
    const res = await fetch(base + new URL(url).pathname, {
      method: options.body ? 'POST' : 'GET',
      headers: options.headers,
      body: options.body,
    })
    return { html: await res.text(), cookies: '' }
  }
  const transport = async (url, { body, method }) => {
    const u = new URL(url)
    return (await fetch(base + u.pathname + u.search, { body, method })).json()
  }
  try {
    await q('create schema ' + name)
    await q(fs.readFileSync('database/schema.sql', 'utf8'))
    const key = Buffer.alloc(32, 7)
    await q("insert into mailbox values(1,'test@example.org',$1)", [
      seal({ refresh_token: 'mock' }, key).toString('base64'),
    ])
    const s = structuredClone(initial)
    Object.assign(s, {
      state: 'Running',
      batchHour: new Date(Date.now() + 19800000).getUTCHours(),
    })
    Object.assign(s.candidate, {
      verified: true,
      name: 'Test User',
      contact: 'test@example.org',
      skills: 'AWS',
      evidence: 'AWS project',
    })
    const live = delivery({
      pool,
      q,
      key,
      config: async () => ({ data: s, revision: 1 }),
      audit: async () => {},
      fetcher,
      mx: async () => [{ exchange: 'example.org' }],
      transport,
    })
    async function seed(i, kind, contact) {
      const j = job({
        title: 'Cloud Intern',
        description: 'AWS fresher',
        location: 'Remote India',
        company: 'Example ' + i,
        url: 'https://example.org/job?job=' + i,
      })
      await q('insert into jobs(url,fingerprint,data) values($1,$2,$3)', [
        j.url,
        j.key,
        j,
      ])
      const doc = documents(j, s.candidate)
      if (contact)
        doc.email = doc.email.replace(
          /^Hello .*?,/,
          'Hello ' + contact.name + ',',
        )
      await q(
        "insert into dispatch(job,kind,parent,recipient,status,payload) values($1,$2,$3,$4,'Rehearsed',$5)",
        [
          i,
          kind,
          contact?.parent,
          contact?.email,
          { doc, contact, questions: '' },
        ],
      )
      await live.preflight(i)
      const d = (await live.list()).find((x) => x.task === i)
      await assert.rejects(live.activate(d.id, d.fingerprint, false))
      await live.arm(kind, 'ENABLE ' + kind.toUpperCase())
      await assert.rejects(live.activate(d.id, d.fingerprint, false))
      await live.activate(d.id, d.fingerprint, true)
      return d
    }
    await seed(1, 'apply')
    s.applications = 0
    await live.tick()
    assert.equal(posted, 0)
    s.applications = 1
    await live.tick()
    await live.tick()
    assert.equal(posted, 1)
    assert.ok(attachment)
    assert.equal((await q('select * from applications')).length, 1)
    await seed(2, 'mail', {
      name: 'Alex Lee',
      email: 'alex@example.org',
      parent: 'example',
      source: 'https://example.org/team',
    })
    s.state = 'Emergency stop'
    await live.tick()
    assert.equal(mailed, 0)
    s.state = 'Running'
    await live.tick()
    assert.match(raw, /To: alex@example.org/)
    assert.match(raw, /Resume.docx/)
    assert.equal((await live.list())[0].status, 'Sent')
    live.disarm()
    ambiguous = true
    const lost = await seed(3, 'mail', {
      name: 'Jay Test',
      email: 'jay@demo.org',
      parent: 'demo',
      source: 'https://demo.org/team',
    })
    await live.tick()
    await live.tick()
    assert.equal((await live.list())[0].status, 'Uncertain')
    assert.equal(mailed, 2)
    assert.ok(raw.includes(lost.reference))
    await live.reconcile(lost.id)
    assert.equal((await live.list())[0].status, 'Sent')
    assert.equal((await q('select * from suppressions')).length, 2)
    assert.equal((await q('select * from watches')).length, 2)
    live.disarm()
    const fourth = job({
      title: 'Cloud Intern',
      description: 'AWS fresher',
      location: 'Remote India',
      company: 'Another',
      url: 'https://example.org/careers/job',
    })
    await q('insert into jobs(url,fingerprint,data) values($1,$2,$3)', [
      fourth.url,
      fourth.key,
      fourth,
    ])
    await q(
      "insert into employer_rules(company,parent,prefix,enabled) values('Another','another','https://example.org/careers/',true)",
    )
    s.applicationPolicy = 'Autonomous'
    s.applications = 2
    const config = async () => ({ data: s, revision: 3 })
    const worker = require('../../src/core/applications/queue').service({
      pool,
      q,
      config,
      ensure: assert.ok,
      audit: async () => {},
    })
    const automation = require('../../src/core/applications/rules').automation({
      q,
      live,
      worker,
      config,
      audit: async () => {},
    })
    await automation.tick()
    assert.equal((await q('select * from dispatch')).length, 3)
    await live.arm('apply', 'ENABLE APPLY')
    await automation.tick()
    await worker.drain(1)
    await q('update employer_rules set checked=null')
    await automation.tick()
    await live.tick()
    console.log(
      await q('select status,result from dispatch'),
      await q('select result from employer_rules'),
      await q('select status,result from deliveries'),
    )
    assert.equal(posted, 2)
    assert.equal((await q('select * from applications')).length, 2)
    console.log('PASS autonomous authorized employer rule')
    console.log(
      'PASS loopback application POST, attachment, recruiter verification, approvals, stop, quota, Gmail, lost receipt, suppression and reconciliation',
    )
  } finally {
    server.close()
    await q('drop schema if exists ' + name + ' cascade')
    await pool.end()
  }
}
test()

