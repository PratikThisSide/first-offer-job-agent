// Untrusted document text becomes review suggestions only.
const tech = [
  'Java',
  'Python',
  'TypeScript',
  'JavaScript',
  'C#',
  'SQL',
  'React.js',
  'React',
  'Node.js',
  'Docker',
  'Git',
  'GitHub',
  'Spring Boot',
  'REST APIs',
  'JWT',
  'PostgreSQL',
  'MySQL',
  'Linux',
  'AWS',
  'EC2',
  'S3',
  'DynamoDB',
  'Redis',
  'pgvector',
  'RAG',
  'Postman',
  'Unit testing',
  'API testing',
  'OCI',
  'Power BI',
  'Excel',
  'HTML5',
  'CSS3',
  'Kubernetes',
  'Jenkins',
  'Terraform',
  'Django',
  'CI/CD',
]
function suggest(text) {
  const skills = tech.filter((t) =>
    new RegExp(
      '(?:^|[^a-z0-9])' + t.replace(/[.]/g, '\\.') + '(?=$|[^a-z0-9])',
      'i',
    ).test(text),
  )
  const facts = []
  let project = '',
    line = ''
  const finish = () => {
    if (line && project && line.length > 20 && line.length < 440)
      facts.push(project + ' — ' + line.trim())
    line = ''
  }
  for (let x of text.split(/\r?\n/)) {
    x = x.trim()
    const match = x
      .replace(/^[•●▪]\s*/, '')
      .match(
        /^([A-Z][\w& ()/+.–-]{2,75}?)(?=\s+(?:\||Status:|Enterprise Full-Stack|Full-Stack Web|Distributed Cloud|In Development|Completed|\(Design|\(In Development)|$)/,
      )
    const heading =
      match &&
      !/^\s*(?:[A-Z &]{4,}$|[A-Z][a-z]+(?:ed|ing)\s)/.test(x) &&
      !/[.,;]$/.test(x) &&
      (/(?:\||Status:|Development|Completed|Application|Simulation|Platform|Shortener|System|Design|Service)/.test(
        x,
      ) ||
        /^•\S/.test(x))
    if (heading) {
      finish()
      project =
        match[1] +
        (/simulation/i.test(x) && !/simulation/i.test(match[1])
          ? ' (virtual simulation)'
          : /design|architecture/i.test(x)
            ? ' (design)'
            : '')
    } else if (/^(?:[A-Z &]{4,}|-- \d+ of \d+ --)$/.test(x)) {
      finish()
      project = ''
    } else if (/^[•●▪–-]\s+/.test(x)) {
      finish()
      line = x.slice(1).trim()
    } else if (line && x) line += ' ' + x
  }
  finish()
  return { facts: [...new Set(facts)], skills }
}
module.exports = { suggest }
