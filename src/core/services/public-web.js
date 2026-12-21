const dns = require('node:dns/promises'),
  https = require('node:https'),
  ip = require('ipaddr.js'),
  { parse } = require('parse5')
const check = (x, m) => {
  if (!x) throw Error(m)
}
function publicUrl(raw) {
  const u = new URL(raw)
  check(
    u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.hash &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname),
    'Use an exact public HTTPS URL',
  )
  return u
}
async function web(raw, opts = {}) {
  const u = publicUrl(raw)
  const addresses = await dns.resolve4(u.hostname)
  check(
    addresses.length &&
      addresses.every((a) => ip.parse(a).range() === 'unicast'),
    'Nonpublic host',
  )
  if (opts.guard) check(await opts.guard(), 'Dispatch stopped')
  return new Promise((resolve, reject) => {
    const req = https.request(
      u,
      {
        method: opts.body ? 'POST' : 'GET',
        agent: false,
        family: 4,
        lookup: (_, __, cb) => cb(null, addresses[0], 4),
        signal: AbortSignal.timeout(18000),
        headers: { Accept: 'text/html', ...opts.headers },
      },
      (res) => {
        const chunks = []
        let length = 0
        res.on('error', reject)
        res.on('data', (chunk) => {
          length += chunk.length
          if (length > 2000000) res.destroy(Error('Page too large'))
          else chunks.push(chunk)
        })
        res.on('end', () => {
          if (
            res.statusCode < 200 ||
            res.statusCode >= 300 ||
            !/^text\/html/i.test(res.headers['content-type'] || '')
          )
            return reject(Error('Page blocked, redirected or unsupported'))
          resolve({
            html: Buffer.concat(chunks).toString(),
            cookies: (res.headers['set-cookie'] || [])
              .map((x) => x.split(';')[0])
              .join('; '),
          })
        })
      },
    )
    req.on('error', reject)
    req.end(opts.body)
  })
}
function blocks(html) {
  const out = []
  function walk(n, depth) {
    if (
      depth > 80 ||
      ['script', 'style', 'template', 'noscript', 'svg'].includes(n.tagName) ||
      n.attrs?.some((x) => x.name === 'hidden')
    )
      return ''
    if (n.nodeName === '#text') return n.value
    const t = (n.childNodes || [])
      .map((x) => walk(x, depth + 1))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (
      [
        'li',
        'p',
        'tr',
        'article',
        'div',
        'address',
        'section',
        'h1',
        'h2',
        'main',
      ].includes(n.tagName) &&
      t.length < 550
    )
      out.push(t)
    return t
  }
  walk(parse(html), 0)
  return [...new Set(out)]
}
async function verify(contact, domain, fetcher = web, mx = dns.resolveMx) {
  const host = publicUrl(contact.source).hostname
  check(
    /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) &&
      (host === domain || host.endsWith('.' + domain)) &&
      contact.email.split('@')[1] === domain,
    'Source and email must match approved corporate domain',
  )
  const addresses = await mx(domain)
  check(
    addresses.some((a) => a.exchange && a.exchange !== '.'),
    'Missing mail exchange',
  )
  const rows = blocks((await fetcher(contact.source)).html)
  const name = contact.name.toLowerCase()
  check(
    name.split(/\s+/).length >= 2 &&
      rows.some((row) => {
        const t = row.toLowerCase(),
          emails = t.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/g) || []
        return (
          t.includes(name) &&
          emails.length === 1 &&
          emails[0] === contact.email &&
          /\b(recruiter|recruiting|recruitment|talent acquisition|hr|human resources|engineering manager)\b/.test(
            t,
          ) &&
          !/(no unsolicited|no cold|do not contact)/.test(t)
        )
      }),
    'Cannot confirm name, role and email together on source',
  )
  return { domain, checked: new Date().toISOString(), source: contact.source }
}
module.exports = { verify, publicUrl, web, blocks, check }
