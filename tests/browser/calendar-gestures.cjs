// 与 calendar-session 共用本地预览。Chromium 注入触摸轨迹，WebKit 使用鼠标轨迹和触屏轻点。
const { chromium, webkit } = require('playwright')
const assert = require('node:assert/strict')
const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'

async function check(engine, options) {
  const browser = await engine.launch(options)
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'no-preference',
    })
    p.setDefaultTimeout(4500)
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    const cdp = engine === chromium && await p.context().newCDPSession(p)
    const wait = ms => p.waitForTimeout(ms)
    const tap = selector => p.locator(selector).first().tap()
    const box = selector => p.locator(selector).first().boundingBox()
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const amount = p.locator('#cl-amount-input')
    const cells = p.locator('[data-date]')
    const current = () => cells.first().getAttribute('data-date')
    const dock = '.cl-tabbar'
    const grip = 'dialog[open] .record-grip'
    const toggle = '.controls [aria-expanded]'
    async function drag(selector, dx, dy, { x, inspect, cancel, hold, reverse } = {}) {
      const rect = await box(selector)
      assert.ok(rect, selector)
      const a = x ?? Math.round(rect.x + rect.width / 2)
      const b = Math.round(rect.y + rect.height / 2)
      if (cdp) await touch('touchStart', [{ x: a, y: b }])
      else {
        await p.mouse.move(a, b)
        await p.mouse.down()
      }
      if (hold) await wait(570)
      async function move(f) {
        const point = { x: a + dx * f, y: b + dy * f }
        if (cdp) await touch('touchMove', [point])
        else await p.mouse.move(point.x, point.y)
        await wait(20)
      }
      if (!hold) {
        for (let i = 1; i <= 5; i++) await move(i / 5)
        if (reverse) await move(0)
      }
      if (inspect) await inspect()
      if (cdp) await touch(cancel ? 'touchCancel' : 'touchEnd', [])
      else await p.mouse.up()
      await wait(350)
    }
    await p.clock.setFixedTime(new Date('2026-12-31T04:00:00Z'))
    await p.goto(base)
    await p.waitForSelector('.ledger-empty')
    await p.waitForSelector('.gesture-guide')
    assert.match(await p.locator('.gesture-guide').innerText(), /左滑/)
    await p.waitForFunction(() => document.querySelector('.cl-scroll').getBoundingClientRect().x < -15)
    await tap('.ledger-empty .cl-empty-title')
    assert.equal(await p.locator('.gesture-guide').count(), 0)
    assert.equal((await box('.cl-scroll')).x, 0)
    const y = (await box(toggle)).y
    await drag('.weekdays', 0, 80, { inspect: async () => {
      const delta = (await box(toggle)).y - y
      assert.ok(delta > 45 && delta < 115, '展开跟手 ' + delta)
    } })
    assert.equal(await cells.count(), 35)
    await drag(toggle, 0, -22)
    assert.equal(await cells.count(), 35)
    await drag(toggle, 0, -80)
    assert.equal(await cells.count(), 7)
    const first = await current()
    await drag('.dates', -85, 0, { reverse: true })
    assert.equal(await current(), first)
    if (cdp) {
      await drag('.dates', -85, 0, { cancel: true })
      assert.equal(await current(), first)
    }
    await drag('.dates', -85, 0)
    assert.notEqual(await current(), first)
    assert.equal(await p.locator('[data-date][aria-pressed=true]').count(), 0)
    await drag('.dates', 85, 0)
    assert.equal(await current(), first)
    await tap(toggle)
    await wait(350)
    await drag('.dates', 80, 0)
    assert.equal((await current()).slice(0, 7), '2026-10')
    await drag('.dates', -80, 0)
    await tap(toggle)
    await wait(350)
    console.log(engine.name(), '周月切换、展开跟手、未达阈值回弹与反向取消通过')
    const top = (await box(dock)).y
    await drag(dock, 0, -78, { inspect: () => p.evaluate(() => window.dispatchEvent(new Event('blur'))) })
    assert.equal(await p.locator('dialog[open]').count(), 0)
    await drag(dock, 0, -18)
    assert.equal(await p.locator('dialog[open]').count(), 0)
    assert.equal((await box(dock)).y, top)
    for (const x of [85, 195, 300]) {
      await drag(dock, 0, -90, { x, inspect: async () => {
        assert.ok((await box(dock)).y < top - 10)
      } })
      assert.ok(await amount.evaluate(el => document.activeElement === el), '上划聚焦 ' + x)
      await p.keyboard.type('12.30')
      assert.equal(await amount.inputValue(), '12.30')
      await drag(grip, 0, 245)
      assert.equal(await p.locator('.cl-discard-keep').count(), 0)
      await drag(grip, 0, 245)
      await tap('.cl-discard-keep')
      assert.equal(await amount.inputValue(), '12.30')
      if (x === 300) await tap('.cl-save-button')
      else {
        await tap('.cl-sheet-cancel')
        await tap('.cl-discard-confirm')
      }
      await p.waitForSelector(dock)
      await wait(250)
    }
    console.log(engine.name(), 'Dock 三区上划聚焦、首位输入、先退键盘再保护草稿通过')
    await p.waitForSelector('.cl-row-main')
    await drag('.cl-row-main', -24, -23)
    assert.equal(await p.locator('dialog[open]').count(), 0)
    await drag('.cl-row-main', 130, 0)
    assert.ok(p.url().endsWith('/caelum-ledger/'))
    await drag('.cl-row-main', -80, 0, { inspect: () => wait(150) })
    assert.equal(await p.locator('.cl-scroll').count(), 1)
    assert.ok(p.url().endsWith('/caelum-ledger/'))
    await drag('.cl-row-main', -130, 4, { inspect: async () => {
      const a = await box('.cl-scroll:not([inert])')
      const b = await box('.cl-scroll[inert]')
      assert.ok(Math.abs(a.x + 130) < 3 && Math.abs(b.x - a.x - a.width) < 2)
      const dot = await box('.pager-dots i')
      assert.ok(dot.width > 6 && dot.width < 18)
    } })
    await p.waitForSelector('.stats-overview')
    await drag('.stats-overview', -145, 0)
    assert.ok(p.url().endsWith('/statistics'))
    await drag('.trend', 110, 0)
    assert.ok(p.url().endsWith('/statistics'))
    await drag('.stats-overview', 135, 0)
    await p.waitForSelector('.cl-row-main')
    await drag('.cl-tab:first-child', 0, 0, { hold: true })
    await p.waitForSelector('[aria-label="启用快捷手势"]')
    await tap('.gesture-options summary')
    const calendar = p.getByRole('switch', { name: /左右滑日历/ })
    await calendar.uncheck()
    await p.reload()
    await tap('.gesture-options summary')
    assert.equal(await calendar.isChecked(), false)
    assert.equal(await p.locator('.cl-tabbar.quick').count(), 1)
    await tap('[aria-label="启用快捷手势"]')
    await tap('.cl-tab:first-child')
    await p.waitForSelector('.cl-row-main')
    await drag(dock, 0, -90)
    assert.equal(await p.locator('dialog[open]').count(), 0)
    await tap('.cl-fab')
    await p.waitForSelector('dialog[open]')
    await tap('.cl-sheet-cancel')
    await p.waitForSelector(dock)
    assert.deepEqual(errors, [])
    console.log(engine.name(), '行滑动、图表隔离、统计返回、长按、关闭手势保留点击通过')
  } finally {
    await browser.close()
  }
}
async function main() {
  await check(chromium)
  await check(webkit, process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {})
}
main().catch(error => { console.error(error); process.exitCode = 1 })
