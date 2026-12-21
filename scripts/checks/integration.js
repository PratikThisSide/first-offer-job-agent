const { Pool } = require('pg'),
  fs = require('fs'),
  assert = require('node:assert/strict')
const { backup, restore, open } = require('../../src/core/services/backup')
const { initial, job, documents } = require('../../src/core/matching/engine')
const pool = new Pool({
  host: 'db',
  user: 'postgres',
  password: fs.readFileSync('/vault/db', 'utf8').trim(),
})
async function test() {
  const name = 'fixture_' + Date.now()
  const sql = fs.readFileSync('database/schema.sql', 'utf8')
  const client = await pool.connect()
  const q = async (s, p) => (await client.query(s, p)).rows
  const file = '/tmp/' + name + '.enc',
    key = require('crypto').randomBytes(32)
  try {
    await q('create schema ' + name)
    await q('set search_path to ' + name)
    await q(sql)
    await q('insert into settings values(1,$1)', [initial])
    const j = job({
      title: 'Java Intern',
      location: 'Pune',
      company: 'Example',
      description: 'SQL',
      url: 'https://example.org/job',
    })
    await q('insert into jobs(url,fingerprint,data) values($1,$2,$3)', [
      j.url,
      j.key,
      j,
    ])
    await assert.rejects(
      q("insert into jobs(url,fingerprint) values('https://example.net',$1)", [
        j.key,
      ]),
      { code: '23505' },
    )
    const doc = documents(j, {
      ...initial.candidate,
      name: 'Demo',
      contact: 'Demo',
      evidence: 'SQL project',
      verified: true,
    })
    await q('insert into documents(job,data) values(1,$1)', [doc])
    await q("insert into applications(job,evidence) values(1,'test')")
    await assert.rejects(
      q("insert into applications(job,evidence) values(1,'test')"),
      { code: '23505' },
    )
    const outcomes = await Promise.allSettled(
      [1, 2, 3].map((i) =>
        pool.query(
          'insert into ' +
            name +
            '.suppressions(parent,recruiter) values($1,$2)',
          ['example', String(i)],
        ),
      ),
    )
    assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1)
    await backup(q, file, key)
    await q('begin')
    await q('create schema ' + name + '_restore')
    await q('set search_path to ' + name + '_restore')
    await q(sql)
    await restore(q, open(fs.readFileSync(file), key))
    assert.deepEqual((await q('select data from documents'))[0].data, doc)
    assert.equal((await q('select * from suppressions')).length, 1)
    await q('rollback')
    console.log(
      'PASS job and application uniqueness, concurrent suppression, backup restore',
    )
  } finally {
    await q('rollback')
    await q('drop schema ' + name + ' cascade')
    client.release(true)
    await pool.end()
  }
}
test()

