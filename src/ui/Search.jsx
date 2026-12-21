import React, { useState } from 'react'
import { sites, search } from '../core/discovery/boards'
export function Search({ data, run }) {
  const profile = data.s.profiles[data.s.active],
    prefs = data.preferences
  const [title, set] = useState(profile.roles.split(/[,|]/)[0] + ' intern'),
    [city, change] = useState(profile.locations.split(',')[0])
  const [selected, pick] = useState(prefs.sites)
  return (
    <section>
      <h2>Automatic alert discovery</h2>
      <p>
        Matching listings go to Vacancies using the {data.s.active} profile.
        Scans run every {data.s.minutes} minutes when automation is running.
        Alert summaries require review before applying.
      </p>
      {!data.account ? (
        <p role="status">
          Connect Gmail in Inbox and select the account that receives your board
          alerts.
        </p>
      ) : (
        <p>Reading job alerts from {data.account}</p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run('boards', {
            sites: selected,
            alerts: e.target.elements.alerts.checked,
          })
        }}
      >
        {Object.keys(sites).map((x) => (
          <label className="chip" key={x}>
            <input
              type="checkbox"
              checked={selected.includes(x)}
              onChange={(e) =>
                pick(
                  e.target.checked
                    ? [...selected, x]
                    : selected.filter((v) => v !== x),
                )
              }
            />
            {x}
          </label>
        ))}
        <label>
          <input type="checkbox" name="alerts" defaultChecked={prefs.alerts} />{' '}
          Automatically discover jobs from selected sites using Gmail alerts
        </label>
        <button>Save sites</button>
      </form>
      <button
        disabled={!prefs.alerts || !data.account || data.busy}
        onClick={() => run('alertscan')}
      >
        Scan alerts now
      </button>
      {prefs.lastAlerts && (
        <>
          <small>
            {new Date(prefs.lastAlerts.at).toLocaleString()} ·{' '}
            {prefs.lastAlerts.profile}
          </small>
          {Object.entries(prefs.lastAlerts.reports)
            .filter(([name]) => prefs.sites.includes(name))
            .map(([name, r]) => (
              <p key={name}>
                <strong>{name}</strong> ·{' '}
                {r.waiting
                  ? 'Awaiting Gmail'
                  : r.messages +
                    ' messages · ' +
                    r.found +
                    ' matching · ' +
                    r.added +
                    ' new · ' +
                    r.partial +
                    ' incomplete · ' +
                    r.errors +
                    ' errors'}
              </p>
            ))}
        </>
      )}
      <details>
        <summary>Manual search shortcuts</summary>
        <div className="searchline">
          <input
            aria-label="Job title"
            value={title}
            onChange={(e) => set(e.target.value)}
            list="roles"
          />
          <datalist id="roles">
            {profile.roles.split(/[,|]/).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
          <input
            aria-label="Location"
            value={city}
            onChange={(e) => change(e.target.value)}
            list="cities"
          />
          <datalist id="cities">
            {profile.locations.split(',').map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
        </div>
        {selected.map((x) => (
          <a
            key={x}
            href={search(x, title, city)}
            target="_blank"
            rel="noreferrer"
          >
            {x} ↗
          </a>
        ))}
        <small>
          Opens the site for manual review. Job alerts require an existing
          subscription and Gmail connection.
        </small>
      </details>
      <details>
        <summary>Incomplete alert links</summary>
        {data.leads
          .filter((x) => selected.includes(x.site))
          .map((x) => (
            <p key={x.id}>
              <a href={x.url} target="_blank" rel="noreferrer">
                {x.site} · {x.title}
              </a>
            </p>
          ))}
      </details>
    </section>
  )
}
