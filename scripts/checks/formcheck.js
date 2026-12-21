const assert = require('node:assert/strict')
const { fill } = require('../../src/core/applications/browser')
const { chromium } = require('playwright')
;(async () => {
  const bin = (await import('@sparticuz/chromium')).default
  const browser = await chromium.launch({
    args: bin.args,
    executablePath: await bin.executablePath(),
  })
  try {
    const page = await browser.newPage({
      offline: true,
      serviceWorkers: 'block',
    })
    for (const [html, result] of [
      ['<label>Unanswered<input required></label>', 'Review required'],
      [
        '<label>OTP<input autocomplete="one-time-code"></label>',
        'Human checkpoint',
      ],
      ['<label>CAPTCHA<input></label>', 'Human checkpoint'],
      ['<label>I agree<input type=checkbox></label>', 'Human checkpoint'],
      [
        '<label for="city">City</label><select id="city" required><option>Pune</option></select>',
        'Stopped',
      ],
    ]) {
      await page.setContent('<form>' + html + '</form>')
      assert.equal(await fill(page, 'City => Pune', null, () => false), result)
    }
    console.log(
      'PASS isolated Chromium unknown, OTP, CAPTCHA, consent, dropdown and last-moment stop',
    )
  } finally {
    await browser.close()
  }
})()

