const gmail = require('./gmail')
async function sync(q, call, row) {
  const replies = await gmail.replies(call, row.thread, row.recipient)
  const optout = replies.some((x) => x.status === 'Opt-out')
  if (optout)
    await q(
      "insert into suppressions(parent,recruiter,reason) values($1,$2,'Opt-out') on conflict do nothing",
      [row.parent, row.recipient],
    )
  const status = optout ? 'Opt-out' : replies.at(-1)?.status || 'Awaiting reply'
  await q(
    'update watches set status=$1,checked=now(),active=not $2 where id=$3',
    [status, optout, row.id],
  )
  return status
}
async function monitor(q, key) {
  const rows = await q(
    "select w.* from watches w join mailbox m using(account) where active and (checked is null or checked < now()-interval '30 minutes') order by checked nulls first limit 10",
  )
  if (!rows.length) return
  const clients = new Map()
  for (const row of rows) {
    try {
      if (!clients.has(row.account))
        clients.set(
          row.account,
          await gmail.client(q, key, undefined, row.account),
        )
      await sync(q, clients.get(row.account), row)
    } catch {
      await q(
        "update watches set status='Check failed',checked=now() where id=$1",
        [row.id],
      )
    }
  }
}
module.exports = { monitor, sync }
