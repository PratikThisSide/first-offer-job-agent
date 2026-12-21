const { chromium } = require('playwright')
const { web, publicUrl, blocks, check } = require('../services/public-web')
const { answerPlan } = require('./answers')
const { createHash } = require('node:crypto')
const digest = (x) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex')
async function inspect(job, candidate, buffer, fetcher = web) {
  const url = publicUrl(job.url)
  const { html, cookies } = await fetcher(url.href)
  const bin = (await import('@sparticuz/chromium')).default
  const browser = await chromium.launch({
    args: bin.args,
    executablePath: await bin.executablePath(),
    headless: true,
  })
  try {
    const page = await browser.newPage({
      offline: true,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
    })
    await page.route('**/*', (r) => r.abort())
    page.setDefaultTimeout(3000)
    await page.setContent(html, { waitUntil: 'domcontentloaded' })
    const body = await page.locator('body').innerText()
    check(
      body.toLowerCase().includes(job.title.toLowerCase()),
      'Job title changed',
    )
    check(
      !/captcha|one.time password|\botp\b|\bmfa\b|sign in|log in|assessment|i agree|terms of|by submitting|consent|attest|declaration|privacy policy|work authorization|no longer|expired|access denied|not accepting/i.test(
        body,
      ),
      'Human checkpoint',
    )
    check(
      !(await page
        .locator(
          'iframe,script[src*="captcha"],[class*="captcha"],[data-sitekey],base,meta[http-equiv="refresh" i],input[type=password],input[type=checkbox],input[type=radio],input[autocomplete=one-time-code]',
        )
        .count()),
      'Human checkpoint',
    )
    const form = page.locator('form')
    check(
      (await form.count()) === 1 && (await form.isVisible()),
      'Expected one visible form',
    )
    const action = new URL((await form.getAttribute('action')) || url.href, url)
    check(
      action.origin === url.origin &&
        !action.username &&
        !action.password &&
        !action.hash &&
        (await form.getAttribute('method'))?.toLowerCase() === 'post' &&
        (await form.getAttribute('enctype'))?.toLowerCase() ===
          'multipart/form-data',
      'Unsupported destination or format',
    )
    const button = form.locator('button,input[type=submit]')
    check(
      (await button.count()) === 1 &&
        (await button.isVisible()) &&
        (await button.isEnabled()) &&
        (await button.evaluate(
          (e) =>
            !e.formAction?.startsWith('javascript:') &&
            !e.hasAttribute('formaction') &&
            !e.hasAttribute('formmethod') &&
            /^(submit application|apply now|apply)$/i.test(
              (e.textContent || e.value).trim(),
            ),
        )),
      'Unknown submit control',
    )
    const email = candidate.contact.match(/[^\s|]+@[^\s|]+/g) || []
    check(
      email.length === 1 && !/[\r\n]/.test(candidate.name),
      'Confirm contact',
    )
    const bank =
      'Full name => ' +
      candidate.name +
      '\nEmail => ' +
      email[0] +
      '\nEmail address => ' +
      email[0] +
      '\n' +
      (candidate.answers || '')
    const payload = new FormData(),
      summary = [],
      names = new Set()
    let uploaded = false,
      hasEmail = false
    for (const field of await form.locator('input,textarea,select').all()) {
      const { type, name, label, value } = await field.evaluate((e) => ({
        type: e.type,
        name: e.name,
        value: e.value,
        label: (
          e.getAttribute('aria-label') ||
          e.labels?.[0]?.textContent ||
          ''
        )
          .trim()
          .replace(/\s*\*$/, ''),
      }))
      if (type === 'submit') continue
      check(
        name && !names.has(name) && (await field.isEnabled()),
        'Unknown or repeated field',
      )
      names.add(name)
      if (type === 'hidden') {
        check(
          /^(csrf[_-]?token|_csrf|authenticity_token|_token|job_id|csrfmiddlewaretoken)$/i.test(
            name,
          ),
          'Unknown hidden field',
        )
        payload.append(name, value)
        summary.push([name, 'hidden', name === 'job_id' ? value : 'token'])
        continue
      }
      check(
        (await field.isVisible()) && label && !/[\r\n]/.test(label),
        'Unlabelled field',
      )
      if (type === 'file') {
        check(
          !uploaded && /^(resume|résumé|cv|upload resume)$/i.test(label),
          'Unexpected attachment',
        )
        await field.setInputFiles({
          name: 'Resume.docx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer,
        })
        payload.append(
          name,
          new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
          'Resume.docx',
        )
        summary.push([name, label, 'Resume.docx'])
        uploaded = true
        continue
      }
      const a = answerPlan(label, bank)[0]
      check(
        a?.answer &&
          ['text', 'email', 'tel', 'textarea', 'select-one', 'url'].includes(
            type,
          ),
        'Missing verified answer or checkpoint',
      )
      if (type === 'select-one') await field.selectOption({ label: a.answer })
      else await field.fill(a.answer)
      const submitted = await field.inputValue()
      check(
        submitted && (type === 'select-one' || submitted === a.answer),
        'Invalid field value',
      )
      payload.append(name, submitted)
      summary.push([name, label, a.answer, submitted])
      if (submitted === email[0]) hasEmail = true
    }
    check(
      uploaded && hasEmail && (await form.evaluate((e) => e.checkValidity())),
      'Missing attachment, email or required field',
    )
    return {
      action: action.href,
      cookies,
      payload,
      summary,
      hash: digest([action.href, summary, body]),
    }
  } finally {
    await browser.close()
  }
}
async function submit(form, guard, fetcher = web) {
  const body = new Response(form.payload)
  const bytes = Buffer.from(await body.arrayBuffer())
  const result = await fetcher(form.action, {
    guard,
    body: bytes,
    headers: {
      'Content-Type': body.headers.get('content-type'),
      'Content-Length': bytes.length,
      Cookie: form.cookies,
      Origin: new URL(form.action).origin,
    },
  })
  const receipt = blocks(result.html).find((t) =>
    /^(?:application received|your application has been (?:received|submitted)|thank you for applying)(?:[.!]|$|\s+reference\b)/i.test(
      t,
    ),
  )
  check(receipt, 'Uncertain submission')
  return receipt
}
module.exports = { inspect, submit, digest }
