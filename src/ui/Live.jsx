import React from 'react'
export function Live({ data, run }) {
  const { channels, deliveries, tasks } = data
  return (
    <section className="live">
      <h2>Live delivery</h2>
      <p>
        Only jobs with a successful rehearsal can enter this queue. Verify the
        employer, candidate facts, form and site permissions before releasing
        anything.
      </p>
      <details>
        <summary>Employer rules · {data.rules.length}</summary>
        <p>
          Automatic rules require a running, unlocked channel and Autonomous or
          Exceptions only policy. Only new in-scope jobs saved within seven days
          on the exact approved employer path are considered. Enabling or
          disabling a rule locks both channels.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const values = Object.fromEntries(new FormData(e.currentTarget))
            if (
              confirm(
                'Authorize this exact employer path and optional directory for automatic processing after unlock?',
              )
            )
              run('newRule', { ...values, authorized: true })
          }}
        >
          {['company', 'parent', 'prefix', 'directory', 'domain'].map(
            (name, i) => (
              <input
                key={name}
                name={name}
                required={i < 3}
                placeholder={
                  [
                    'Employer as shown on listing',
                    'Canonical parent',
                    'Approved path e.g. https://example.org/careers/',
                    'Optional public recruiter directory URL',
                    'Corporate email domain e.g. example.org',
                  ][i]
                }
              />
            ),
          )}
          <button>Save disabled rule</button>
        </form>
        {data.rules.map((r) => (
          <p key={r.id}>
            {r.company} · {r.prefix} · {r.directory} {r.result}
            <button onClick={() => run('toggleRule', { id: r.id })}>
              {r.enabled ? 'Disable' : 'Enable rule'}
            </button>
          </p>
        ))}
      </details>
      <p>
        {channels.length
          ? 'Enabled for ' + channels.join(', ')
          : 'Both channels locked'}
      </p>
      {['apply', 'mail'].map((kind) =>
        channels.includes(kind) ? null : (
          <button
            key={kind}
            onClick={() => {
              const phrase = 'ENABLE ' + kind.toUpperCase()
              if (
                prompt(
                  'This allows REAL ' +
                    (kind === 'mail' ? 'Gmail messages' : 'job applications') +
                    '. Type ' +
                    phrase +
                    ' to unlock this channel.',
                ) === phrase
              )
                run('arm', { kind, phrase })
            }}
          >
            Unlock{' '}
            {kind === 'mail' ? 'Gmail sending' : 'application submission'}
          </button>
        ),
      )}
      {channels.length > 0 && (
        <button className="danger" onClick={() => run('disarm')}>
          Lock both channels
        </button>
      )}
      <p>
        Pause, stop or restart locks delivery. Ready items can run when a
        channel is unlocked again. Mail runs during the configured batch hour.
      </p>
      {tasks
        .filter((t) => t.status === 'Rehearsed')
        .map((t) => {
          const d = deliveries.find((x) => x.task === t.id)
          const contact = t.payload.contact
          const source =
            contact?.source || data.jobs.find((j) => j.id === t.job)?.url
          const enabled = channels.includes(t.kind)
          return (
            <details key={t.id}>
              <summary>
                {t.payload.company} ·{' '}
                {t.kind === 'mail' ? 'Gmail' : 'Application'}
                <em>{d?.status || 'Needs preview'}</em>
              </summary>
              <p>{t.payload.title}</p>
              <p>{source}</p>
              {contact && (
                <p>
                  {contact.name} · {contact.email} · Parent company{' '}
                  {contact.parent}
                </p>
              )}
              {!d?.started && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        'I approve a read-only check of ' +
                          source +
                          ' and confirm this site permits the intended automation.',
                      )
                    )
                      run('preflight', { id: t.id, allowed: true })
                  }}
                >
                  Check source and preview
                </button>
              )}
              {d && (
                <>
                  {d.result && <p>{d.result}</p>}
                  {d.preview.account ? (
                    <>
                      <p>
                        From {d.preview.account} to {d.preview.contact.email}
                      </p>
                      <p>
                        Public listing and MX checked. Mailbox deliverability is
                        unknown.
                      </p>
                      <strong>{d.preview.subject}</strong>
                      <pre>{d.preview.text}</pre>
                    </>
                  ) : (
                    <>
                      <p>POST to {d.preview.destination}</p>
                      {d.preview.fields.map(([key, label, value]) => (
                        <p key={key}>
                          {label} · {value}
                        </p>
                      ))}
                    </>
                  )}
                  <pre>{d.preview.resume.join('\n')}</pre>
                  {d.status === 'Preview' && (
                    <button
                      disabled={!enabled}
                      className="danger"
                      onClick={() => {
                        if (
                          confirm(
                            'Release this REAL ' +
                              (contact
                                ? 'email to ' + contact.email
                                : 'application to ' + d.preview.destination) +
                              '? The next eligible worker run can send it.',
                          )
                        )
                          run('release', {
                            id: d.id,
                            hash: d.fingerprint,
                            approve: true,
                          })
                      }}
                    >
                      Approve and release for live delivery
                    </button>
                  )}
                  {d.status === 'Ready' && (
                    <button onClick={() => run('cancelLive', { id: d.id })}>
                      Cancel before delivery
                    </button>
                  )}
                  {d.status === 'Uncertain' && contact && (
                    <button onClick={() => run('reconcile', { id: d.id })}>
                      Check Gmail Sent without resending
                    </button>
                  )}
                </>
              )}
            </details>
          )
        })}
    </section>
  )
}
