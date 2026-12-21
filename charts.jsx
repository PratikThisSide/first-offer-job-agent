import React, { useState } from 'react'
export function Breakdown({ data }) {
  const [group, set] = useState('source')
  const [filter, change] = useState('')
  const [since, date] = useState('')
  const rows = data.jobs.filter(
    (x) =>
      x.created.slice(0, 10) >= since &&
      [x.data.title, x.data.location, x.data.company]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase()),
  )
  const buckets = {}
  for (const x of rows) {
    const label =
      group === 'stage'
        ? x.stage
        : group === 'day'
          ? new Date(x.created).toLocaleDateString('en-IN', {
              timeZone: 'Asia/Kolkata',
            })
          : x.data[group] || 'Unknown'
    buckets[label] = (Object.hasOwn(buckets, label) ? buckets[label] : 0) + 1
  }
  const completed = data.tasks.filter((x) => x.status === 'Rehearsed').length
  return (
    <section>
      <h2>Discovery breakdown</h2>
      <div className="filters">
        <input
          aria-label="Report filter"
          placeholder="Company, role or location"
          value={filter}
          onChange={(e) => change(e.target.value)}
        />
        <input
          type="date"
          aria-label="From date"
          value={since}
          onChange={(e) => date(e.target.value)}
        />
        <select value={group} onChange={(e) => set(e.target.value)}>
          {Object.entries({
            source: 'Source',
            location: 'Location',
            company: 'Company',
            mode: 'Work mode',
            type: 'Employment type',
            stage: 'Stage',
            day: 'Day saved',
          }).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <small>{rows.length} saved vacancies in this selection</small>
      {Object.entries(buckets)
        .sort((a, b) => b[1] - a[1])
        .map(([label, n]) => (
          <div className="barrow" key={group + label}>
            <span>{label}</span>
            <svg viewBox="0 0 100 6" preserveAspectRatio="none">
              <rect width="100" height="6" fill="#a999ee33" rx="2" />
              <rect
                width={(n / rows.length) * 100}
                height="6"
                rx="2"
                fill="#9477f9"
              />
            </svg>
            <b>{n}</b>
          </div>
        ))}
      <h3>All rehearsal tasks</h3>
      <p>
        {completed} completed ·{' '}
        {data.tasks.filter((x) => x.status === 'Queued').length} queued ·{' '}
        {
          data.tasks.filter((x) => ['Review', 'Uncertain'].includes(x.status))
            .length
        }{' '}
        need review
      </p>
    </section>
  )
}
