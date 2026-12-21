import { Search } from './Search'
import { Breakdown } from './charts'
import { icons, Art, Pulse, Studio } from './studio'
import { suggest } from './suggest'
import { interpret } from './commands'
import React, { useState as use, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
const pages = [
  'Overview',
  'Vacancies',
  'Applications',
  'Documents',
  'Candidate',
  'Search profiles',
  'Sources',
  'Automation',
  'Outreach',
  'Activity',
  'Inbox',
  'Queue',
]
const labels = {
  answers:
    'Reusable answers • one Question => Answer per line. Leave unknown answers blank.',
  autoDraft:
    'Automatically prepare first drafts for new in-scope jobs after verification',
  facts: 'Reusable facts • one line per fact, include the project name',
  approved: 'Approve this source’s reusable facts and skills',
  roles: 'Role groups in priority order • | separates aliases',
  locations: 'Locations',
  exclude: 'Excluded title phrases',
  companies: 'Only these companies',
  blocked: 'Blocked companies',
  required: 'Required verified skills',
  preferred: 'Skills to compare',
  evidence:
    'Additional project or certification facts • one complete statement per line',
  verified: 'I verified every detail above',
  pay: 'Advertised INR • monthly internship or annual job',
  years: 'Experience in years',
  minutes: 'Scan interval in minutes',
  undisclosed: 'Allow undisclosed pay',
  unpaid: 'Allow unpaid roles',
  applications: 'Daily application limit',
  emails: 'Daily email limit',
  types: 'Employment types',
  modes: 'Work modes',
  threshold: 'Target score (%)',
}
const title = (k) =>
  labels[k] ||
  k.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase())
