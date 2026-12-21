const fs = require('fs'),
  crypto = require('crypto')
const tables = [
  'settings',
  'jobs',
  'sources',
  'documents',
  'applications',
  'suppressions',
  'events',
  'dispatch',
  'mailbox',
  'watches',
  'deliveries',
  'employer_rules',
  'preferences',
  'leads',
]
function seal(data, key) {
  const iv = crypto.randomBytes(12),
    c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(JSON.stringify(data)), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
function open(b, key) {
  const c = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12))
  c.setAuthTag(b.subarray(12, 28))
  return JSON.parse(Buffer.concat([c.update(b.subarray(28)), c.final()]))
}
async function backup(q, file, key) {
  const data = await q(
    'select json_build_object(' +
      tables
        .map((t) => "'" + t + "',(select json_agg(r) from " + t + ' r)')
        .join(',') +
      ') as data',
  )
  fs.writeFileSync(file, seal(data[0].data, key), { flag: 'wx' })
}
async function restore(q, data) {
  for (const t of tables) {
    if (!data[t]) continue
    await q(
      'insert into ' +
        t +
        ' select * from json_populate_recordset(null::' +
        t +
        ',$1)',
      [JSON.stringify(data[t])],
    )
    if (
      ![
        'settings',
        'applications',
        'suppressions',
        'mailbox',
        'preferences',
      ].includes(t)
    )
      await q(
        "select setval('" + t + "_id_seq',(select max(id) from " + t + '))',
      )
  }
}
module.exports = { backup, restore, open, seal }
