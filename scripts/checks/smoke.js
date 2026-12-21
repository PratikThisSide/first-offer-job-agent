const { chromium } = require('playwright'),
  fs = require('fs')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto('http://127.0.0.1:4317')
    await page
      .getByLabel('Access key')
      .fill(fs.readFileSync('vault/login', 'utf8').trim())
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    await click('Sign in')
    await click('Candidate')
    console.log('Library', await page.locator('main section > details').count())
    await click('Vacancies')
    console.log(
      await page.locator('main > details > summary').allTextContents(),
    )
    await click('Activity')
    await click('Encrypted backup')
    console.log(await page.getByRole('status').innerText())
    await click('Sign out')
  } finally {
    await browser.close()
  }
})()

