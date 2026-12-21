const { extract, normalize, senders } = require('./alert-parser'),
  { sites } = require('./boards'),
  gmail = require('../mail/gmail'),
  { match } = require('../matching/engine')
async function collect(
  q,
  key,
  { settings, interns, limit, active, ingest, client = gmail.client },
) {
  const [{ options }] = await q('select options from preferences')
  const selected = options.sites.filter((x) => Object.hasOwn(sites, x))
  const stats = { added: 0, skipped: 0, duplicates: 0, failed: 0 }
  if (!options.alerts || !selected.length) return stats
  const profile = settings.profiles[settings.active]
  const accounts = await q('select account from mailbox where selected')
  const reports = {}
  for (const site of selected) {
    if (!active()) break
    const report = (reports[site] = {
      messages: 0,
      found: 0,
      added: 0,
      partial: 0,
      errors: 0,
    })
    if (!accounts.length) {
      report.waiting = true
      continue
    }
    try {
      const call = await client(q, key)
      const query =
        'newer_than:7d {' +
        senders(site)
          .map((x) => 'from:' + x)
          .join(' ') +
        '}'
      let token
      for (let page = 0; page < 3 && active(); page++) {
        const batch = await call(
          'messages?maxResults=30&q=' +
            encodeURIComponent(query) +
            (token ? '&pageToken=' + encodeURIComponent(token) : ''),
        )
        for (const m of batch.messages || []) {
          if (!active()) break
          try {
            const cacheKey = require('crypto')
              .createHash('sha256')
              .update(accounts[0].account + '|' + m.id)
              .digest('hex')
            const [cached] = await q(
              'select cards from alert_cache where message=$1',
              [cacheKey],
            )
            const cards =
              cached?.cards ||
              extract(
                await call('messages/' + m.id + '?format=full'),
                [site],
                false,
              )
            if (!cached)
              await q(
                'insert into alert_cache(message,cards) values($1,$2) on conflict do nothing',
                [cacheKey, JSON.stringify(cards)],
              )
            report.messages++
            for (const card of cards) {
              if (!active() || card.site !== site) continue
              const j = normalize(card, profile)
              if (!j) {
                if (
                  match(
                    {
                      title: card.title,
                      description: '',
                      location: '',
                      mode: 'Unknown',
                      type: 'Unknown',
                      company: '',
                    },
                    profile,
                    settings.candidate,
                  ).why.some((x) =>
                    [
                      'Outside target roles',
                      'Experienced role level',
                      'Excluded title',
                    ].includes(x),
                  )
                )
                  continue
                report.partial++
                await q(
                  'insert into leads(site,title,url) values($1,$2,$3) on conflict do nothing',
                  [site, card.title, card.url],
                )
                continue
              }
              if (
                (interns && j.type !== 'Internship') ||
                match(j, profile, settings.candidate).why.length
              ) {
                stats.skipped++
                continue
              }
              report.found++
              if (stats.added >= limit) continue
              if (await ingest(j)) {
                stats.added++
                report.added++
              } else stats.duplicates++
            }
          } catch {
            report.errors++
          }
        }
        token = batch.nextPageToken
        if (!token) break
      }
    } catch {
      report.errors++
    }
    if (report.errors) stats.failed++
  }
  await q(
    "update preferences set options=jsonb_set(options,'{lastAlerts}',$1::jsonb)",
    [JSON.stringify({ at: new Date(), profile: settings.active, reports })],
  )
  await q("delete from alert_cache where created<now()-interval '9 days'")
  return stats
}
module.exports = { collect, extract }
