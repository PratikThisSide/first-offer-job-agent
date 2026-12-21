const { sites } = require('./boards'),
  { parse } = require('parse5')
const { job } = require('../matching/engine')
const senders = (site) =>
  site === 'Naukri'
    ? ['naukri.com', 'naukrimail.com']
    : site === 'Indeed'
      ? ['indeed.com', 'indeedmail.com', 'indeed.co.in']
      : [sites[site]]
const belongs = (host, domain) => host === domain || host.endsWith('.' + domain)
function link(raw, site) {
  try {
    const u = new URL(raw)
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !belongs(u.hostname, sites[site])
    )
      return
    if (
      !/job|internship|position|vacancy|viewjob|\/rc\/clk|\/pagead\/clk/i.test(
        u.pathname,
      ) ||
      /unsubscribe|settings|preferences|job-alert/i.test(u.pathname)
    )
      return
    const id = u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)(?:\/|$)/)?.[1]
    if (site === 'LinkedIn' && id)
      return 'https://www.linkedin.com/jobs/view/' + id + '/'
    const jk = u.searchParams.get('jk') || u.searchParams.get('vjk')
    if (site === 'Indeed' && jk && /^[a-z0-9]+$/i.test(jk))
      return 'https://in.indeed.com/viewjob?jk=' + jk
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|trk$|trackingId$|refId$)/i.test(k)) u.searchParams.delete(k)
    u.hash = ''
    return u.href
  } catch {}
}
const clean = (s) => s.replace(/\s+/g, ' ').trim()
const valid = (s) =>
  s.length >= 5 &&
  s.length < 160 &&
  !/unsubscribe|manage |privacy|sign in|view all|preferences|settings|download|alerts|^apply\b|^view (job|details)|^https?:/i.test(
    s,
  )
function htmlCards(html, site) {
  const out = []
  function walk(n, depth = 0) {
    if (
      depth > 60 ||
      ['style', 'script', 'head', 'svg', 'noscript'].includes(n.tagName)
    )
      return { text: '', anchors: [] }
    let text = n.value || '',
      anchors = []
    for (const c of n.childNodes || []) {
      const part = walk(c, depth + 1)
      text += part.text
      anchors.push(...part.anchors)
    }
    if (n.tagName === 'a') {
      const url = link(n.attrs.find((a) => a.name === 'href')?.value, site)
      const title = clean(text)
      if (url && valid(title)) {
        const card = { title, url, text: title }
        anchors.push(card)
        out.push(card)
        text = '\n' + title + '\n'
      }
    }
    if (/^(div|tr|td|table|li|section|p|article|br|h\d|a)$/.test(n.tagName)) {
      text = '\n' + text + '\n'
      if (anchors.length === 1 && text.length < 1800) anchors[0].text = text
    }
    return { text, anchors }
  }
  walk(parse(html))
  return out
}
function extract(msg, selected, freshers = true) {
  const payload = msg.payload
  const from =
    payload.headers?.find((h) => h.name.toLowerCase() === 'from')?.value || ''
  const host =
    (from.match(/<([^>]+)>/)?.[1] || from).trim().toLowerCase().split('@')[1] ||
    ''
  const site = selected.find(
    (s) => Object.hasOwn(sites, s) && senders(s).some((d) => belongs(host, d)),
  )
  if (!site) return []
  const result = new Map()
  function part(p) {
    const cards = []
    if (!p.filename && p.body?.data?.length < 2000000) {
      const text = Buffer.from(p.body.data, 'base64url').toString()
      if (p.mimeType === 'text/html') cards.push(...htmlCards(text, site))
      if (p.mimeType === 'text/plain')
        for (const block of text.split(/\r?\n\s*\r?\n/)) {
          const url = link(block.match(/https:\/\/[^\s<>]+/)?.[0], site)
          const title = clean(block.split('\n')[0]).replace(/^title:\s*/i, '')
          if (url && valid(title))
            cards.push({
              url,
              title,
              text: block.replace(/https:\/\/\S+/g, ''),
            })
        }
    }
    for (const card of cards)
      if (
        !result.has(card.url) ||
        result.get(card.url).text.length < card.text.length
      )
        result.set(card.url, { site, ...card, text: card.text.slice(0, 1800) })
    for (const c of p.parts || []) part(c)
  }
  part(payload)
  return [...result.values()].filter(
    (x) =>
      !freshers ||
      !/\b(senior|principal|sr|manager|director)\b|engineer ii/i.test(x.title),
  )
}
function normalize(card, profile) {
  const { site, url } = card
  let title = card.title
  const lines = card.text
    .split(/\n|\s+[·•|]\s+/)
    .map(clean)
    .filter(Boolean)
  const rest = lines
    .slice(Math.max(0, lines.indexOf(title) + 1))
    .filter((x) => !/^https?:|^(apply|view job|easy apply|promoted)\b/i.test(x))
  const field = (k) =>
    rest
      .find((x) => new RegExp('^(' + k + ')\\s*[:\\-]', 'i').test(x))
      ?.replace(/^[^:-]+[:-]\s*/, '')
  const at = title.match(/^(.+?)\s+at\s+(.+)$/i)
  if (at) title = at[1]
  const cities = [
    'pune',
    'hyderabad',
    'noida',
    'delhi',
    'gurugram',
    'gurgaon',
    'mumbai',
    'chennai',
    'kolkata',
    'bengaluru',
    'bangalore',
    'india',
    'remote',
    'work from home',
    ...profile.locations
      .toLowerCase()
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  ]
  const city = (x) => cities.some((c) => x.toLowerCase().includes(c))
  let location =
    field('location|city') ||
    rest.find(
      (x) =>
        x.length < 100 &&
        city(x) &&
        !/^(company|employer|skills|experience):/i.test(x),
    )
  let company = field('company|employer') || at?.[2] || rest[0]
  if (
    !company ||
    !location ||
    company === location ||
    company.length > 100 ||
    /^(salary|location|experience|skills|stipend)\b|₹|\d+\s*(?:yrs|years)/i.test(
      company,
    )
  )
    return
  const description = lines.join(' · ')
  const mode = /\bhybrid\b/i.test(description)
    ? 'Hybrid'
    : /\b(remote|work from home|wfh)\b/i.test(description)
      ? 'Remote'
      : /\bon[- ]?site\b/i.test(description)
        ? 'Office'
        : ''
  const years = description.match(
    /\b(\d{1,2})\+?\s*(?:[-–]\s*\d+)?\s*(?:years?|yrs?)\b/i,
  )?.[1]
  const monthly = description.match(
    /(?:₹|INR)\s*([\d,]+)\s*(?:\/\s*month|per month|p\.m\.)/i,
  )
  const annual = description.match(/(?:₹|INR)?\s*(\d+(?:\.\d+)?)\s*LPA\b/i)
  const internship =
    /\bintern(ship)?\b/i.test(title) || /\/internship\//i.test(url)
  const pay = internship
    ? monthly
      ? Number(monthly[1].replaceAll(',', ''))
      : 0
    : annual
      ? Number(annual[1]) * 100000
      : 0
  return {
    ...job({
      title,
      company,
      location,
      mode,
      type: internship ? 'Internship' : '',
      years,
      pay,
      description,
      source: site,
      url,
    }),
    alert: true,
  }
}
module.exports = { extract, normalize, senders }
