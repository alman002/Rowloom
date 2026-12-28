import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { parseCSV } from '../src/csv.js'
let browser
before(async () => {
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
})
after(async () => browser?.close())
async function app(t, mobile = false) {
  const p = await browser.newPage({
    offline: true,
    locale: mobile ? 'ru' : 'en',
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 375, height: 812 } : { width: 1280, height: 900 },
  })
  p.setDefaultTimeout(7000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Unexpected network request')
  })
  t.after(async () => {
    await p.close()
    assert.deepEqual(errors, [])
  })
  await p.goto(new URL('../docs/index.html', import.meta.url).href)
  await p.waitForSelector('.columns.head')
  return p
}
const click = (p, action) => p.locator(`[data-do="${action}"]`).first().click()
async function open(p, text, name = 'private.csv') {
  await p.setInputFiles('#file', { name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await p.waitForSelector('main:not([aria-busy])')
}
async function save(p, action) {
  const pending = p.waitForEvent('download')
  await click(p, 'export')
  await click(p, action)
  return readFile(await (await pending).path(), 'utf8')
}
test('inspect a chart point, switch chart, edit one record and undo', async (t) => {
  const p = await app(t)
  assert.ok((await p.locator('#plotSvg circle').count()) > 350)
  const point = await p.locator('#plotSvg circle').first().boundingBox()
  await p.mouse.click(point.x + point.width / 2, point.y + point.height / 2)
  await p.waitForSelector('#cells')
  await p.fill('#cell0', '99')
  await click(p, 'commitRow')
  await click(p, 'undo')
  assert.equal(await p.locator('[data-do=undo]').count(), 0)
  await click(p, 'hist')
  assert.equal(await p.locator('#plotSvg rect').count(), 16)
  await p.selectOption('#axisX', '2')
  assert.equal(await p.locator('#plotSvg rect').count(), 3)
  await click(p, 'column')
  assert.match(await p.innerText('dialog'), /Median/)
})
test('preview is reversible and duplicates are removed from the export', async (t) => {
  const p = await app(t)
  await click(p, 'clean')
  assert.match(await p.innerText('#preview'), /408/)
  await click(p, 'apply')
  assert.equal(parseCSV(await save(p, 'download')).rows.length, 408)
  await click(p, 'undo')
  assert.equal(parseCSV(await save(p, 'download')).rows.length, 420)
})
test('CSV import, escaping, spreadsheet protection, report privacy and a failed import', async (t) => {
  const p = await app(t)
  await open(p, 'private_name;score\n"=1+1";2\n"<img src=x>";4')
  assert.equal(await p.innerText('h1'), 'private.csv')
  assert.equal(await p.locator('img').count(), 0)
  const report = await save(p, 'report')
  assert.equal(JSON.parse(report).rows, 2)
  assert.doesNotMatch(report, /private|score|img|1\+1/)
  const csv = parseCSV(await save(p, 'download'))
  assert.equal(csv.rows[0][0], "'=1+1")
  assert.equal(csv.delimiter, ';')
  await open(p, 'name,age\nbad,entry,more', 'invalid.csv')
  await p.waitForSelector('#status.error')
  assert.equal(await p.innerText('h1'), 'private.csv')
})
test('search survives language changes and exporting zero matches is blocked', async (t) => {
  const p = await app(t)
  await click(p, 'rows')
  await p.fill('#search', 'BT-1001')
  await click(p, 'lang')
  assert.equal(await p.inputValue('#search'), 'BT-1001')
  assert.equal(parseCSV(await save(p, 'download')).rows.length, 1)
  await p.fill('#search', 'no-such-ride')
  await click(p, 'export')
  assert.equal(await p.isDisabled('[data-do=download]'), true)
})
test('Russian mobile interface handles flagged row filters and column stats', async (t) => {
  const p = await app(t, true)
  assert.equal(await p.getAttribute('html', 'lang'), 'ru')
  for (const action of ['flagged', 'grid', 'column', 'showDist', 'clean']) {
    await click(p, action)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= 375), true, action)
    if (action === 'flagged') assert.match(await p.innerText('#matches'), /64 \/ 420/)
  }
})
