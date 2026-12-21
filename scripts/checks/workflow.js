// Runs only in an isolated Compose container with a new test database.
const assert = require('node:assert/strict'),
  fs = require('fs')
if (!/^test_[0-9]+$/.test(process.env.PGDATABASE))
  throw Error('Test database required')
const child = require('child_process').spawn(process.execPath, ['src/core/server.js'], {
  stdio: 'inherit',
})
let cookie = ''
async function api(action, b = {}, expected = 200) {
  const response = await fetch('http://127.0.0.1:4317/' + action, {
    method: 'POST',
    headers: { cookie, 'X-Local': '1' },
    body: JSON.stringify(b),
  })
  assert.equal(response.status, expected, action)
  if (action === 'login')
    cookie = response.headers.get('set-cookie').split(';')[0]
  if (action === 'download') return Buffer.from(await response.arrayBuffer())
  return response.json()
}
async function run() {
  for (let i = 0; i < 40; i++) {
    if (
      await fetch('http://127.0.0.1:4317/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break
    await new Promise((r) => setTimeout(r, 200))
  }
  await api('state', {}, 401)
  await api('login', {
    password: fs.readFileSync('/vault/login', 'utf8').trim(),
  })
  const db=new (require('pg').Pool)({host:'db',user:'postgres',password:fs.readFileSync('/vault/db','utf8').trim()})
  try{
   const gmail=require('../../src/core/mail/gmail')
   for(const sender of ['one@example.org','two@example.org']){
    const params=new URL(gmail.begin({sender,client:'test.apps.googleusercontent.com',secret:'fixture'},'sid')).searchParams
    params.set('code','fixture')
    await gmail.finish(params,'sid',db.query.bind(db),Buffer.alloc(32,1),async url=>url.endsWith('token')?{refresh_token:'test',access_token:'demo'}:{emailAddress:sender})
   }
   assert.equal((await api('state')).account,'one@example.org')
   await api('sender',{account:'two@example.org'})
   assert.equal((await api('state')).account,'two@example.org')
   assert.equal((await api('state')).accounts.length,2)
   await api('sender',{account:'other@example.org'},400)
   await db.query('delete from mailbox')
   console.log('PASS two Gmail identities and sender selection')
  }finally{await db.end()}
  const { s, revision } = await api('state')
  s.profiles.Remote = { ...s.profiles[s.active], modes: 'Remote' }
  s.active = 'Remote'
  s.autoDraft = true
  Object.assign(s.candidate, {
    name: 'Test',
    contact: 'test@example.org',
    verified: true,
    library: [
      { file: 'A', approved: true, skills: 'AWS', facts: 'AWS project' },
    ],
  })
  await api('settings', { s, revision })
  const fixture = {
    company: 'Demo',
    title: 'Cloud Intern',
    description: 'AWS, fresher',
    location: 'Remote India',
    url: 'https://example.org/job',
  }
  await api('import', fixture)
  await api('import', { ...fixture, url: 'https://example.net/job' }, 400)
  const { docs, jobs } = await api('state')
  assert.equal(docs.length, 1)
  assert.equal(jobs.length, 1)
  const buffer = await api('download', { id: docs[0].id })
  assert.match(
    (await require('mammoth').extractRawText({ buffer })).value,
    /AWS project/,
  )
  await api('control', { value: 'Running' })
  await api('autoqueue', { count: 5 })
  await api('enqueue', { kind: 'apply', job: jobs[0].id }, 400)
  await api('enqueue', {
    kind: 'mail',
    job: jobs[0].id,
    parent: 'Demo',
    name: 'Demo',
    email: 'hr@example.org',
    source: 'https://example.org/contact',
    verified: true,
  })
  await api('drain', { count: 2 })
  let current = await api('state')
  assert.ok(
    current.tasks.length === 2 &&
      current.tasks.every((x) => x.status === 'Queued'),
  )
  await api('authorize', { ids: current.tasks.map((x) => x.id) })
  await api('control', { value: 'Emergency stop' })
  await api('drain', { count: 2 })
  assert.ok((await api('state')).tasks.every((x) => x.status === 'Queued'))
  await api('control', { value: 'Running' })
  const limited = await api('state')
  await api('settings', {
    s: { ...limited.s, applications: 0, emails: 0 },
    revision: limited.revision,
  })
  await api('drain', { count: 2 })
  assert.ok((await api('state')).tasks.every((x) => x.status === 'Queued'))
  const fresh = await api('state')
  await api('settings', { s: limited.s, revision: fresh.revision })
  await api('drain', { count: 2 })
  current = await api('state')
  assert.deepEqual(
    current.tasks.map((x) => x.status),
    ['Rehearsed', 'Rehearsed'],
  )
  assert.equal(current.applications.length, 0)
  assert.equal(current.ledger.length, 0)
  console.log('PASS offline browser and mail queue')
  await api('questions', { id: jobs[0].id, questions: 'OTP' })
  assert.equal(
    (await api('state')).jobs[0].answers[0].status,
    'Human checkpoint',
  )
  await api('stage', {
    id: jobs[0].id,
    value: 'Submitted',
    confirm: 'fixture receipt',
  })
  await api(
    'stage',
    { id: jobs[0].id, value: 'Submitted', confirm: 'fixture receipt' },
    400,
  )
  for (const value of ['Running', 'Paused', 'Stopped', 'Emergency stop']) {
    await api('control', { value })
    const data = await api('state')
    assert.equal(data.s.state, value)
    assert.equal(data.jobs.length, 1)
    if (['Paused', 'Emergency stop'].includes(value))
      await api('scan', { count: 1 }, 400)
  }
  console.log(
    'PASS auth, profiles, auto draft, DOCX roundtrip, duplicate import, control states',
  )
}
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => child.kill())