const date = (x) =>
  new Date(x).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const form = (e) => {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget))
}
async function api(a, b = {}) {
  const r = await fetch('/' + a, {
    method: 'POST',
    headers: { 'X-Local': '1' },
    body: JSON.stringify(b),
  })
  if (r.status === 401) return null
  if (r.ok && a === 'download') return r.blob()
  const v = await r.json()
  if (!r.ok) throw Error(v.error)
  return v
}
function Fields({ obj, change }) {
  return Object.entries(obj).map(([k, v]) => {
    const props = {
      value: v,
      onChange: (e) =>
        change(
          k,
          typeof v === 'boolean'
            ? e.target.checked
            : typeof v === 'number'
              ? Number(e.target.value)
              : e.target.value,
        ),
    }
    return (
      <label key={k}>
        {title(k)}
        {typeof v === 'boolean' ? (
          <input type="checkbox" checked={v} onChange={props.onChange} />
        ) : k.endsWith('Policy') ? (
          <select {...props}>
            {['Approval required', 'Autonomous', 'Exceptions only'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : ['roles', 'evidence', 'preferred', 'facts', 'answers'].includes(
            k,
          ) ? (
          <textarea
            rows={['facts', 'evidence'].includes(k) ? 9 : 3}
            {...props}
          />
        ) : (
          <input type={typeof v === 'number' ? 'number' : 'text'} {...props} />
        )}
      </label>
    )
  })
}
function EvidencePicker({ row, update }) {
  const options = suggest(row.text)
  return (
    <details>
      <summary>
        Choose extracted evidence · {options.facts.length} statements
      </summary>
      <p>
        Check the source first. Selecting a suggestion adds it to the editable
        review list.
      </p>
      {options.skills.map((skill) => (
        <button
          key={skill}
          disabled={row.skills
            .toLowerCase()
            .split(',')
            .map((x) => x.trim())
            .includes(skill.toLowerCase())}
          onClick={() =>
            update('skills', [row.skills, skill].filter(Boolean).join(', '))
          }
        >
          + {skill}
        </button>
      ))}
      {options.facts.map((fact) => (
        <p key={fact}>
          <button
            disabled={row.facts.includes(fact)}
            onClick={() =>
              update('facts', [row.facts, fact].filter(Boolean).join('\\n'))
            }
          >
            Add
          </button>
          {fact}
        </p>
      ))}
    </details>
  )
}
function App() {
  const [command, type] = use(''),
    intent = interpret(command)
  const [preview, show] = use()
  const [data, set] = use(),
    [page, go] = use('Overview'),
    [msg, say] = use(''),
    [s, edit] = use(),
    [query, search] = use(''),
    [filter, choose] = use('In scope'),
    [sort, order] = use('Score'),
    [busy, wait] = use(false)
  async function refresh(reset = false) {
    const x = await api('state')
    set(x)
    if (reset || !s) edit(x?.s)
  }
  useEffect(() => {
    refresh(true).catch((e) => say(e.message))
  }, [])
  useEffect(() => {
    if (!s) return
    const i = setInterval(() => refresh().catch(() => say('Offline')), 10000)
    return () => clearInterval(i)
  }, [s])
  async function run(a, b = {}) {
    try {
      if (a === 'scan') wait(true)
      const result = await api(a, b)
      say(result?.message || '')
      await refresh(['settings', 'login', 'control', 'logout'].includes(a))
    } catch (e) {
      say(e.message)
    } finally {
      wait(false)
    }
  }
  if (!data || !s)
    return (
      <main className="login">
        <div className="sky">
          <Art />
        </div>
        <h1>First offer</h1>
        <p>Local workspace · Sign in with the key in vault/login</p>
        <form onSubmit={(e) => run('login', form(e))}>
          <input
            aria-label="Access key"
            type="password"
            name="password"
            required
          />
          <button>Sign in</button>
        </form>
        {msg}
      </main>
    )
  const { jobs, docs, sources, events, applications, stages } = data
  const active = s.active,
    p = s.profiles[active],
    c = s.candidate
  const save = (x = s) => run('settings', { s: x, revision: data.revision })
  const filtered = jobs
    .filter(
      (j) =>
        (filter === 'All' ||
          (filter === 'In scope'
            ? !j.why.length
            : filter === 'Target'
              ? j.target
              : filter === 'Excluded'
                ? j.why.length
                : j.stage === filter)) &&
        JSON.stringify(j.data).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Score'
        ? b.score - a.score
        : sort === 'Pay'
          ? b.data.pay - a.data.pay
          : b.id - a.id,
    )
  function listing(j) {
    const d = j.data
    return (
      <details key={j.id}>
        <summary>
          <b className="score">
            {data.s.candidate.verified ? j.score + '%' : 'Pending'}
          </b>
          <span>
            <strong>{d.title}</strong>
            <small>
              {[d.company, d.location, d.mode, d.type]
                .filter((x) => x && x !== 'Unknown')
                .join(' · ')}
            </small>
          </span>
          <em>{j.stage}</em>
        </summary>
        <p>
          {d.source} · {d.posted || 'Date unknown'} ·{' '}
          {d.pay ? '₹' + d.pay : 'Pay unconfirmed'} · {j.exp ?? '?'} years
        </p>
        <p>
          {[...j.why, ...j.review].join(' • ') ||
            'Review all employer requirements before applying.'}
        </p>
        <p>
          Verified matches — {j.hits.join(', ') || 'None'}
          <br />
          Other terms — {j.missing.join(', ') || 'None'}
        </p>
        <p className="desc">{d.description}</p>
        <details>
          <summary>
            Application questions · {j.answers.filter((x) => !x.answer).length}{' '}
            unresolved
          </summary>
          <form onSubmit={(e) => run('questions', { ...form(e), id: j.id })}>
            <label>
              Paste question labels only, one per line. Never enter passwords or
              codes.
              <textarea
                rows="4"
                name="questions"
                defaultValue={j.questions || ''}
              />
            </label>
            <button>Save and check</button>
          </form>
          {j.answers.map((x, i) => (
            <p key={i}>
              <strong>{x.question}</strong>
              <br />
              {x.answer || x.status}
            </p>
          ))}
        </details>
        <a href={d.url} target="_blank" rel="noreferrer">
          View original ↗
        </a>
        <button
          disabled={!j.target || !data.s.candidate.verified}
          onClick={() => run('enqueue', { job: j.id, kind: 'apply' })}
        >
          Rehearse auto-apply
        </button>
        <button
          disabled={!!j.why.length}
          onClick={() => run('prepare', { id: j.id })}
        >
          Prepare documents
        </button>
        <select
          aria-label="Application stage"
          value={j.stage}
          onChange={(e) => {
            const value = e.target.value
            const confirm =
              value === 'Submitted'
                ? prompt(
                    'Record only an actual submission. Paste your receipt or reference.',
                  )
                : ''
            if (value !== 'Submitted' || confirm)
              run('stage', { value, confirm, id: j.id })
          }}
        >
          {stages.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </details>
    )
  }
  const metrics = {
    'Saved vacancies': jobs.length,
    'In scope': jobs.filter((j) => !j.why.length).length,
    'At target': jobs.filter((j) => j.target).length,
    Submitted: applications.length,
    Interview: jobs.filter((j) => j.stage === 'Interview').length,
    Offers: jobs.filter((j) => j.stage === 'Offer').length,
  }
  return (
    <div className="layout">
      <aside>
        <h2>
          <b className="mark">✦</b> First offer
        </h2>
        <small>PERSONAL JOB DESK</small>
        {pages.map((x) => (
          <button
            key={x}
            className={x === page ? 'active' : ''}
            onClick={() => {
              go(x)
              say('')
            }}
          >
            {React.createElement(icons[pages.indexOf(x)], { size: 18 })} {x}
          </button>
        ))}
        <button onClick={() => run('logout')}>Sign out</button>
      </aside>
      <main key={page}>
        <header>
          <span className="safety">
            {data.channels.length
              ? '● LIVE · ' + data.channels.join(' + ')
              : '◉ Rehearsal only'}
          </span>
          <span>
            {data.s.active} / {data.s.profiles[data.s.active].threshold}% target
          </span>
          <em>● {busy || data.busy ? 'Scanning' : data.s.state}</em>
        </header>
        <h1>{page}</h1>
        {msg && <p role="status">{msg}</p>}
        {page === 'Activity' && <Breakdown data={data} />}
        <Studio {...{ page, data, run, form, api, say }} />
        {page === 'Overview' && (
          <>
            <div className="metrics">
              {Object.entries(metrics).map(([k, v], i) => (
                <section key={k}>
                  {React.createElement(icons[[1, 5, 6, 8, 10, 11][i]], {
                    size: 20,
                  })}
                  {k}
                  <h2>{v}</h2>
                </section>
              ))}
            </div>
            <Pulse data={data} />
            <section className="hero">
              <Art />
              <small>YOUR NEXT STEP</small>
              <h2>
                {!c.verified
                  ? 'Start with your résumé'
                  : !sources.some((x) => x.enabled)
                    ? 'Choose a job board'
                    : 'Review your next opportunity'}
              </h2>
              <p>
                Search rankings use verified skills. Check graduation dates,
                availability and mandatory requirements before applying.
              </p>
              <button
                onClick={() =>
                  go(
                    !c.verified
                      ? 'Candidate'
                      : !sources.some((x) => x.enabled)
                        ? 'Sources'
                        : 'Vacancies',
                  )
                }
              >
                Continue →
              </button>{' '}
              <button onClick={() => go('Vacancies')}>Add a vacancy</button>
            </section>
            <h2>Best in scope</h2>
            {jobs
              .filter((j) => !j.why.length)
              .sort((a, b) => b.score - a.score)
              .slice(0, 5)
              .map(listing)}
          </>
        )}
        {page === 'Vacancies' && (
          <>
            <details>
              <summary>＋ Add a listing manually</summary>
              <form onSubmit={(e) => run('import', form(e))}>
                {[
                  'title',
                  'company',
                  'location',
                  'url',
                  'years',
                  'pay',
                  'mode',
                  'type',
                  'posted',
                ].map((k) => (
                  <label key={k}>
                    {title(k)}
                    <input
                      name={k}
                      required={[
                        'title',
                        'company',
                        'location',
                        'url',
                      ].includes(k)}
                      type={
                        ['years', 'pay'].includes(k)
                          ? 'number'
                          : k === 'url'
                            ? 'url'
                            : 'text'
                      }
                    />
                  </label>
                ))}
                <label>
                  Description
                  <textarea name="description" required />
                </label>
                <button>Save vacancy</button>
              </form>
            </details>
            <input
              placeholder="Search titles, companies or skills"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select value={filter} onChange={(e) => choose(e.target.value)}>
              {['In scope', 'All', 'Target', 'Excluded', ...stages].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select value={sort} onChange={(e) => order(e.target.value)}>
              <option>Score</option>
              <option>Newest</option>
              <option>Pay</option>
            </select>
            <p>
              {!data.s.candidate.verified &&
                'Verify candidate details to see match scores. '}
              {filtered.length} results · {jobs.length} saved
            </p>
            {filtered.map(listing)}
          </>
        )}
        {page === 'Applications' && (
          <>
            {!jobs.some((j) => j.stage !== 'Discovered' || !j.why.length) && (
              <p>No in-scope jobs or applications yet.</p>
            )}
            {stages.map((stage) => {
              const rows = jobs.filter(
                (j) =>
                  j.stage === stage &&
                  (stage !== 'Discovered' || !j.why.length),
              )
              return rows.length ? (
                <div key={stage}>
                  <h3>
                    {stage === 'Discovered' ? 'New matches' : stage} ·{' '}
                    {rows.length}
                  </h3>
                  {rows.map(listing)}
                </div>
              ) : null
            })}
          </>
        )}
        {page === 'Candidate' && (
          <section>
            <h2>Résumé library · {c.library?.length || 0} files</h2>
            <p>
              Import a PDF or DOCX. Review each source and approve only the
              skills and standalone facts you want to reuse. Saving the
              candidate stores all edits. Earlier drafts stay unchanged.
            </p>
            <input
              type="file"
              accept=".pdf,.docx"
              onChange={(e) => {
                const f = e.target.files[0]
                if (!f) return
                const reader = new FileReader()
                reader.onload = async () => {
                  try {
                    const x = await api('extract', {
                      file: reader.result.split(',')[1],
                      pdf: /\.pdf$/i.test(f.name),
                    })
                    edit({
                      ...s,
                      candidate: {
                        ...c,
                        library: [
                          ...(c.library || []),
                          {
                            file: f.name,
                            text: x.text,
                            skills: '',
                            facts: '',
                            approved: false,
                          },
                        ],
                      },
                    })
                  } catch (e) {
                    say(e.message)
                  }
                }
                reader.readAsDataURL(f)
              }}
            />
            {(c.library || []).map((r, i) => (
              <details key={i}>
                <summary>
                  {r.approved ? '✓' : '○'} {r.file} ·{' '}
                  {r.facts ? 'Review facts' : 'Source only'}
                </summary>
                <EvidencePicker
                  row={r}
                  update={(k, v) =>
                    edit({
                      ...s,
                      candidate: {
                        ...c,
                        library: c.library.map((item, n) =>
                          n === i ? { ...r, approved: false, [k]: v } : item,
                        ),
                      },
                    })
                  }
                />
                <details>
                  <summary>Read full source</summary>
                  <pre>{r.text}</pre>
                </details>
                <Fields
                  obj={{
                    skills: r.skills,
                    facts: r.facts,
                    approved: r.approved,
                  }}
                  change={(k, v) =>
                    edit({
                      ...s,
                      candidate: {
                        ...c,
                        library: c.library.map((item, n) =>
                          n === i ? { ...r, approved: false, [k]: v } : item,
                        ),
                      },
                    })
                  }
                />
              </details>
            ))}
            <h2>Shared details</h2>
            <p>{c.notes}</p>
            <Fields
              obj={Object.fromEntries(
                Object.entries({ answers: '', ...c }).filter(
                  ([k]) => !['library', 'notes'].includes(k),
                ),
              )}
              change={(k, v) =>
                edit({ ...s, candidate: { ...c, verified: false, [k]: v } })
              }
            />
            <Fields
              obj={{ autoDraft: !!s.autoDraft }}
              change={(k, v) => edit({ ...s, autoDraft: v })}
            />
            <button onClick={() => save()}>Save candidate</button>
          </section>
        )}
        {page === 'Search profiles' && (
          <section>
            <select
              value={active}
              onChange={(e) => save({ ...s, active: e.target.value })}
            >
              {Object.keys(s.profiles).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {['Clone', 'Rename', 'Delete'].map((op) => (
              <button
                key={op}
                onClick={() => {
                  let profiles = { ...s.profiles }
                  if (
                    op === 'Delete' &&
                    (Object.keys(profiles).length === 1 ||
                      !confirm('Delete profile?'))
                  )
                    return
                  const name =
                    op === 'Delete' ? null : prompt('New profile name')?.trim()
                  if (op !== 'Delete') {
                    if (!name || name in profiles) return
                    profiles[name] = p
                  }
                  if (op !== 'Clone') delete profiles[active]
                  save({
                    ...s,
                    profiles,
                    active: name || Object.keys(profiles)[0],
                  })
                }}
              >
                {op}
              </button>
            ))}
            <p>
              Comma-separated values. Changes rescore saved jobs without
              changing stages. Pay in INR.
            </p>
            <Fields
              obj={p}
              change={(k, v) => {
                show(null)
                edit({
                  ...s,
                  profiles: { ...s.profiles, [active]: { ...p, [k]: v } },
                })
              }}
            />
            <button onClick={async () => show(await api('preview', { p }))}>
              Preview impact
            </button>
            <button onClick={() => save()}>Save and rescore</button>
            {preview && (
              <p>
                {preview.scope} in scope · {preview.excluded} excluded ·{' '}
                {preview.target} at target · {preview.queue} shortlisted in
                scope
              </p>
            )}
          </section>
        )}
        {page === 'Sources' && <Search data={data} run={run} />}
        {page === 'Sources' && (
          <section>
            <p>
              Enter the employer’s board slug. Approving a board allows
              read-only access to its public jobs feed. No redirects. To import
              other sites use Vacancies.
            </p>
            <form onSubmit={(e) => run('source', form(e))}>
              <select name="provider">
                <option>Greenhouse</option>
                <option>Lever</option>
                <option>Ashby</option>
              </select>
              <input required name="board" placeholder="Board slug" />
              <button>Add disabled board</button>
            </form>
            {sources.map((x) => (
              <p key={x.id}>
                {x.provider} / {x.board} · {x.status || 'Never scanned'}{' '}
                {x.scanned && date(x.scanned)}{' '}
                <button onClick={() => run('toggle', { id: x.id })}>
                  {x.enabled ? 'Disable' : 'Approve & enable'}
                </button>
              </p>
            ))}
            <button onClick={() => go('Automation')}>Scan controls →</button>
          </section>
        )}
        {page === 'Automation' && (
          <section>
            <h2>Discovery</h2>
            <p>
              {data.s.state === 'Running'
                ? 'Next scheduled scan · ' + date(data.next) + ' IST'
                : 'Scheduled discovery inactive'}
            </p>
            {Object.entries({
              Start: 'Running',
              Pause: 'Paused',
              Resume: 'Running',
              Stop: 'Stopped',
              'Emergency stop': 'Emergency stop',
            }).map(([k, value]) => (
              <button
                className={k === 'Emergency stop' ? 'danger' : ''}
                key={k}
                onClick={() => run('control', { value })}
              >
                {k}
              </button>
            ))}
            <p>
              Stop keeps records and permits manual scans. Pause and emergency
              stop also block manual scans.
            </p>
            <h3>Run once</h3>
            <form
              onSubmit={(e) => {
                const x = form(e)
                run('scan', {
                  count: +x.count,
                  profile: x.profile,
                  interns: !!x.interns,
                })
              }}
            >
              <select name="profile" aria-label="One-time profile">
                <option value="">Active profile</option>
                {Object.keys(data.s.profiles).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <label>
                <input type="checkbox" name="interns" /> Internships only
              </label>
              <label>
                Maximum new vacancies
                <input
                  type="number"
                  min="1"
                  max="500"
                  defaultValue="50"
                  name="count"
                />
              </label>
              <button disabled={busy || data.busy}>
                Scan approved sources
              </button>
            </form>
            <h3>Command</h3>
            <input
              placeholder="Find 20 internships now"
              value={command}
              onChange={(e) => type(e.target.value)}
            />
            {intent ? (
              <button
                onClick={() => {
                  run(intent.action, intent.body)
                  type('')
                }}
              >
                {intent.label}
              </button>
            ) : (
              <small>
                {command ? 'Unrecognized command. No action taken. ' : ''}Try
                “Prepare 5 drafts”, “Discover 20 jobs” or “Pause automation”.
              </small>
            )}
            <p>
              Live channels are controlled separately in Queue. Cloud AI is off.
            </p>
            <Fields
              obj={Object.fromEntries(
                [
                  'minutes',
                  'batchHour',
                  'applications',
                  'emails',
                  'applicationPolicy',
                  'emailPolicy',
                ].map((k) => [k, s[k] ?? 9]),
              )}
              change={(k, v) => edit({ ...s, [k]: v })}
            />
            <button onClick={() => save()}>Save controls</button>
          </section>
        )}
        {page === 'Documents' && (
          <>
            <p>
              Prepare a version from a vacancy after verifying your candidate
              details. Check each draft before use.
            </p>
            <form onSubmit={(e) => run('batch', { count: +form(e).count })}>
              <label>
                First drafts to prepare
                <input
                  type="number"
                  min="1"
                  max="100"
                  name="count"
                  defaultValue="10"
                />
              </label>
              <button>Prepare new drafts</button>
            </form>
            {docs.map((x) => (
              <details key={x.id}>
                <summary>
                  #{x.id} · {jobs.find((j) => j.id === x.job)?.data.title} ·{' '}
                  {date(x.created)}
                </summary>
                <button
                  onClick={async () => {
                    const a = document.createElement('a')
                    a.href = URL.createObjectURL(
                      await api('download', { id: x.id }),
                    )
                    a.download = 'Resume-' + x.id + '.docx'
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
                  }}
                >
                  Download DOCX
                </button>
                <pre>{x.data.resume.join('\n')}</pre>
                <h3>Evidence sources</h3>
                {x.data.selected?.map((r) => (
                  <p key={r.line}>
                    {r.line} · {r.sources.join(', ')}
                  </p>
                ))}
                <h3>Cover letter</h3>
                <pre>{x.data.cover}</pre>
                <h3>Recruiter draft</h3>
                <pre>{x.data.email}</pre>
              </details>
            ))}
          </>
        )}
        {page === 'Outreach' && (
          <section>
            <h2>Permanent suppression</h2>
            <p>
              Recruiter drafts appear in Documents. Record past contact or
              opt-outs using a consistent parent company name.
            </p>
            <form
              onSubmit={(e) => {
                const b = form(e)
                if (confirm('Permanently suppress this parent and recruiter?'))
                  run('suppress', b)
              }}
            >
              <input placeholder="Parent company" required name="parent" />
              <input
                type="email"
                required
                name="email"
                placeholder="Recruiter email"
              />
              <select name="reason">
                <option>Opt-out</option>
                <option>Previously contacted</option>
              </select>
              <button>Block permanently</button>
            </form>
            {data.ledger.map((x) => (
              <p key={x.parent}>
                {x.parent} · {x.recruiter} · {x.reason}
              </p>
            ))}
          </section>
        )}
        {page === 'Activity' && (
          <section>
            <button onClick={() => run('backup')}>Encrypted backup</button>
            <button
              onClick={() => {
                const a = document.createElement('a')
                a.href = URL.createObjectURL(
                  new Blob([
                    JSON.stringify(
                      { metrics, jobs, events, applications },
                      null,
                      2,
                    ),
                  ]),
                )
                a.download = 'report.json'
                a.click()
              }}
            >
              Export JSON
            </button>
            {events.map((x) => (
              <p key={x.id}>
                {date(x.created)} · {x.action}
              </p>
            ))}
          </section>
        )}
      </main>
    </div>
  )
}
createRoot(document.querySelector('#root')).render(<App />)
