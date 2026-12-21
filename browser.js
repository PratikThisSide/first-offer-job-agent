const { chromium } = require('playwright')
const { answerPlan } = require('./answers')
async function fill(page, answers, buffer, submit) {
  const checkpoint = await page
    .locator(
      'iframe, [name*=captcha i],input[type=password],input[autocomplete=one-time-code]',
    )
    .count()
  if (
    checkpoint ||
    /assessment|captcha|one.time password|legal declaration|i agree|consent/i.test(
      await page.locator('body').innerText(),
    )
  )
    return 'Human checkpoint'
  const fields = await page.locator('input,textarea,select').all()
  for (const field of fields) {
    const { label, type, required } = await field.evaluate((e) => ({
      label:
        e.labels?.[0]?.innerText.trim() || e.getAttribute('aria-label') || '',
      type: e.type,
      required: e.required || e.getAttribute('aria-required') === 'true',
    }))
    if (type === 'file' && /^resume$/i.test(label) && buffer) {
      await field.setInputFiles({
        name: 'Resume.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer,
      })
      continue
    }
    const a = answerPlan(label, answers)[0]
    if (
      !a?.answer ||
      !['email', 'text', 'tel', 'textarea', 'select-one'].includes(type)
    ) {
      if (required) return 'Review required'
      continue
    }
    if (type === 'select-one') {
      const options = await field.locator('option').allTextContents()
      if (!options.includes(a.answer)) return 'Review required'
      await field.selectOption({ label: a.answer })
    } else await field.fill(a.answer)
  }
  if (!(await page.locator('form').evaluate((e) => e.checkValidity())))
    return 'Review required'
  if (!(await submit())) return 'Stopped'
  await page
    .getByRole('button', { name: 'Submit application', exact: true })
    .click()
  return (await page
    .getByText('Application received', { exact: true })
    .isVisible())
    ? 'Simulated receipt'
    : 'Uncertain'
}
async function rehearse(answers, buffer, submit, questions = '') {
  const binary = (await import('@sparticuz/chromium')).default
  const browser = await chromium.launch({
    args: binary.args,
    executablePath: await binary.executablePath(),
    headless: true,
  })
  try {
    const page = await browser.newPage({
      offline: true,
      serviceWorkers: 'block',
    })
    await page.route('**/*', (r) => r.abort())
    await page.setContent(
      '<form><label>Full name<input required></label><label>Email<input type=email required></label><label>Resume<input required type=file></label>' +
        questions
          .split('\n')
          .filter(Boolean)
          .map(
            (x) =>
              '<label>' +
              x
                .replaceAll('&', '&amp;')
                .replaceAll('<', '&lt;')
                .replaceAll('>', '&gt;') +
              '<textarea required></textarea></label>',
          )
          .join('') +
        '<button>Submit application</button></form><script>document.forms[0].onsubmit=e=>{e.preventDefault();document.body.textContent="Application received"}</script>',
    )
    return await fill(page, answers, buffer, submit)
  } finally {
    await browser.close()
  }
}
module.exports = { fill, rehearse }
