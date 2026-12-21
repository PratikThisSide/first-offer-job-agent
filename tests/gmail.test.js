const test = require('node:test'),
  assert = require('node:assert/strict'),
  gmail = require('../src/core/mail/gmail')
test('OAuth state, encrypted refresh, MIME and replies without network', async () => {
  const key = Buffer.alloc(32, 2),
    sid = 'local'
  const url = new URL(
    gmail.begin(
      { client: 'fixture.apps.googleusercontent.com', secret: 'private' },
      sid,
    ),
  )
  url.searchParams.set('code', 'fixture')
  const db = []
  const q = async (sql, args) => (args ? db.push({ credentials: args[1] }) : db)
  let count = 0
  async function transport(path, opts) {
    count++
    if (path.endsWith('token'))
      return { refresh_token: 'supersecret', access_token: 'access' }
    if (path.endsWith('profile')) return { emailAddress: 'demo@example.org' }
    if (path.endsWith('send')) {
      const mime = Buffer.from(
        JSON.parse(opts.body).raw,
        'base64url',
      ).toString()
      assert.match(mime, /Resume.docx/)
      assert.match(mime, /To: hr@example.org/)
      return { id: 'fixture' }
    }
    return {
      messages: [
        {
          id: '1',
          snippet: 'Please remove me',
          payload: { headers: [{ name: 'From', value: 'hr@example.org' }] },
        },
      ],
    }
  }
  await assert.rejects(
    gmail.finish(url.searchParams, 'wrong', q, key, transport),
  )
  await gmail.finish(url.searchParams, sid, q, key, transport)
  await assert.rejects(gmail.finish(url.searchParams, sid, q, key, transport))
  assert.ok(!db[0].credentials.includes('supersecret'))
  const call = await gmail.client(q, key, transport)
  await gmail.send(call, {
    to: 'hr@example.org',
    subject: 'Test',
    text: 'Demo',
    buffer: Buffer.from('example'),
  })
  assert.equal(
    (await gmail.replies(call, '123', 'hr@example.org'))[0].status,
    'Opt-out',
  )
  assert.equal(count, 5)
})
test('reply monitor filters wrong sender and persists opt-out', async () => {
  const writes = []
  const q = async (sql, args) => writes.push({ sql, args })
  const call = async () => ({
    messages: ['otherhr@example.org', 'Jane <hr@example.org>'].map(
      (value, i) => ({
        id: String(i),
        snippet: 'Do not contact',
        payload: { headers: [{ name: 'From', value }] },
      }),
    ),
  })
  assert.equal((await gmail.replies(call, 'abc', 'hr@example.org')).length, 1)
  assert.equal(
    await require('../src/core/mail/monitor').sync(q, call, {
      recipient: 'hr@example.org',
      thread: 'abc',
      id: 2,
      parent: 'example',
    }),
    'Opt-out',
  )
  assert.match(writes[0].sql, /insert into suppressions/)
  assert.equal(writes[1].args[1], true)
})
