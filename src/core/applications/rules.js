const { publicUrl, check, web, blocks, verify } = require('../services/public-web')
const { norm, match } = require('../matching/engine')
const { gate } = require('./queue')
function validate(b) {
  const url = publicUrl(b.prefix)
  check(
    !url.search && url.pathname.endsWith('/') && url.pathname !== '/',
    'Specific employer URL prefix ending in / required',
  )
  check(
    b.company?.trim() && norm(b.parent) && b.authorized === true,
    'Employer permission required',
  )
  if (b.directory) {
    const host = publicUrl(b.directory).hostname
    check(
      host === b.domain || host.endsWith('.' + b.domain),
      'Invalid corporate directory',
    )
  }
  return [
    b.company.trim(),
    norm(b.parent),
    url.href,
    b.directory || null,
    b.domain || null,
  ]
}
function eligible(rule, job) {
  try {
    const url = publicUrl(job.url)
    return (
      norm(rule.company) === norm(job.company) &&
      url.href.startsWith(rule.prefix) &&
      !/%2f|%5c/i.test(url.pathname)
    )
  } catch {
    return false
  }
}
async function discover(rule, fetcher = web, mx) {
  const page = await fetcher(rule.directory)
  const candidates = []
  for (const text of blocks(page.html)) {
    const emails = text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || []
    const person = text.match(
      /^([\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){1,3})\s*(?:[|•,:–—-])\s*(?:Recruiter|Talent Acquisition|HR Manager|Recruiting Manager|Engineering Manager)\b/u,
    )
    if (!person || emails.length !== 1) continue
    const contact = {
      name: person[1],
      parent: rule.parent,
      email: emails[0].toLowerCase(),
      source: rule.directory,
    }
    if (
      !contact.email.endsWith('@' + rule.domain) ||
      /^(hr|jobs|careers|support|info|admin|contact|recruitment)@/.test(
        contact.email,
      )
    )
      continue
    await verify(contact, rule.domain, async () => page, mx)
    candidates.push(contact)
  }
  check(candidates.length === 1, 'Select a named recruiter manually')
  return candidates[0]
}
function automation({ q, live, worker, config, audit, fetcher, mx }) {
  let busy = false
  async function tick() {
    if (busy || !live.enabled.size) return
    busy = true
    try {
      const { data: s } = await config()
      if (s.state !== 'Running') return
      const rules = await q(
        "select * from employer_rules where enabled and (checked is null or checked<now()-interval '5 minutes') order by checked nulls first limit 4",
      )
      if (!rules.length) return
      const jobs = (
        await q(
          "select j.*,exists(select 1 from applications where job=j.id) applied from jobs j where created>now()-interval '7 days'",
        )
      )
        .filter((r) => !gate(s, r))
        .sort(
          (a, b) =>
            match(b.data, s.profiles[s.active], s.candidate).score -
            match(a.data, s.profiles[s.active], s.candidate).score,
        )
      for (const rule of rules) {
        const messages = []
        for (const kind of live.enabled) {
          const mail = kind === 'mail'
          if (
            mail &&
            (!rule.directory ||
              new Date(Date.now() + 19800000).getUTCHours() !==
                (s.batchHour ?? 9))
          )
            continue
          const policy = mail ? s.emailPolicy : s.applicationPolicy
          if (policy === 'Approval required') continue
          try {
            const current = await q(
              'select d.*,l.status delivery from dispatch d left join deliveries l on l.task=d.id where d.kind=$1',
              [kind],
            )
            if (
              mail &&
              ((
                await q('select 1 from suppressions where parent=$1', [
                  rule.parent,
                ])
              ).length ||
                current.some((t) => t.parent === rule.parent && t.delivery))
            )
              continue
            const row = jobs.find(
              (j) =>
                eligible(rule, j.data) &&
                !current.some((t) => t.job === j.id && t.delivery),
            )
            if (!row) continue
            const task = current.find((t) => t.job === row.id)
            if (!task) {
              const contact = mail ? await discover(rule, fetcher, mx) : {}
              if (!live.enabled.has(kind)) break
              await worker.queue({
                job: row.id,
                kind,
                ...contact,
                verified: mail,
                ruleId: rule.id,
              })
              messages.push(kind + ' rehearsal queued')
            } else if (
              task.status === 'Rehearsed' &&
              task.payload.ruleId === rule.id
            ) {
              await live.preflight(task.id)
              const d = (await live.list()).find((x) => x.task === task.id)
              if (
                !live.enabled.has(kind) ||
                !(
                  await q(
                    'select id from employer_rules where id=$1 and enabled',
                    [rule.id],
                  )
                ).length
              )
                break
              await live.activate(d.id, d.fingerprint, false)
              messages.push(kind + ' ready')
            } else messages.push(kind + ' · check existing queue')
          } catch {
            messages.push(kind + ' · review employer form or contact')
            await audit('Employer rule ' + rule.id + ' requires review')
          }
        }
        await q(
          'update employer_rules set checked=now(),result=$2 where id=$1',
          [rule.id, messages.join(' / ') || 'No eligible work in this window'],
        )
      }
    } finally {
      busy = false
    }
  }
  return { tick }
}
module.exports = { automation, validate, eligible, discover }
