const { chromium } = require('playwright'),
  fs = require('fs')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge' })
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
      deviceScaleFactor: 0.65,
    })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('http://127.0.0.1:4317')
    await page
      .getByLabel('Access key')
      .fill(fs.readFileSync('vault/login', 'utf8').trim())
    await page.getByText('Sign in', { exact: true }).click()
    await page.waitForSelector('aside')
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const button of await page.locator('aside button').all()) {
        const name = await button.innerText()
        if (name === 'Sign out') continue
        await button.click()
        await page
          .locator('main h1')
          .getByText(name, { exact: true })
          .or(page.getByRole('heading', { name, exact: true, level: 1 }))
          .first()
          .waitFor()
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        if (overflow > 1)
          errors.push(name + ' ' + width + ' overflow ' + overflow)
        if (name === 'Overview') {
          await page.waitForTimeout(700)
          await page.screenshot({ path: 'vault/home' + width + '.png' })
        }
      }
    }
    console.log(errors)
    if (errors.length) process.exitCode = 1
  } finally {
    await browser.close()
  }
})()

