// Local, first-time import. Never replace an existing candidate library.
const fs = require('fs'),
  { Pool } = require('pg'),
  { job } = require('../matching/engine')
const pool = new Pool({
  host: 'db',
  user: 'postgres',
  password: fs.readFileSync('/vault/db', 'utf8').trim(),
})
async function load() {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const {
      rows: [{ data }],
    } = await client.query('select data from settings for update')
    if (!data.candidate.library && !data.candidate.name) {
      const candidate = JSON.parse(
        fs.readFileSync('/vault/candidate.json', 'utf8'),
      )
      Object.assign(data.candidate, candidate, { verified: false })
      await client.query('update settings set data=$1,revision=revision+1', [
        data,
      ])
    }
    for (const raw of JSON.parse(fs.readFileSync('/vault/jobs.json', 'utf8'))) {
      const j = job(raw)
      await client.query(
        'insert into jobs(url,fingerprint,data) values($1,$2,$3) on conflict do nothing',
        [j.url, j.key, j],
      )
      await client.query(
        'insert into sources(provider,board) values($1,$2) on conflict do nothing',
        [raw.source, raw.board],
      )
    }
    await client.query(
      "insert into events(action) values('Local library and vacancy import')",
    )
    await client.query('commit')
  } finally {
    client.release(true)
    await pool.end()
  }
}
load()
