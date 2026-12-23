// Run against the production build by default. The optional local check requires
// the development stack, a populated registry and all five trained checkpoints.
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const live = process.argv.includes('--live')
const origin = live ? 'http://127.0.0.1:5173' : 'http://preview.test'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
let server
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: {width: 1366, height: 860} })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  if (!live) {
    server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
    const port = server.httpServer.address().port
    // Serve our own compiled assets under a non-loopback origin without network access.
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || url.pathname.startsWith('/api/')) {
        errors.push('Unexpected preview request to ' + url.origin + url.pathname)
        return route.abort()
      }
      const response = await route.fetch({ url: 'http://127.0.0.1:' + port + url.pathname + url.search })
      await route.fulfill({ response })
    })
  }
  const visit = async path => {
    await page.goto(origin + path)
    await page.locator('h1').first().waitFor()
  }
  const button = name => page.getByRole('button', { name, exact: true })
  const status = page.locator('.db-status summary')
  await visit('/')
  await page.locator('.cs-open').click()
  await status.filter({ hasText: live ? 'Connected' : 'Recorded results' }).waitFor()
  await page.locator('.db-ledger tbody tr').nth(2).waitFor()
  await page.locator('.db-focus').waitFor()
  assert.equal(await page.locator('.db-orbit button').count(), 5)
  await button('IID').click()
  await page.locator('.db-reading').filter({ hasText: 'R10' }).waitFor()
  await button('Non-IID').click()
  await page.locator('.db-reading').filter({ hasText: 'R9' }).waitFor()
  await page.locator('.db-ledger tbody th a').last().click()
  await page.getByText(/Non-IID results/i).first().waitFor()
  assert.equal(new URL(page.url()).searchParams.get('source'), live ? null : 'report')
  await visit('/models')
  if (live) {
    const integrity = page.getByRole('region', {name: 'Checkpoint integrity'})
    await integrity.getByText('5 of 5 verified').waitFor()
    const checked = page.waitForResponse(r => r.url().endsWith('/api/models') && r.request().method() === 'GET')
    await button('Verify again').click()
    assert.equal((await checked).status(), 200)
    await integrity.getByText('5 of 5 verified').waitFor()
  } else {
    await page.getByText('Recorded training runs').waitFor()
  }
  await visit('/predict')
  const submit = button('Submit Prediction')
  const select = page.locator('#model-select')
  const paste = page.locator('#bulk-vector')
  const apply = button('Apply to 48 Fields')
  await paste.fill(JSON.stringify(Array(48).fill([0])))
  await apply.click()
  await page.getByText(/flat JSON array/).waitFor()
  await paste.fill(Array(47).fill('0').join(','))
  await apply.click()
  await page.getByText(/Expected exactly 48/).waitFor()
  await paste.fill(JSON.stringify(Array(48).fill(0)))
  await apply.click()
  assert.equal(await paste.inputValue(), '')
  if (live) {
    await page.waitForSelector('#model-select:enabled')
    const models = await select.locator('option').evaluateAll(list => list.map(option => option.value))
    assert.equal(models.length, 5)
    for (const model of models) {
      await select.selectOption(model)
      await button('Sample: Scaled HTTP GET').click()
      const response = page.waitForResponse(r => r.url().endsWith('/api/predict') && r.request().method() === 'POST')
      await submit.click()
      const reply = await response
      assert.equal(reply.status(), 200)
      const data = await reply.json()
      assert.equal(data.model_name, model)
      assert.equal(data.feature_count, 48)
      assert.ok(data.malicious_probability >= 0 && data.malicious_probability <= 1)
      await page.getByRole('status').filter({hasText: data.classification_label}).waitFor()
      await page.locator('#feature-0').fill('0.125')
      await page.getByText('Classification Verdict').waitFor({state:'detached'})
    }
    await status.click()
    await button('Refresh connection').click()
    await button('Refresh connection').waitFor()
    assert.equal(await page.locator('#feature-0').inputValue(), '0.125')
  } else {
    await page.getByText('Recorded preview').waitFor()
    assert.ok(await submit.isDisabled())
  }
  await page.setViewportSize({ width: 375, height: 812 })
  for (const path of ['/', '/overview', '/experiments', '/clients', '/models', '/predict']) {
    await visit(path)
    if (path === '/overview') await page.locator('.db-focus').waitFor()
    if (path === '/predict') await select.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (overflow > 1) errors.push(path + ' exceeds the mobile viewport by ' + overflow + 'px')
  }
  assert.deepEqual(errors, [])
  console.log(live ? 'Live dashboard and all five checkpoints passed.' : 'Recorded preview passed without any API calls.')
} finally {
  await browser.close()
  if (server) await server.close()
}
