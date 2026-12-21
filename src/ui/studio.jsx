import { Live } from './Live'
import React from 'react'
import {
  LayoutDashboard,
  BriefcaseBusiness,
  PanelsTopLeft,
  Files,
  UserRound,
  SlidersHorizontal,
  RadioTower,
  Workflow,
  Send,
  ChartNoAxesCombined,
  Inbox,
  ListChecks,
  Orbit,
  ArrowUpRight,
} from 'lucide-react'
export const icons = [
  LayoutDashboard,
  BriefcaseBusiness,
  PanelsTopLeft,
  Files,
  UserRound,
  SlidersHorizontal,
  RadioTower,
  Workflow,
  Send,
  ChartNoAxesCombined,
  Inbox,
  ListChecks,
]
export function Art() {
  return (
    <svg className="art" viewBox="0 0 380 260" aria-hidden="true">
      <defs>
        <radialGradient id="planet" cx=".26" cy=".18" r=".83">
          <stop stopColor="#fbffda" />
          <stop offset=".28" stopColor="#c3fb85" />
          <stop offset=".65" stopColor="#6fbf95" />
          <stop offset="1" stopColor="#2f356f" />
        </radialGradient>
      </defs>
      {Array.from({ length: 32 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 83) % 380}
          cy={(i * i * 7) % 260}
          r={i % 3 === 0 ? 1.8 : 1}
          fill="#fff"
          opacity=".6"
        />
      ))}
      <g transform="rotate(-24 200 130)">
        {[0, 1, 2].map((i) => (
          <ellipse
            key={i}
            cx="200"
            cy="130"
            rx={132 + i * 24}
            ry={42 + i * 17}
            stroke="#ece4ff"
            opacity=".55"
            fill="none"
          />
        ))}
        <circle
          className="planet"
          cx="200"
          cy="130"
          r="85"
          fill="url(#planet)"
        />
        <path
          d="M44 130a156 59 0 0 0 312 0"
          stroke="white"
          strokeWidth="2"
          fill="none"
        />
        <circle r="10" fill="#ffbc8a">
          <animateMotion
            dur="12s"
            repeatCount="indefinite"
            path="M44 130a156 59 0 1 0 312 0a156 59 0 1 0 -312 0"
          />
        </circle>
      </g>
    </svg>
  )
}
export function Pulse({ data }) {
  const count = data.sources.filter((x) => x.enabled).length
  return (
    <div className="pulse">
      <div>
        <Orbit /> <b>{count} active boards</b>
      </div>
      <div className="bars">
        {data.sources.map((x) => (
          <i
            key={x.id}
            title={x.board + ' • ' + (x.status || 'Pending')}
            className={x.enabled && x.status?.includes('listings') ? 'ok' : ''}
          />
        ))}
      </div>
      <small>
        Next scan ·{' '}
        {data.s.state === 'Running'
          ? new Date(data.next).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
              hour: 'numeric',
              minute: '2-digit',
            }) + ' IST'
          : 'Inactive'}
      </small>
    </div>
  )
}
export function Studio({ page, data, run, form, api, say }) {
  const { tasks, jobs, account } = data
  const contacts = tasks.filter((t) => t.kind === 'mail')
  const awaiting = tasks
    .filter((t) => t.status === 'Queued' && !t.approved)
    .map((t) => t.id)
  const hints = [
    ...new Set(
      jobs.flatMap(
        (j) => j.data.description.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || [],
      ),
    ),
  ]
  const selector = (
    <div>
      <label>
        Cold email sender
        <select
          value={account || ''}
          onChange={(e) => run('sender', { account: e.target.value })}
        >
          <option disabled value="">
            Select connected Gmail
          </option>
          {data.preferences.senders.map((x) => (
            <option key={x} value={x} disabled={!data.accounts.includes(x)}>
              {x}
              {data.accounts.includes(x) ? '' : ' · connect first'}
            </option>
          ))}
        </select>
      </label>
      <small>
        Switching locks live delivery. Both senders share the same company and
        recruiter blocks.
      </small>
    </div>
  )
  if (page === 'Inbox')
    return (
      <>
        <section>
          <h2>
            Gmail <em>{account || 'Disconnected'}</em>
          </h2>
          <p>
            Live delivery is managed in Queue. Google authorization is optional.
            Use a web OAuth client with redirect URI
            http://127.0.0.1:4317/oauth/google.
          </p>
          {selector}
          {data.accounts.length < data.preferences.senders.length && (
            <form
              onSubmit={async (e) => {
                try {
                  const x = await api('connect', form(e))
                  location.assign(x.url)
                } catch {
                  say('Check client details and sign in using 127.0.0.1')
                }
              }}
            >
              <input
                name="client"
                required
                placeholder="Google OAuth client ID"
              />
              <input
                name="secret"
                type="password"
                required
                placeholder="Client secret"
                autoComplete="off"
              />
              <select name="sender" required>
                {data.preferences.senders
                  .filter((x) => !data.accounts.includes(x))
                  .map((x) => (
                    <option key={x}>{x}</option>
                  ))}
              </select>
              <button>Connect Gmail ↗</button>
            </form>
          )}
          {account && (
            <>
              <button onClick={() => run('disconnect')}>
                Remove local connection
              </button>
              <form onSubmit={(e) => run('sync', form(e))}>
                <input name="thread" required placeholder="Gmail thread ID" />
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="Recruiter email"
                />
                <input
                  name="parent"
                  required
                  placeholder="Canonical parent company"
                />
                <button>Check and monitor thread</button>
              </form>
            </>
          )}
        </section>
        {data.watches.map((w) => (
          <section key={w.id}>
            {w.recipient} · {w.status || 'Pending'}{' '}
            {w.active ? (
              <button onClick={() => run('unwatch', { id: w.id })}>
                Stop monitoring
              </button>
            ) : (
              ' · Stopped'
            )}
          </section>
        ))}
        <h2>Prepared messages</h2>
        {contacts.length === 0 && (
          <p>No messages prepared. Add a verified contact in Outreach.</p>
        )}
        {contacts.map((t) => (
          <details key={t.id}>
            <summary>
              {t.recipient} · {t.status}
            </summary>
            <pre>{t.payload.doc.email}</pre>
          </details>
        ))}
      </>
    )
  if (page === 'Outreach')
    return (
      <section>
        <h2>Recruiter workspace</h2>
        {selector}
        <p>
          Public addresses in saved listings are leads only. Confirm the contact
          and parent organization before adding them.
        </p>
        {hints.map((x) => (
          <em key={x}>{x} </em>
        ))}
        <form onSubmit={(e) => run('enqueue', { ...form(e), kind: 'mail' })}>
          <select required name="job">
            <option value="">Choose an eligible role</option>
            {jobs
              .filter((x) => x.target)
              .map((x) => (
                <option value={x.id} key={x.id}>
                  {x.data.company} · {x.data.title}
                </option>
              ))}
          </select>
          {['name', 'parent', 'email', 'source'].map((x, i) => (
            <input
              key={x}
              required
              name={x}
              type={['text', 'text', 'email', 'url'][i]}
              placeholder={
                [
                  'Recruiter name',
                  'Canonical parent company',
                  'Verified email',
                  'Public source URL',
                ][i]
              }
            />
          ))}
          <label>
            <input type="checkbox" name="verified" required /> I verified the
            identity, source and parent company
          </label>
          <button>Queue personalized rehearsal</button>
        </form>
        {contacts.map((t) => (
          <p key={t.id}>
            {t.payload.contact.name} · {t.parent} · {t.status}
          </p>
        ))}
      </section>
    )
  if (page !== 'Queue') return null
  return (
    <>
      <section>
        <h2>Rehearsal queue</h2>
        <form onSubmit={(e) => run('autoqueue', { count: +form(e).count })}>
          <label>
            Maximum eligible roles to queue
            <input
              type="number"
              name="count"
              min="1"
              max="50"
              defaultValue="5"
            />
          </label>
          <button>Queue top matches</button>
        </form>
        <p>
          Applications use an offline form. Email runs create messages in
          memory. Nothing leaves the worker. Running automation processes
          approved tasks, with mail scheduled for {data.s.batchHour ?? 9}:00
          IST.
        </p>
        <button
          disabled={!awaiting.length}
          onClick={() => run('authorize', { ids: awaiting })}
        >
          Approve {awaiting.length} rehearsals
        </button>
        <form onSubmit={(e) => run('drain', { count: +form(e).count })}>
          <input type="number" min="1" max="50" name="count" defaultValue="5" />
          <button>Run rehearsals</button>
        </form>
      </section>
      {!tasks.length && (
        <p>
          Queue a verified match from Vacancies or add a recruiter in Outreach.
        </p>
      )}
      <Live data={data} run={run} />
      {tasks.map((t) => (
        <details key={t.id}>
          <summary>
            {t.kind === 'mail' ? 'Email' : 'Application'} · {t.payload.title}
            <em>{t.status}</em>
          </summary>
          <p>
            {t.result || (t.approved ? 'Approved' : 'Waiting for policy check')}
          </p>
          <pre>
            {t.kind === 'mail'
              ? t.payload.doc.email
              : t.payload.doc.resume.join('\n')}
          </pre>
          {t.status === 'Queued' && !t.approved && (
            <button onClick={() => run('authorize', { ids: [t.id] })}>
              Approve rehearsal
            </button>
          )}
          {t.status === 'Review' && (
            <button onClick={() => run('recheck', { id: t.id })}>
              Recheck
            </button>
          )}
        </details>
      ))}
    </>
  )
}
