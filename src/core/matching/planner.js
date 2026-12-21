// Deterministic local evidence ranking. Only rank text supplied by the verified bank.
const clusters = [
  [
    'devops',
    'sre',
    'linux',
    'aws',
    'ec2',
    'infrastructure',
    'deployment',
    'docker',
    'cloud',
    'containers',
    'kubernetes',
    'platform',
    'distributed',
  ],
  [
    'backend',
    'api',
    'apis',
    'rest',
    'java',
    'spring',
    'node',
    'microservices',
    'server',
    'django',
    'postgresql',
    'database',
    'sql',
  ],
  [
    'frontend',
    'interface',
    'react',
    'typescript',
    'javascript',
    'css',
    'html',
    'web',
  ],
  [
    'qa',
    'testing',
    'test',
    'tests',
    'unit',
    'validation',
    'automation',
    'quality',
    'debugging',
  ],
  [
    'ai',
    'retrieval',
    'llm',
    'rag',
    'semantic',
    'vector',
    'pgvector',
    'machine',
  ],
  [
    'documentation',
    'specifications',
    'architecture',
    'design',
    'technical',
    'writing',
  ],
]
const ignore = new Set(
  'a in at it to as is on or an of how the and for our all one with from using that are will your this you have they work team role their which company who software application engineer looking intern'.split(
    ' ',
  ),
)
function tokens(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/full[ -]?stack/g, 'frontend backend')
      .replace(/back-end/g, 'backend')
      .replace(/front-end/g, 'frontend')
      .match(/[a-z][a-z0-9+#]+/g)
      ?.filter((x) => !ignore.has(x)) || [],
  )
}
function plan(j, { facts, skills }) {
  const title = tokens(j.title),
    body = tokens(j.description)
  const context = clusters
    .filter((group) => group.some((x) => title.has(x)))
    .flat()
  const rank = (text) =>
    [...tokens(text)].reduce(
      (total, w) =>
        total +
        (title.has(w) ? 10 : 0) +
        (body.has(w) ? 3 : 0) +
        (context.includes(w) ? 2 : 0),
      0,
    )
  const lines = facts
    .map((x) => ({ ...x, score: rank(x.line) }))
    .sort((a, b) => b.score - a.score)
  const selected = []
  for (const row of lines) {
    if (!row.score && selected.length >= 2) break
    const words = tokens(row.line)
    if (
      selected.some((x) => {
        const seen = tokens(x.line)
        const common = [...words].filter((w) => seen.has(w)).length
        return common > 3 && common / Math.min(words.size, seen.size) > 0.8
      })
    )
      continue
    selected.push(row)
    if (selected.length === 6) break
  }
  const relevant = skills
    .map((skill) => ({ skill, score: rank(skill) }))
    .sort((a, b) => b.score - a.score)
    .filter((x, i) => x.score || i < 6)
    .slice(0, 14)
    .map((x) => x.skill)
  return { selected, relevant }
}
module.exports = { plan }
