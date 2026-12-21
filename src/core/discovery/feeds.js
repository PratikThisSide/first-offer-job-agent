const { job } = require('../matching/engine')
const hosts = {
  Greenhouse: 'https://boards-api.greenhouse.io/v1/boards/',
  Lever: 'https://api.lever.co/v0/postings/',
  Ashby: 'https://api.ashbyhq.com/posting-api/job-board/',
}
async function read({ provider, board }) {
  if (!Object.hasOwn(hosts, provider) || !/^[\w-]+$/.test(board))
    throw Error('Invalid source')
  const url =
    hosts[provider] +
    board +
    { Greenhouse: '/jobs?content=true', Lever: '?mode=json', Ashby: '' }[
      provider
    ]
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  const data = await res.json()
  return (data.jobs || data).map((x) => {
    const description = (
      x.content ||
      [
        x.descriptionPlain,
        ...(x.lists || []).map((y) => y.content),
        x.additionalPlain,
      ].join(' ')
    )
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replace(/<[^>]*>/g, ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&#39;', "'")
      .replaceAll('&quot;', '"')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      company:
        x.company_name ||
        {
          'interview-kickstart': 'Interview Kickstart',
          canonical: 'Canonical',
        }[board] ||
        board,
      title: x.title || x.text,
      url: x.absolute_url || x.hostedUrl || x.jobUrl,
      location:
        x.location?.name || x.location || x.categories?.location || 'Unknown',
      description,
      posted: x.publishedAt || x.first_published || '',
      type: x.employmentType || x.categories?.commitment,
      mode:
        x.workplaceType === 'remote' || x.isRemote === true
          ? 'Remote'
          : x.workplaceType === 'hybrid'
            ? 'Hybrid'
            : undefined,
      source: provider,
    }
  })
}
module.exports = { read, hosts }
