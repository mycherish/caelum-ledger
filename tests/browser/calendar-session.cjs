// 与其他浏览器用例共用本地 Vite preview 和外部 Playwright。每轮使用独立、空白的浏览器上下文。
const { chromium, webkit } = require('playwright')
const assert = require('node:assert/strict')

const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'

async function check(engine, options) {
  const browser = await engine.launch(options)
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      timezoneId: 'Asia/Shanghai', locale: 'zh-CN', reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(6000)
    await page.clock.setFixedTime(new Date('2026-12-31T04:00:00Z'))
    await page.goto(base)
    const amount = page.locator('#cl-amount-input')
    const tap = selector => page.locator(selector).first().tap()
    const open = async () => {
      await tap('.cl-fab')
      await amount.waitFor({ state: 'visible' })
      assert.ok(await amount.evaluate(el => document.activeElement === el))
    }
    const stats = '.cl-tab:last-child'
    const ledger = '.cl-tab:first-child'
    const settings = '.top-action[aria-label="设置"]'
    const date = '[data-date="2026-12-30"]'
    await page.waitForSelector('.ledger-empty')
    await tap(date)
    await open()
    assert.equal(await page.locator('dialog[open] input[type=date]').first().inputValue(), '2026-12-30')
    await page.keyboard.type('12.30')
    await page.getByLabel('项目', { exact: true }).fill('出行')
    await page.waitForURL('**/record')
    await page.evaluate(() => history.back())
    await page.waitForSelector('.cl-discard-keep')
    await tap('.cl-discard-keep')
    assert.equal(await amount.inputValue(), '12.30')
    await tap('.cl-save-button')
    await page.waitForSelector('.cl-row-main')
    await tap('.privacy-toggle')
    const contents = await page.locator('.cl-page').evaluate(el => el.outerHTML)
    assert.doesNotMatch(contents, /12\.30|12\.3 元/)
    await tap(stats)
    await page.waitForSelector('.cl-empty-title')
    assert.equal(await page.locator('.stats-overview').count(), 0)
    await tap(ledger)
    await tap('.privacy-toggle')
    await tap('.controls [aria-expanded]')
    await tap(stats)
    await page.getByLabel('搜索项目').fill('出行')
    await tap(settings)
    await tap('[aria-label="返回上一页"]')
    await page.waitForSelector('.project-panel')
    assert.equal(await page.getByLabel('搜索项目').inputValue(), '出行')
    await tap(ledger)
    await page.waitForSelector(date + '[aria-pressed=true]')
    assert.equal(await page.locator('[data-date]').count(), 35)
    await tap(settings)
    await page.getByRole('switch', { name: '借贷管理' }).check()
    await tap('a[href$="/loans"]')
    await page.waitForSelector('.loans-page')
    await tap(ledger)
    await page.waitForSelector('.loan-summary-card')
    await tap('.loan-summary-card')
    await page.waitForSelector('.loans-page')
    await tap(ledger)
    await page.waitForSelector('.cl-row-main')
    for (let i = 0; i < 20; i++) {
      await open()
      await page.keyboard.type('12.30')
      assert.equal(await amount.inputValue(), '12.30')
      await tap('.cl-sheet-cancel')
      await tap('.cl-discard-confirm')
      await page.waitForSelector('.cl-fab')
    }
    assert.equal(await page.locator('.cl-row-main').count(), 1)
    console.log(engine.name(), '日历、系统返回、隐私、项目、借贷及 20 次输入验证通过')
  } finally {
    await browser.close()
  }
}

async function main() {
  await check(chromium)
  await check(webkit, process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {})
}
main().catch(error => { console.error(error); process.exitCode = 1 })
