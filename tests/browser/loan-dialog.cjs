// 使用本地 Vite preview 和独立的 Playwright 环境。每个尺寸只写入隔离上下文的合成数据。
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'

async function checkPicker(page, input, mobile) {
  const { width, height } = await input.boundingBox()
  assert.ok(height >= 44)
  for (const position of [
    { x: 8, y: height / 2 },
    { x: width / 2, y: height / 2 },
    { x: width - 8, y: 2 },
  ]) {
    if (mobile) await input.tap({ position })
    else await input.click({ position })
    assert.ok(await input.evaluate((el) => el.matches(':open')), '点击日期框应打开原生日历')
    await page.keyboard.press('Escape')
    assert.ok(await page.getByRole('dialog').isVisible(), '第一次 Esc 应只关闭日历')
  }
}

async function checkFailedSave(page, opener, message) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '保存' }).click()
  const error = dialog.getByRole('alert')
  await error.waitFor()
  assert.match(await error.innerText(), message)
  assert.ok(await error.evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await opener.evaluate((el) => el === document.activeElement))
}

async function check(browser, width, height, colorScheme) {
  const mobile = width < 768
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(5000)
  try {
    await page.goto(base + 'settings')
    await page.getByRole('switch', { name: '借贷管理' }).check()
    await page.getByRole('link', { name: '账本', exact: true }).click()
    await page.getByRole('link', { name: /借贷管理/ }).click()
    const lend = page.getByRole('button', { name: '借出一笔' }).first()
    await lend.click()
    const dialog = page.getByRole('dialog')
    assert.ok(await dialog.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth))
    const date = page.getByLabel('借出日期', { exact: true })
    const due = page.getByLabel('预计归还日期（可选）')
    await checkPicker(page, date, mobile)
    await checkPicker(page, due, mobile)
    const value = await date.inputValue()
    await due.fill(value)
    const clear = page.getByRole('button', { name: '清除预计归还日期' })
    const box = await clear.boundingBox()
    assert.ok(box.width >= 44 && box.height >= 44)
    assert.ok(box.y + box.height <= (await due.boundingBox()).y, '清除按钮不应覆盖预计归还日期')
    await checkPicker(page, due, mobile)
    assert.equal(await due.inputValue(), value)
    if (mobile) await clear.tap()
    else await clear.click()
    assert.equal(await due.inputValue(), '')
    assert.ok(await due.evaluate((el) => el === document.activeElement && !el.matches(':open')))
    await checkFailedSave(page, lend, /借款人不能为空/)

    await lend.click()
    await page.getByLabel('借款人').fill('测试借款人')
    await page.getByLabel('借出金额（元）').fill('100')
    await page.getByRole('button', { name: '保存' }).click()
    const repay = page.getByRole('button', { name: '记录归还' })
    await repay.click()
    await checkPicker(page, page.getByLabel('归还日期', { exact: true }), mobile)
    await page.getByLabel('归还金额（元）').fill('0')
    await checkFailedSave(page, repay, /归还金额/)
    console.log('Chromium', width, colorScheme, 'OK')
  } finally {
    await page.close()
  }
}

async function run() {
  const browser = await chromium.launch()
  try {
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [390, 844],
      [430, 932],
      [1280, 800],
    ]) {
      for (const theme of ['light', 'dark']) await check(browser, width, height, theme)
    }
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
