const fs = require('fs'),
  crypto = require('crypto'),
  http = require('http'),
  { Pool } = require('pg')
const { initial, match, documents, job, norm } = require('./matching/engine'),
  { read, hosts } = require('./discovery/feeds'),
  { backup, restore, open } = require('./services/backup')
const secret = (k) => fs.readFileSync('/vault/' + k, 'utf8').trim()
const pool = new Pool({ host: 'db', user: 'postgres', password: secret('db') })
const q = async (sql, args) => (await pool.query(sql, args)).rows
const config = async () => (await q('select * from settings'))[0]
const audit = (action) => q('insert into events(action) values($1)', [action])
const key = crypto.createHash('sha256').update(secret('backup')).digest()
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10)
const sessions = new Map(),
  hash = (x) => crypto.createHash('sha256').update(x).digest(),
  login = hash(secret('login'))
let busy = false,
  epoch = 0,
  attempts = []
function ensure(ok, msg = 'Invalid request') {
  if (!ok) throw new Error(msg)
}
const gmail = require('./mail/gmail')
const live = require('./applications/delivery').delivery({ pool, q, config, key, audit })
const preferences = async () =>
  (await q('select options from preferences'))[0].options
const worker = require('./applications/queue').service({ pool, q, config, ensure, audit })
const rules = require('./applications/rules')
const automation = rules.automation({ q, live, worker, config, audit })
async function prepareNew(limit = 50) {
  const { data: s } = await config()
  const c = s.candidate
  if (
    !c.verified ||
    !c.name ||
    !c.contact ||
    s.state === 'Emergency stop' ||
    s.state === 'Paused'
  )
    return 0
  const pending = await q(
    "select * from jobs where stage in ('Discovered','Shortlisted') and not exists(select 1 from documents where job=jobs.id) order by id desc",
  )
  let count = 0
  for (const row of pending) {
    if (count >= limit) break
    if (match(row.data, s.profiles[s.active], c).why.length) continue
    let doc
    try {
      doc = documents(row.data, c)
    } catch {
      continue
    }
    const result = await q(
      'insert into documents(job,data) select $1,$2 where not exists(select 1 from documents where job=$1) returning id',
      [row.id, doc],
    )
    count += result.length
  }
  if (count) await audit('Prepared ' + count + ' first drafts')
  return count
}
async function ingest(j) {
  return (
    await q(
      'insert into jobs(url,fingerprint,data) values($1,$2,$3) on conflict do nothing returning id',
      [j.url, j.key, j],
    )
  ).length
}
async function scan(
  n,
  scheduled = false,
  interns = false,
  profile,
  alertsOnly = false,
) {
  ensure(!busy, 'Scan in progress')
  const token = epoch
  busy = true
  let added = 0,
    duplicates = 0,
    failed = 0,
    skipped = 0
  try {
    const { data: s } = await config()
    ensure(
      !['Paused', 'Emergency stop'].includes(s.state) &&
        (!scheduled || s.state === 'Running'),
      'Restart discovery first',
    )
    if (profile) {
      ensure(Object.hasOwn(s.profiles, profile))
      s.active = profile
    }
    const sources = await q(
      'select * from sources where enabled order by scanned nulls first',
    )
    if (scheduled)
      await q("update settings set next_scan=now()+$1*interval '1 minute'", [
        s.minutes,
      ])
    const a = await require('./discovery/alerts')
      .collect(q, key, {
        settings: s,
        interns,
        limit: n,
        active: () => token === epoch,
        ingest,
      })
      .catch(() => null)
    if (a) {
      added += a.added
      skipped += a.skipped
      duplicates += a.duplicates
      failed += a.failed
    } else failed++
    if (alertsOnly)
      return (
        'Alert scan • ' +
        added +
        ' new • ' +
        duplicates +
        ' duplicates • ' +
        skipped +
        ' filtered • ' +
        failed +
        ' errors'
      )
    await audit('Scan started • ' + sources.length + ' boards')
    for (const src of sources) {
      if (token !== epoch || added >= n) break
      if (src.scanned && Date.now() - src.scanned < 60000) {
        skipped++
        continue
      }
      let status
      try {
        const rows = await read(src)
        let count = 0
        for (const raw of rows) {
          if (token !== epoch || added >= n) break
          let j
          try {
            j = job(raw)
          } catch {
            skipped++
            continue
          }
          if (
            (interns && j.type !== 'Internship') ||
            match(j, s.profiles[s.active], s.candidate).why.length
          ) {
            skipped++
            continue
          }
          if (await ingest(j)) {
            added++
            count++
          } else duplicates++
        }
        status = count + ' new / ' + rows.length + ' listings'
      } catch (e) {
        failed++
        status = /^HTTP \d+$/.test(e.message) ? e.message : 'Read failed'
      }
      await q(
        'update sources set status=$1,scanned=now(),enabled=enabled and $3 where id=$2',
        [status, src.id, !/^HTTP (401|403|429)$/.test(status)],
      )
    }
    if (token === epoch && s.autoDraft && !profile) await prepareNew(n)
    return (
      'Scan ' +
      (token === epoch ? 'finished' : 'interrupted') +
      ' • ' +
      added +
      ' new • ' +
      duplicates +
      ' duplicates • ' +
      failed +
      ' board errors • ' +
      skipped +
      ' skipped'
    )
  } finally {
    busy = false
  }
}
const stages = [
  'Discovered',
  'Shortlisted',
  'Awaiting review',
  'Submitted',
  'Acknowledged',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
  'Ignored',
  'Uncertain',
  'Failed',
]
async function action(a, b) {
  const { data: s, revision } = await config()
  const id = Number(b.id)
  switch (a) {
    case 'newRule':
      await q(
        'insert into employer_rules(company,parent,prefix,directory,domain) values($1,$2,$3,$4,$5)',
        rules.validate(b),
      )
      break
    case 'toggleRule':
      live.disarm()
      await q(
        'update employer_rules set enabled=not enabled,checked=null where id=$1',
        [id],
      )
      break
    case 'boards': {
      epoch++
      ensure(
        Array.isArray(b.sites) &&
          b.sites.every((x) => Object.hasOwn(require('./discovery/boards').sites, x)),
      )
      await q('update preferences set options=$1', [
        { ...(await preferences()), sites: b.sites, alerts: !!b.alerts },
      ])
      break
    }
    case 'sender': {
      live.disarm()
      ensure(
        (await q('select 1 from mailbox where account=$1', [b.account])).length,
      )
      const c = await pool.connect()
      try {
        await c.query('begin')
        await c.query('lock table mailbox in exclusive mode')
        await c.query('update mailbox set selected=false')
        await c.query('update mailbox set selected=true where account=$1', [
          b.account,
        ])
        await c.query(
          "update deliveries set status='Review',approved=false where kind='mail' and started is null",
        )
        await c.query('commit')
      } catch (e) {
        await c.query('rollback')
        throw e
      } finally {
        c.release()
      }
      break
    }
    case 'arm':
      await live.arm(b.kind, b.phrase)
      break
    case 'disarm':
      live.disarm()
      break
    case 'preflight':
      ensure(b.allowed === true, 'Site permission required')
      try {
        await live.preflight(id)
      } catch (e) {
        ensure(
          false,
          /^(Unknown|Missing|Expected|Cannot confirm|Rehearsal|No |Check|Connect|Confirm|Below|Human|Unsupported|Invalid|Already|Source and|Use an|Job title|Unexpected|Unlabelled|Previously)/.test(
            e.message,
          )
            ? e.message.slice(0, 100)
            : 'Preview blocked. Check permissions, verification and page support.',
        )
      }
      return { message: 'Preview prepared. No submission or email sent.' }
    case 'release':
      await live.activate(id, b.hash, b.approve)
      break
    case 'cancelLive':
      await q(
        "update deliveries set status='Cancelled',approved=false where id=$1 and started is null",
        [id],
      )
      break
    case 'reconcile':
      await live.reconcile(id)
      break
    case 'autoqueue': {
      ensure(Number.isInteger(b.count) && b.count > 0 && b.count <= 50)
      const rows = await q(
        "select *,exists(select 1 from applications where job=jobs.id) applied from jobs where not exists(select 1 from dispatch where job=jobs.id and kind='apply')",
      )
      const selected = rows
        .filter((r) => !require('./applications/queue').gate(s, r))
        .sort(
          (a, b) =>
            match(b.data, s.profiles[s.active], s.candidate).score -
            match(a.data, s.profiles[s.active], s.candidate).score,
        )
        .slice(0, b.count)
      for (const r of selected) await worker.queue({ kind: 'apply', job: r.id })
      return {
        message:
          selected.length + ' eligible applications queued for rehearsal',
      }
    }
    case 'unwatch':
      await q('update watches set active=false where id=$1', [id])
      break
    case 'enqueue':
      return worker.queue({ ...b, ruleId: null })
    case 'authorize':
      ensure(Array.isArray(b.ids) && b.ids.length > 0)
      await q(
        "update dispatch set approved=true where id=any($1::int[]) and status='Queued'",
        [b.ids],
      )
      break
    case 'drain':
      ensure(Number.isInteger(b.count) && b.count > 0 && b.count <= 50)
      return worker.drain(b.count)
    case 'disconnect':
      live.disarm()
      await q('delete from mailbox where selected')
      break
    case 'sync': {
      const call = await gmail.client(q, key)
      ensure(/^[a-f0-9]+$/i.test(b.thread) && b.email.includes('@'))
      ensure(norm(b.parent))
      const [row] = await q(
        'insert into watches(account,thread,recipient,parent) select account,$1,$2,$3 from mailbox where selected on conflict(account,thread) do update set active=true returning *',
        [b.thread, b.email.trim().toLowerCase(), norm(b.parent)],
      )
      const replies = [
        { status: await require('./mail/monitor').sync(q, call, row) },
      ]
      return {
        message: replies.map((x) => x.status).join(', ') || 'No replies found',
      }
    }
    case 'recheck':
      await q(
        "update dispatch set status='Queued', approved=false,result=null where id=$1 and status='Review'",
        [id],
      )
      break
    case 'state':
      return {
        watches: await q(
          'select w.* from watches w join mailbox m using(account) order by w.id desc',
        ),
        rules: await q('select * from employer_rules order by id'),
        channels: [...live.enabled],
        deliveries: await live.list(),
        tasks: await q('select * from dispatch order by id desc'),
        preferences: await preferences(),
        accounts: (await q('select account from mailbox')).map(
          (x) => x.account,
        ),
        leads: await q('select * from leads order by id desc limit 100'),
        account: (await q('select account from mailbox where selected'))[0]
          ?.account,
        s,
        revision,
        busy,
        next: (await config()).next_scan,
        stages,
        jobs: (await q('select * from jobs order by id desc')).map((r) => ({
          ...r,
          answers: require('./applications/answers').answerPlan(
            r.questions || '',
            s.candidate.verified ? s.candidate.answers : '',
          ),
          ...match(r.data, s.profiles[s.active], s.candidate),
        })),
        sources: await q('select * from sources order by id'),
        docs: await q('select * from documents order by id desc'),
        events: await q('select * from events order by id desc limit 200'),
        ledger: await q('select * from suppressions'),
        applications: await q('select job,created from applications'),
      }
    case 'questions': {
      ensure(typeof b.questions === 'string' && b.questions.length <= 8000)
      await q('update jobs set questions=$1 where id=$2', [b.questions, id])
      break
    }
    case 'preview': {
      const rows = (await q('select data,stage from jobs')).map((j) => ({
        ...match(j.data, b.p, s.candidate),
        stage: j.stage,
      }))
      const scope = rows.filter((x) => !x.why.length)
      return {
        scope: scope.length,
        excluded: rows.length - scope.length,
        target: scope.filter((x) => x.target).length,
        queue: scope.filter((x) => x.stage === 'Shortlisted').length,
      }
    }
    case 'settings': {
      const x = b.s
      ensure(
        x.batchHour == null ||
          (Number.isInteger(x.batchHour) &&
            x.batchHour >= 0 &&
            x.batchHour < 24),
      )
      ensure(
        ['Approval required', 'Autonomous', 'Exceptions only'].includes(
          x.applicationPolicy,
        ) &&
          ['Approval required', 'Autonomous', 'Exceptions only'].includes(
            x.emailPolicy,
          ),
      )
      ensure(
        x.profiles &&
          Object.hasOwn(x.profiles, x.active) &&
          x.candidate &&
          x.state === s.state,
      )
      for (const p of Object.values(x.profiles))
        for (const [k, v] of Object.entries(initial.profiles['First job']))
          ensure(
            typeof p[k] === typeof v && (typeof v !== 'number' || p[k] >= 0),
          )
      ensure(
        x.minutes >= 5 &&
          x.minutes <= 10080 &&
          x.emails >= 0 &&
          x.emails <= 20 &&
          x.applications >= 0 &&
          Number.isInteger(x.applications),
      )
      ensure(
        (
          await q(
            'update settings set data=$1, revision=revision+1 where revision=$2 returning id',
            [x, b.revision],
          )
        ).length,
        'Refresh stale settings',
      )
      epoch++
      if (x.autoDraft) await prepareNew()
      break
    }
    case 'control':
      if (b.value !== 'Running') live.disarm()
      ensure(
        ['Running', 'Stopped', 'Paused', 'Emergency stop'].includes(b.value),
      )
      epoch++
      await q(
        "update settings set data=jsonb_set(data,'{state}',to_jsonb($1::text)),revision=revision+1 where id=1",
        [b.value],
      )
      break
    case 'source':
      ensure(Object.hasOwn(hosts, b.provider) && /^[\w-]{1,90}$/.test(b.board))
      await q('insert into sources(provider,board) values($1,$2)', [
        b.provider,
        b.board,
      ])
      break
    case 'toggle':
      epoch++
      await q('update sources set enabled=not enabled where id=$1', [id])
      break
    case 'alertscan':
      ensure(
        (await preferences()).alerts,
        'Save alert discovery settings first',
      )
      ensure(
        (await q('select account from mailbox where selected')).length,
        'Connect Gmail in Inbox first',
      )
      return { message: await scan(500, false, false, null, true) }
    case 'scan':
      ensure(Number.isInteger(b.count) && b.count > 0 && b.count <= 500)
      return { message: await scan(b.count, false, !!b.interns, b.profile) }
    case 'import':
      ensure(await ingest(job(b)), 'Already saved')
      if (s.autoDraft) await prepareNew()
      break
    case 'batch':
      ensure(Number.isInteger(b.count) && b.count > 0 && b.count <= 100)
      return {
        message:
          'Created ' +
          (await prepareNew(b.count)) +
          ' new drafts. Only verified, in-scope records without a draft qualify.',
      }
    case 'stage':
      ensure(stages.includes(b.value))
      if (b.value === 'Submitted') {
        ensure(b.confirm?.trim(), 'Enter submission evidence')
        await q(
          "insert into applications(job,document,evidence,snapshot) select id,(select max(id) from documents where job=$1),$2,data || jsonb_build_object('answers',$3::jsonb) from jobs where id=$1",
          [
            id,
            b.confirm,
            JSON.stringify(
              require('./applications/answers').answerPlan(
                (await q('select questions from jobs where id=$1', [id]))[0]
                  .questions || '',
                s.candidate.verified ? s.candidate.answers : '',
              ),
            ),
          ],
        )
      }
      if (
        ['Acknowledged', 'Interview', 'Offer', 'Assessment'].includes(b.value)
      )
        ensure(
          (await q('select job from applications where job=$1', [id])).length,
          'Record submission first',
        )
      await q('update jobs set stage=$1 where id=$2', [b.value, id])
      break
    case 'prepare': {
      const j = (await q('select data from jobs where id=$1', [id]))[0].data
      ensure(
        !match(j, s.profiles[s.active], s.candidate).why.length,
        'Resolve filters first',
      )
      await q('insert into documents(job,data) values($1,$2)', [
        id,
        documents(j, s.candidate),
      ])
      break
    }
    case 'suppress':
      ensure(norm(b.parent) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))
      await q('insert into suppressions values($1,$2,$3,now())', [
        norm(b.parent),
        b.email.toLowerCase(),
        b.reason,
      ])
      break
    case 'extract': {
      const buffer = Buffer.from(b.file, 'base64')
      if (b.pdf) {
        const parser = new (require('pdf-parse').PDFParse)({ data: buffer })
        try {
          return { text: (await parser.getText()).text }
        } finally {
          await parser.destroy()
        }
      }
      return {
        text: (await require('mammoth').extractRawText({ buffer })).value,
      }
    }
    case 'backup':
      await backup(q, '/vault/manual-' + Date.now() + '.enc', key)
      break
    default:
      throw Error('Unknown action')
  }
  return { message: a + ' ' + (id || '') + ' ' + (b.value || '') + ' saved' }
}
async function serve(req, res) {
  const send = (body, type = 'application/json', code = 200) => {
    res.writeHead(code, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'",
    })
    res.end(type === 'application/json' ? JSON.stringify(body) : body)
  }
  const route = req.url.slice(1)
  try {
    ensure(['localhost:4317', '127.0.0.1:4317'].includes(req.headers.host))
    if (['', 'app.js', 'style.css'].includes(route))
      return send(
        fs.readFileSync(
          route === 'app.js' ? 'dist/app.js' : 'public/' + (route || 'index.html'),
        ),
        route === 'app.js'
          ? 'text/javascript'
          : route
            ? 'text/css'
            : 'text/html; charset=utf-8',
      )
    if (route === 'health') {
      await q('select 1')
      return send({ ok: true })
    }
    if (route.startsWith('oauth/google?')) {
      const session = req.headers.cookie?.match(/session=([a-f0-9]+)/)?.[1]
      ensure(sessions.get(session) > Date.now())
      await gmail.finish(
        new URL(req.url, 'http://127.0.0.1:4317').searchParams,
        session,
        q,
        key,
      )
      await audit('Gmail connected')
      res.writeHead(303, { Location: '/', 'Referrer-Policy': 'no-referrer' })
      return res.end()
    }
    ensure(
      req.method === 'POST' &&
        req.headers['x-local'] === '1' &&
        (!req.headers.origin ||
          req.headers.origin === 'http://' + req.headers.host),
    )
    const sid = req.headers.cookie?.match(/session=([a-f0-9]+)/)?.[1]
    if (route !== 'login' && !(sessions.get(sid) > Date.now()))
      return send({}, undefined, 401)
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      ensure(raw.length < 8000000)
    }
    const b = JSON.parse(raw)
    if (route === 'login') {
      attempts = attempts.filter((x) => Date.now() - x < 60000)
      ensure(attempts.length < 10)
      attempts.push(Date.now())
      ensure(crypto.timingSafeEqual(login, hash(b.password)))
      const token = crypto.randomBytes(32).toString('hex')
      sessions.set(token, Date.now() + 43200000)
      res.setHeader(
        'Set-Cookie',
        'session=' + token + '; HttpOnly; SameSite=Lax; Path=/',
      )
      return send({})
    }
    if (route === 'logout') {
      sessions.delete(sid)
      return send({})
    }
    if (route === 'download') {
      const { Document, Packer, Paragraph } = require('docx')
      const { resume } = (
        await q('select data from documents where id=$1', [b.id])
      )[0].data
      return send(
        await Packer.toBuffer(
          new Document({
            sections: [
              {
                children: resume.map(
                  (text) =>
                    new Paragraph({
                      text,
                      spacing: { after: 140 },
                      heading: [
                        'Skills',
                        'Education',
                        'Projects and qualifications',
                        resume[0],
                      ].includes(text)
                        ? 'Heading1'
                        : undefined,
                    }),
                ),
              },
            ],
          }),
        ),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      )
    }
    if (route === 'connect') {
      const p = await preferences()
      ensure(p.senders.includes(b.sender))
      return send({ url: gmail.begin(b, sid) })
    }
    const result = await action(route, b)
    if (result.message) await audit(result.message)
    send(result)
  } catch (e) {
    if (/^[a-z]+$/.test(route)) await audit(route + ' failed').catch(() => {})
    send(
      {
        error:
          e.code === '23505'
            ? 'Duplicate record blocked'
            : e.stack?.split('\n')[1]?.includes('ensure')
              ? e.message
              : 'Check input and configuration',
      },
      undefined,
      400,
    )
  }
}
let nextMonitor = 0
async function tick() {
  const file =
    '/vault/' + (process.env.PGDATABASE || 'postgres') + '-' + today() + '.enc'
  if (!fs.existsSync(file)) {
    await backup(q, file, key)
    await audit('Daily backup created')
  }
  const c = await config()
  if (c.data.state === 'Running' && Date.now() >= nextMonitor) {
    nextMonitor = Date.now() + 1800000
    require('./mail/monitor')
      .monitor(q, key)
      .catch(() => audit('Mailbox check failed'))
  }
  if (c.data.state === 'Running')
    automation.tick().catch(() => audit('Employer rule error'))
  if (c.data.state === 'Running')
    live.tick().catch(() => audit('Delivery worker error'))
  if (c.data.state === 'Running') await worker.drain(3, true)
  if (!busy && c.data.state === 'Running' && c.next_scan <= new Date())
    await audit(await scan(500, true))
}
async function start() {
  await q(fs.readFileSync('database/schema.sql', 'utf8'))
  if (process.argv[2] === 'restore') {
    ensure(/^[\w-]+\.enc$/.test(process.argv[3]))
    const client = await pool.connect()
    try {
      await client.query('begin')
      await restore(
        client.query.bind(client),
        open(fs.readFileSync('/vault/' + process.argv[3]), key),
      )
      await client.query('commit')
    } finally {
      client.release(true)
    }
    return pool.end()
  }
  await q('insert into settings(id,data) values(1,$1) on conflict do nothing', [
    initial,
  ])
  await q(
    "update dispatch set status='Uncertain',result='Interrupted. Review manually.' where status='Processing'",
  )
  await q(
    "update deliveries set status='Uncertain',result='Interrupted, check receipt' where status='Sending'",
  )
  await q(
    "update deliveries set status='Preview',approved=false where status='Ready'",
  )
  await q('insert into preferences values(1,$1) on conflict do nothing', [
    fs.existsSync('/vault/preferences.json')
      ? JSON.parse(secret('preferences.json'))
      : { senders: [], sites: [], alerts: false },
  ])
  http.createServer(serve).listen(4317)
  setInterval(() => tick().catch(() => console.error('Scheduler error')), 15000)
  await tick()
}
start().catch((e) => {
  console.error('Startup failed', e.code)
  process.exit(1)
})

