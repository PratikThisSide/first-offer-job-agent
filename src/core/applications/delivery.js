const { gate, docx } = require('./queue')
const { documents } = require('../matching/engine')
const { inspect, submit, digest } = require('./apply')
const { verify, check } = require('../services/public-web')
const gmail = require('../mail/gmail')
const { randomUUID } = require('crypto')
function delivery({ pool, q, config, key, audit, fetcher, mx, transport }) {
  const enabled = new Set()
  let busy = false
  const list = () => q('select * from deliveries order by id desc')
  const disarm = () => enabled.clear()
  async function arm(kind, phrase) {
    check(
      ['apply', 'mail'].includes(kind) &&
        phrase === 'ENABLE ' + kind.toUpperCase(),
      'Confirmation required',
    )
    check((await config()).data.state === 'Running', 'Start automation first')
    if (kind === 'mail')
      check(
        (await q('select account from mailbox where selected')).length,
        'Connect Gmail',
      )
    enabled.add(kind)
  }
  async function prepare(id) {
    const { data: s, revision } = await config()
    const [task] = await q(
      "select * from dispatch where id=$1 and status='Rehearsed'",
      [id],
    )
    check(task, 'Complete rehearsal first')
    const [job] = await q(
      'select *,exists(select 1 from applications where job=jobs.id) applied from jobs where id=$1',
      [task.job],
    )
    if (task.payload.ruleId)
      check(
        (
          await q('select id from employer_rules where id=$1 and enabled', [
            task.payload.ruleId,
          ])
        ).length,
        'Rule disabled',
      )
    const reason = gate(s, job)
    check(!reason, reason)
    const doc = documents(job.data, s.candidate)
    check(
      digest(doc.resume) === digest(task.payload.doc.resume) &&
        job.questions === task.payload.questions,
      'Rehearsal outdated',
    )
    let buffer = await docx(doc.resume)
    const contact = task.payload.contact
    const preview = {
      url: job.url,
      company: job.data.company,
      title: job.data.title,
      resume: doc.resume,
    }
    let form,
      domain = null
    if (task.kind === 'mail') {
      domain = task.recipient.split('@')[1]
      check(
        contact.parent === task.parent &&
          contact.email === task.recipient &&
          contact.parent,
        'Invalid contact',
      )
      check(
        !(
          await q(
            "select 1 from suppressions where parent=$1 or recruiter=$2 or split_part(recruiter,'@',2)=$3",
            [task.parent, task.recipient, domain],
          )
        ).length,
        'Already suppressed',
      )
      const [account] = await q('select account from mailbox where selected')
      check(account, 'Connect Gmail')
      check(
        account.account && !/[\r\n]/.test(account.account),
        'Confirm sending identity',
      )
      await verify(contact, domain, fetcher, mx)
      preview.account = account.account
      const sender = (text) => text.replace(/[^\s|]+@[^\s|]+/g, account.account)
      preview.resume = doc.resume.map((line, i) =>
        i === 1 ? sender(line) : line,
      )
      buffer = await docx(preview.resume)
      preview.contact = contact
      preview.subject = 'Interest in ' + job.data.title
      preview.text = doc.email.replace(
        /^Hello .*?,/,
        'Hello ' + contact.name + ',',
      )
      check(
        preview.text === task.payload.doc.email &&
          !/[\r\n]/.test(preview.subject),
        'Review changed message',
      )
      preview.text = sender(preview.text)
    } else {
      form = await inspect(job.data, s.candidate, buffer, fetcher)
      preview.destination = form.action
      preview.fields = form.summary
      preview.formHash = form.hash
    }
    return {
      task,
      job,
      doc,
      buffer,
      form,
      domain,
      preview,
      revision,
      hash: digest(preview),
    }
  }
  async function preflight(id) {
    const { task, preview, hash, domain } = await prepare(id)
    const res = await q(
      "insert into deliveries(task,kind,job,domain,preview,fingerprint,reference) values($1,$2,$3,$4,$5,$6,$7) on conflict(task) do update set preview=$5,fingerprint=$6,status='Preview',approved=false,result=null where deliveries.started is null returning id",
      [
        id,
        task.kind,
        task.job,
        domain,
        preview,
        hash,
        randomUUID() + '@firstoffer.local',
      ],
    )
    check(res.length, 'Previously attempted')
  }
  async function activate(id, hash, approval) {
    const [d] = await q(
      "select * from deliveries where id=$1 and fingerprint=$2 and status='Preview'",
      [id, hash],
    )
    check(d && enabled.has(d.kind), 'Check preview and enable the channel')
    const { data: s } = await config()
    const policy = d.kind === 'mail' ? s.emailPolicy : s.applicationPolicy
    check(
      policy !== 'Approval required' || approval === true,
      'Approval required',
    )
    await q(
      "update deliveries set status='Ready',approved=$2 where id=$1 and fingerprint=$3 and status='Preview'",
      [id, approval === true, hash],
    )
  }
  async function atomic(fn) {
    const c = await pool.connect()
    try {
      await c.query('begin')
      const x = await fn(async (sql, args) => (await c.query(sql, args)).rows)
      await c.query('commit')
      return x
    } catch (e) {
      await c.query('rollback')
      throw e
    } finally {
      c.release()
    }
  }
  async function recordMail(d, receipt) {
    check(receipt?.id && receipt.threadId, 'Missing Gmail receipt')
    await atomic(async (tx) => {
      await tx(
        "update deliveries set status='Sent',result=$2,thread=$3 where id=$1",
        [d.id, receipt.id, receipt.threadId],
      )
      const c = d.preview.contact
      await tx(
        "update suppressions set reason='Sent' where parent=$1 and reason='Reserved'",
        [c.parent],
      )
      await tx(
        'insert into watches(account,thread,recipient,parent) values($1,$2,$3,$4) on conflict do nothing',
        [d.preview.account, receipt.threadId, c.email, c.parent],
      )
    })
  }
  async function reconcile(id) {
    const [d] = await q(
      "select * from deliveries where id=$1 and kind='mail' and status='Uncertain'",
      [id],
    )
    check(
      d &&
        d.preview.account ===
          (await q('select account from mailbox where selected'))[0]?.account,
      'Check Gmail identity',
    )
    const call = await gmail.client(q, key, transport)
    const { messages = [] } = await call(
      'messages?q=' + encodeURIComponent('in:sent rfc822msgid:' + d.reference),
    )
    check(messages.length === 1, 'No unique sent receipt. Do not resend.')
    await recordMail(d, messages[0])
  }
  async function deliver(d) {
    const mail = d.kind === 'mail'
    const { data: s, revision: before } = await config()
    if (
      !enabled.has(d.kind) ||
      s.state !== 'Running' ||
      ((mail ? s.emailPolicy : s.applicationPolicy) === 'Approval required' &&
        !d.approved)
    )
      return
    let started = false
    try {
      const p = await prepare(d.task)
      check(
        before === p.revision && p.hash === d.fingerprint,
        'Changed preview',
      )
      const call = mail
        ? await gmail.client(q, key, transport, d.preview.account)
        : null
      const guard = async () => {
        const state = await config()
        if (
          state.revision !== p.revision ||
          state.data.state !== 'Running' ||
          !enabled.has(d.kind)
        )
          return false
        const [row] = await q(
          'select *,exists(select 1 from applications where job=jobs.id) applied from jobs where id=$1',
          [d.job],
        )
        if (
          gate(state.data, row) ||
          row.questions !== p.job.questions ||
          row.stage !== p.job.stage
        )
          return false
        if (
          p.task.payload.ruleId &&
          !(
            await q('select id from employer_rules where id=$1 and enabled', [
              p.task.payload.ruleId,
            ])
          ).length
        )
          return false
        if (
          mail &&
          d.preview.account !==
            (await q('select account from mailbox where selected'))[0]?.account
        )
          return false
        return true
      }
      if (!(await guard())) return
      const claimed = await atomic(async (tx) => {
        await tx('lock table deliveries in share row exclusive mode')
        const [row] = await tx(
          "select * from deliveries where id=$1 and status='Ready' and fingerprint=$2 for update",
          [d.id, d.fingerprint],
        )
        if (!row) return false
        const [count] = await tx(
          "select count(*)::int n from deliveries where kind=$1 and (started at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date",
          [d.kind],
        )
        const cap = mail ? Math.min(20, s.emails) : s.applications
        if (!Number.isInteger(cap) || count.n >= cap) return false
        if (mail)
          await tx(
            "insert into suppressions(parent,recruiter,reason) values($1,$2,'Reserved')",
            [p.task.parent, p.task.recipient],
          )
        await tx(
          "update deliveries set status='Sending',started=now() where id=$1",
          [d.id],
        )
        return true
      })
      if (!claimed) return
      started = true
      if (mail) {
        const receipt = await gmail.send(
          async (path, body) => {
            check(await guard(), 'Stopped')
            check(
              (
                await q('select reason from suppressions where recruiter=$1', [
                  p.task.recipient,
                ])
              )[0]?.reason === 'Reserved',
              'Suppressed',
            )
            return call(path, body)
          },
          {
            to: p.task.recipient,
            subject: p.preview.subject,
            text: p.preview.text,
            buffer: p.buffer,
            messageId: '<' + d.reference + '>',
          },
        )
        await recordMail(d, receipt)
      } else {
        const receipt = await submit(p.form, guard, fetcher)
        await atomic(async (tx) => {
          const [version] = await tx(
            'insert into documents(job,data) values($1,$2) returning id',
            [d.job, p.doc],
          )
          await tx(
            'insert into applications(job,document,evidence,snapshot) values($1,$2,$3,$4)',
            [d.job, version.id, receipt, { ...p.job.data, preview: p.preview }],
          )
          await tx("update jobs set stage='Submitted' where id=$1", [d.job])
          await tx(
            "update deliveries set status='Submitted', result=$2 where id=$1",
            [d.id, receipt],
          )
        })
      }
    } catch (e) {
      await q(
        'update deliveries set status=$2,result=$3 where id=$1 and status=$4',
        [
          d.id,
          started ? 'Uncertain' : 'Review',
          started
            ? 'Check external receipt. No retry.'
            : 'Recheck eligibility, source and preview.',
          started ? 'Sending' : 'Ready',
        ],
      )
    }
    await audit('Delivery check ' + d.id)
  }
  async function tick() {
    if (busy || !enabled.size) return
    busy = true
    try {
      const { data: s } = await config()
      const hour = new Date(Date.now() + 19800000).getUTCHours()
      for (const row of await q(
        "select * from deliveries where status='Ready' order by id",
      )) {
        if (row.kind === 'mail' && hour !== (s.batchHour ?? 9)) continue
        await deliver(row)
      }
    } finally {
      busy = false
    }
  }
  return { enabled, list, arm, disarm, preflight, activate, tick, reconcile }
}
module.exports = { delivery }
