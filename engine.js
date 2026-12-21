const list = (s) =>
  String(s || '')
    .toLowerCase()
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const defaults = {
  roles:
    'devops|sre|site reliability,cloud,java|spring boot,full stack|fullstack,aws support,platform|kubernetes,software|sde|engineering intern,qa|test automation,rpa',
  locations: 'Pune,Hyderabad,Delhi,Noida,Gurgaon,Gurugram,Remote India',
  modes: 'Remote,Hybrid,Office,Unknown,Flexible,Hub',
  types: 'Internship,Full-time,Trainee,Apprentice,Unknown',
  exclude:
    'senior,staff engineer,principal,manager,lead engineer,sales,marketing',
  companies: '',
  blocked: '',
  required: '',
  preferred:
    'Java,AWS,Docker,Kubernetes,Spring Boot,SQL,Linux,Python,Terraform,Git,CI/CD,Azure,React',
  threshold: 85,
  unpaid: false,
  undisclosed: true,
  minAnnual: 0,
  minMonthly: 0,
  roleWeight: 30,
  locationWeight: 20,
  skillsWeight: 30,
  experienceWeight: 20,
}
const initial = {
  active: 'First job',
  profiles: { 'First job': defaults },
  candidate: {
    name: '',
    contact: '',
    degree: 'B.Tech Computer Science and Engineering • Cloud Computing',
    year: 2027,
    years: 0,
    skills: '',
    evidence: '',
    verified: false,
  },
  state: 'Stopped',
  minutes: 120,
  applications: 30,
  emails: 20,
  applicationPolicy: 'Approval required',
  emailPolicy: 'Approval required',
}
function bank(c) {
  const rows = (c.library || []).filter((x) => x.approved)
  const skills = [
    ...new Set(
      [c.skills, ...rows.map((x) => x.skills)]
        .flatMap((s) => (s || '').split(','))
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ]
  const facts = new Map()
  for (const r of [{ file: 'Profile', facts: c.evidence }, ...rows]) {
    for (const line of (r.facts || '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)) {
      const k = norm(line)
      if (!facts.has(k)) facts.set(k, { line, sources: [] })
      facts.get(k).sources.push(r.file)
    }
  }
  return { skills, facts: [...facts.values()] }
}
function contains(text, term) {
  const escaped = term.replace(/[.*+?^$()|[\]\\]/g, (x) => '\\' + x)
  return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])', 'i').test(
    text,
  )
}
function match(j, p, c) {
  const t = j.title.toLowerCase(),
    l = j.location.toLowerCase(),
    d = (t + ' ' + j.description).toLowerCase()
  const why = [],
    review = [],
    check = (ok, msg) => {
      if (!ok) why.push(msg)
    }
  const roles = list(p.roles),
    rank = roles.findIndex((r) =>
      r.split('|').some((k) => contains(t, k.trim())),
    )
  check(rank >= 0 || !roles.length, 'Outside target roles')
  if (c.years === 0)
    check(
      !/\b(?:engineer|developer|sde|sre|analyst)\s*[-–]?\s*(?:ii|iii|iv|v|[2-9])\b|\bsr\.?\s|\b(?:architect|director|head of)\b/.test(
        t,
      ),
      'Experienced role level',
    )
  check(!list(p.exclude).some((x) => t.includes(x)), 'Excluded title')
  const loc =
    !list(p.locations).length ||
    list(p.locations).some((x) =>
      x === 'remote india'
        ? j.mode === 'Remote' && /\bindia\b/.test(l)
        : l.includes(x),
    )
  check(loc, 'Location outside search')
  check(list(p.modes).includes(j.mode.toLowerCase()), 'Work mode')
  check(list(p.types).includes(j.type.toLowerCase()), 'Employment type')
  check(
    !list(p.blocked).includes(j.company.toLowerCase()) &&
      (!list(p.companies).length ||
        list(p.companies).includes(j.company.toLowerCase())),
    'Company filter',
  )
  check(p.unpaid || !/\bunpaid\b/.test(d), 'Unpaid')
  check(
    j.pay
      ? j.pay >= (j.type === 'Internship' ? p.minMonthly : p.minAnnual)
      : p.undisclosed,
    'Pay filter',
  )
  const years = [
    ...d.matchAll(
      /\b(\d{1,2})\s*(?:[-–]|to)?\s*(?:\d+)?\+?\s*(?:years?|yrs?)\b(?:\s+of)?(?:\s+\w+){0,3}\s+experience/g,
    ),
  ]
  const ranges = [
    ...d.matchAll(
      /(?:\bexperience\s*[:–-]?\s*|\bminimum\s+(?:of\s+)?|\bat least\s+)(\d{1,2})\s*(?:(?:[-–—]|to)\s*\d+)?\+?\s*(?:years?|yrs?)\b|\b(\d{1,2})\s*(?:(?:[-–—]|to)\s*\d+)?\+?\s*(?:years?|yrs?)\s+(?:in|working|developing|building)\b/g,
    ),
  ]
  const minimums = [...years, ...ranges].map((x) => Number(x[1] ?? x[2]))
  if (j.years != null) minimums.push(j.years)
  const exp = minimums.length
    ? Math.max(...minimums)
    : /fresher|no experience|zero experience/.test(d)
      ? 0
      : null
  if (j.alert) review.push('Email alert • verify the complete employer listing')
  if (exp == null) review.push('Check experience')
  else check(exp <= c.years, 'Requires ' + exp + ' years')
  const batches = d.match(
    /(?:class of|batch of|graduation year)[: ]+((?:20\d\d[ ,/andor]*)+)/,
  )
  if (batches) check(batches[1].includes(String(c.year)), 'Graduation year')
  if (j.mode === 'Unknown') review.push('Confirm work mode')
  if (!c.verified) review.push('Verify résumé')
  if (/travel internationally/.test(d))
    review.push('Check international travel availability')
  if (/django/.test(d) && !/django|drf/i.test(bank(c).skills.join(' ')))
    review.push('Confirm Django or DRF exposure')
  if (/academic (record|results)|high-performing student/.test(d))
    review.push('Check academic requirements')
  const skills = c.verified ? list(bank(c).skills.join(',')) : [],
    wanted = [
      ...new Set([...list(p.preferred), ...skills, ...list(p.required)]),
    ].filter((x) => contains(d, x))
  const hits = wanted.filter((x) => skills.includes(x)),
    missing = wanted.filter((x) => !skills.includes(x))
  check(
    list(p.required).every((x) => contains(d, x) && skills.includes(x)),
    'Required skill missing',
  )
  const score = Math.round(
    (100 *
      (p.roleWeight * (rank < 0 ? 0 : 1 - rank * 0.025) +
        p.locationWeight * Number(loc) +
        (p.skillsWeight * hits.length) / Math.max(1, wanted.length) +
        p.experienceWeight * Number(exp != null && exp <= c.years))) /
      Math.max(
        1,
        p.roleWeight + p.locationWeight + p.skillsWeight + p.experienceWeight,
      ),
  )
  return {
    score,
    why,
    review,
    hits,
    missing,
    exp,
    target: !j.alert && !why.length && score >= p.threshold,
  }
}
function job(raw) {
  const s = (k) => String(raw[k] || '').trim()
  const company = s('company'),
    title = s('title'),
    location = s('location'),
    description = s('description')
  const url = new URL(s('url'))
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !company ||
    !title ||
    !location ||
    !description
  )
    throw Error('Invalid listing')
  if (!url.hash.startsWith('#/')) url.hash = ''
  for (const k of [...url.searchParams.keys()])
    if (/^utm_|^gh_src$|^ref$/.test(k)) url.searchParams.delete(k)
  const t = (title + ' ' + s('type')).toLowerCase(),
    l = (location + ' ' + s('mode')).toLowerCase()
  const mode =
    s('mode') ||
    (/hybrid/.test(l)
      ? 'Hybrid'
      : /\bremote\b|home based/.test(l)
        ? 'Remote'
        : /on[- ]?site|office/.test(l)
          ? 'Office'
          : 'Unknown')
  const type =
    s('type') &&
    [
      'Internship',
      'Full-time',
      'Part-time',
      'Contract',
      'Apprentice',
      'Trainee',
      'Freelance',
      'Temporary',
    ].includes(s('type'))
      ? s('type')
      : /\bintern(?:ship)?\b/.test(t)
        ? 'Internship'
        : /trainee/.test(t)
          ? 'Trainee'
          : /apprentice/.test(t)
            ? 'Apprentice'
            : /full[- ]?time/.test(t)
              ? 'Full-time'
              : /contract/.test(t)
                ? 'Contract'
                : 'Unknown'
  return {
    title,
    company,
    location,
    description,
    mode,
    type,
    url: url.href,
    key: [company, title, location].map(norm).join('|'),
    years: raw.years == null || raw.years === '' ? null : Number(raw.years),
    pay: Number(raw.pay) || 0,
    posted: s('posted'),
    source: s('source') || url.hostname,
  }
}
function documents(j, c) {
  if (!c.verified || !c.name || !c.contact || !bank(c).facts.length)
    throw Error('Verify evidence first')
  const { selected, relevant } = require('./planner').plan(j, bank(c))
  const evidence = selected.map((x) => x.line)
  const resume = [
    c.name,
    c.contact,
    'Target role • ' + j.title + ' at ' + j.company,
    'Education',
    c.degree + ' • ' + c.year,
    'Skills',
    relevant.join(', '),
    'Projects and qualifications',
    ...evidence,
  ]
  const email =
    'Hello ' +
    j.company +
    ' hiring team,\n\nI’m interested in the ' +
    j.title +
    ' position. My relevant background includes the following work.\n\n' +
    evidence.slice(0, 2).join('\n') +
    '\n\nCould you let me know whether you are considering ' +
    c.year +
    ' graduates for this opening?\n' +
    j.url +
    '\n\nThank you,\n' +
    c.name +
    '\n' +
    c.contact
  return {
    resume,
    email,
    selected,
    cover:
      'Dear hiring team,\n\nI am applying for the ' +
      j.title +
      ' role at ' +
      j.company +
      '. My academic background is ' +
      c.degree +
      ' (' +
      c.year +
      ').\n\n' +
      evidence.slice(0, 3).join('\n') +
      '\n\nI would welcome the opportunity to discuss this work with your team.\n\n' +
      c.name +
      '\n' +
      c.contact,
  }
}
module.exports = { job, match, initial, documents, norm }
