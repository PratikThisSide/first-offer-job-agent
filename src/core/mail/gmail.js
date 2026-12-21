const crypto = require('crypto'),
  { seal, open } = require('../services/backup')
const MailComposer = require('nodemailer/lib/mail-composer')
const redirect = 'http://127.0.0.1:4317/oauth/google'
const base = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const pending = new Map()
async function request(url, options) {
  const res = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error('Provider request failed')
  return res.json()
}
function begin(b, sid) {
  if (!b.client?.endsWith('.apps.googleusercontent.com') || !b.secret)
    throw Error('Invalid OAuth details')
  const state = crypto.randomBytes(32).toString('hex'),
    verifier = crypto.randomBytes(48).toString('base64url')
  pending.set(state, {
    expected: b.sender,
    sid,
    verifier,
    client_id: b.client,
    client_secret: b.secret,
  })
  setTimeout(() => pending.delete(state), 600000).unref()
  return (
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      state,
      ...(b.sender ? { login_hint: b.sender } : {}),
      client_id: b.client,
      redirect_uri: redirect,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      scope:
        'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly',
      code_challenge_method: 'S256',
      code_challenge: crypto
        .createHash('sha256')
        .update(verifier)
        .digest('base64url'),
    })
  )
}
const token = (params, transport = request) =>
  transport('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams(params),
  })
async function finish(params, sid, q, key, transport = request) {
  const state = params.get('state'),
    ctx = pending.get(state)
  if (!ctx || ctx.sid !== sid || !params.get('code'))
    throw Error('Invalid state')
  pending.delete(state)
  const { client_id, client_secret, verifier } = ctx
  const { refresh_token, access_token } = await token(
    {
      client_id,
      client_secret,
      grant_type: 'authorization_code',
      code_verifier: verifier,
      redirect_uri: redirect,
      code: params.get('code'),
    },
    transport,
  )
  if (!refresh_token) throw Error('No refresh token')
  const { emailAddress } = await transport(base + 'profile', {
    headers: { Authorization: 'Bearer ' + access_token },
  })
  if (ctx.expected && ctx.expected !== emailAddress.toLowerCase())
    throw Error('Wrong Gmail account')
  await q(
    'insert into mailbox(id,account,credentials,selected) select coalesce(max(id),0)+1,$1,$2,not exists(select 1 from mailbox where selected) from mailbox on conflict(account) do update set credentials=$2',
    [
      emailAddress,
      seal({ client_id, client_secret, refresh_token }, key).toString('base64'),
    ],
  )
}
async function client(q, key, transport = request, account) {
  const [row] = account
    ? await q('select * from mailbox where account=$1', [account])
    : await q('select * from mailbox where selected')
  const auth = open(Buffer.from(row.credentials, 'base64'), key)
  const { access_token } = await token(
    { ...auth, grant_type: 'refresh_token' },
    transport,
  )
  return (path, body) =>
    transport(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + access_token,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
}
async function send(call, { to, subject, text, buffer, messageId }) {
  const message = await new MailComposer({
    messageId,
    to,
    subject,
    text,
    attachments: [{ filename: 'Resume.docx', content: buffer }],
  })
    .compile()
    .build()
  return call('messages/send', { raw: message.toString('base64url') })
}
function classify(text) {
  if (/unsubscribe|do not contact|stop emailing|remove me/i.test(text))
    return 'Opt-out'
  if (/regret|not proceeding|unsuccessful|other candidates/i.test(text))
    return 'Rejected'
  if (/interview|schedule a call/i.test(text)) return 'Interview'
  if (/assessment|coding test/i.test(text)) return 'Assessment'
  return 'Reply'
}
async function replies(call, id, email) {
  const thread = await call(
    'threads/' +
      encodeURIComponent(id) +
      '?format=metadata&metadataHeaders=From&metadataHeaders=Subject',
  )
  return (thread.messages || [])
    .filter((m) =>
      m.payload.headers.some(
        (h) =>
          h.name.toLowerCase() === 'from' &&
          (h.value.match(/<([^>]+)>/)?.[1] || h.value).trim().toLowerCase() ===
            email.trim().toLowerCase(),
      ),
    )
    .map((m) => ({
      id: m.id,
      status: classify(
        [
          m.snippet,
          ...m.payload.headers
            .filter((h) => h.name.toLowerCase() === 'subject')
            .map((h) => h.value),
        ].join(' '),
      ),
    }))
}
module.exports = { begin, finish, client, send, replies, classify }
