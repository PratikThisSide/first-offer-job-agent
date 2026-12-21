const { match, documents, norm } = require('../matching/engine')
const { answerPlan } = require('./answers')
const { rehearse } = require('./browser')
const { send } = require('../mail/gmail')
const { Document, Paragraph, Packer } = require('docx')
const docx = (resume) =>
  Packer.toBuffer(
    new Document({
      sections: [{ children: resume.map((text) => new Paragraph({ text })) }],
    }),
  )
function gate(s, row) {
  const result = match(row.data, s.profiles[s.active], s.candidate)
  if (
    row.applied ||
    ['Submitted', 'Uncertain', 'Ignored', 'Withdrawn', 'Rejected'].includes(
      row.stage,
    )
  )
    return 'Already handled'
  if (!s.candidate.verified) return 'Verify candidate'
  if (!result.target || result.why.length) return 'Below threshold or excluded'
  if (result.review.length) return result.review.join(', ')
  if (
    answerPlan(row.questions || '', s.candidate.answers || '').some(
      (a) => !a.answer,
    )
  )
    return 'Unresolved question'
  return ''
}
const policy = (s, kind) =>
  kind === 'mail' ? s.emailPolicy : s.applicationPolicy
function service({ pool, q, config, ensure, audit }) {
  async function queue(b) {
    const { data: s } = await config()
    const kind = b.kind
    ensure(['mail', 'apply'].includes(kind))
    const [row] = await q(
      'select *,exists(select 1 from applications where job=jobs.id) applied from jobs where id=$1',
      [b.job],
    )
    ensure(row && !gate(s, row), row ? gate(s, row) : 'Unknown job')
    const doc = documents(row.data, s.candidate)
    let contact = null
    if (kind === 'mail') {
      ensure(
        b.verified &&
          b.parent?.trim() &&
          b.name?.trim() &&
          /^https:\/\/[^\s]+$/.test(b.source) &&
          /^[^\s@<>;,]+@[^\s@<>;,]+\.[a-z]+$/i.test(b.email),
        'Verify recruiter and public source',
      )
      contact = {
        name: b.name.trim(),
        email: b.email.trim().toLowerCase(),
        parent: norm(b.parent),
        source: b.source,
      }
      ensure(contact.parent && !/[\r\n]/.test(contact.name))
      doc.email = doc.email.replace(
        /^Hello .*?,/,
        'Hello ' + contact.name + ',',
      )
      ensure(
        !(
          await q(
            'select 1 from suppressions where parent=$1 or recruiter=$2',
            [contact.parent, contact.email],
          )
        ).length,
        'Suppressed',
      )
    }
    const payload = {
      ruleId: b.ruleId || null,
      questions: row.questions || '',
      contact,
      doc,
      title: row.data.title,
      company: row.data.company,
    }
    await q(
      'insert into dispatch(job,kind,parent,recipient,payload) values($1,$2,$3,$4,$5)',
      [b.job, kind, contact?.parent, contact?.email, payload],
    )
    return { message: 'Added to rehearsal queue' }
  }
  let working = false
  async function drain(limit = 1, scheduled = false) {
    if (working) return { message: 'Worker busy' }
    working = true
    let done = 0
    try {
      const tasks = await q(
        "select * from dispatch where status='Queued' order by id",
      )
      for (const task of tasks) {
        if (done >= limit) break
        const { data: s, revision } = await config()
        const mail = task.kind === 'mail'
        if (s.state !== 'Running') break
        if (
          scheduled &&
          mail &&
          new Date(Date.now() + 19800000).getUTCHours() !== (s.batchHour ?? 9)
        )
          continue
        if (policy(s, task.kind) === 'Approval required' && !task.approved)
          continue
        const cap = mail ? Math.min(20, s.emails) : s.applications
        const [job] = await q(
          'select *,exists(select 1 from applications where job=jobs.id) applied from jobs where id=$1',
          [task.job],
        )
        const hold =
          gate(s, job) ||
          ((task.payload.questions || '') !== (job.questions || '')
            ? 'Questions changed'
            : '')
        if (
          hold ||
          JSON.stringify(documents(job.data, s.candidate).resume) !==
            JSON.stringify(task.payload.doc.resume)
        ) {
          await q("update dispatch set status='Review',result=$2 where id=$1", [
            task.id,
            hold || 'Candidate information changed',
          ])
          continue
        }
        const client = await pool.connect()
        let claimed = false
        try {
          await client.query('begin')
          await client.query('lock table dispatch in share row exclusive mode')
          const result = await client.query(
            "update dispatch set status='Processing',started=now() where id=$1 and status='Queued' and (select count(*) from dispatch where kind=$2 and (started at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date)<$3 returning id",
            [task.id, task.kind, cap],
          )
          claimed = !!result.rowCount
          await client.query('commit')
        } catch (e) {
          await client.query('rollback')
          throw e
        } finally {
          client.release()
        }
        if (!claimed) continue
        const allowed = async () => {
          const now = await config()
          return (
            now.revision === revision &&
            now.data.state === 'Running' &&
            !(
              await q(
                'select 1 from suppressions where parent=$1 or recruiter=$2',
                [task.parent, task.recipient],
              )
            ).length
          )
        }
        let status = 'Review',
          result = 'Stopped or suppressed'
        try {
          const buffer = await docx(task.payload.doc.resume)
          if (mail && (await allowed())) {
            // Fixed in-memory transport. No live Gmail client enters this worker.
            const receipt = await send(
              async (path, b) => ({
                bytes: Buffer.from(b.raw, 'base64').length,
              }),
              {
                to: task.recipient,
                text: task.payload.doc.email,
                subject: 'Interest in ' + task.payload.title,
                buffer,
              },
            )
            result = 'Simulated MIME message • ' + receipt.bytes + ' bytes'
            status = 'Rehearsed'
          } else if (!mail) {
            const c = s.candidate,
              email = c.contact.match(/[^\s|]+@[^\s|]+/)?.[0]
            if (email) {
              result = await rehearse(
                'Full name => ' +
                  c.name +
                  '\nEmail => ' +
                  email +
                  '\n' +
                  (c.answers || ''),
                buffer,
                allowed,
                job.questions || '',
              )
              status = result === 'Simulated receipt' ? 'Rehearsed' : 'Review'
            } else result = 'Missing verified email'
          }
        } catch {
          status = 'Uncertain'
          result = 'Worker error. Inspect manually.'
        }
        await q('update dispatch set status=$2,result=$3 where id=$1', [
          task.id,
          status,
          result,
        ])
        await audit('Rehearsal ' + task.id + ' • ' + result)
        done++
      }
      return { message: done + ' rehearsals processed • zero live actions' }
    } finally {
      working = false
    }
  }
  return { queue, drain }
}
module.exports = { service, gate, docx }
