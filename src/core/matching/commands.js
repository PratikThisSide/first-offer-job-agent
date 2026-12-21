function interpret(text) {
  const input = text.toLowerCase().trim().replace(/[.!]$/, '')
  const state = input.match(
    /^(start|pause|resume|stop|emergency stop)(?: automation| discovery| all activity)?$/,
  )
  if (state) {
    const value = {
      start: 'Running',
      resume: 'Running',
      stop: 'Stopped',
      pause: 'Paused',
      'emergency stop': 'Emergency stop',
    }[state[1]]
    return {
      action: 'control',
      body: { value },
      label: 'Set discovery state to ' + value,
    }
  }
  const scan = input.match(
    /^(?:discover|find|scan)\s+(\d+)\s+(jobs|vacancies|internships)(?: now)?$/,
  )
  if (scan && +scan[1] > 0 && +scan[1] <= 500)
    return {
      action: 'scan',
      body: { count: +scan[1], interns: scan[2] === 'internships' },
      label: 'Scan enabled boards for up to ' + scan[1] + ' ' + scan[2],
    }
  const draft = input.match(
    /^(?:prepare|generate) (?:the next )?(\d+) (?:tailored )?(?:drafts|resumes|résumés)(?: now)?$/,
  )
  if (draft && +draft[1] > 0 && +draft[1] <= 100)
    return {
      action: 'batch',
      body: { count: +draft[1] },
      label: 'Prepare up to ' + draft[1] + ' new document sets',
    }
  return null
}
module.exports = { interpret }
