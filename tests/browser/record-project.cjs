// 在本地 Vite preview 和独立 Playwright 环境中运行。每个场景均使用全新浏览器上下文。
const { chromium, webkit } = require('playwright')
const assert = require('node:assert/strict')

const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'

async function check(browser, width, height, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme, reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  try {
    await page.goto(base + 'record')
    const time = page.getByLabel('时间', { exact: true })
    const project = page.getByLabel('项目', { exact: true })
    const suggestions = page.getByRole('group', { name: '项目推荐' })
    const clear = page.getByRole('button', { name: '清除时间' })
    await time.fill('12:23')
    await project.fill('新项目')
    await suggestions.waitFor()
    await clear.scrollIntoViewIfNeeded()
    const box = await clear.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    // 覆盖旧实现失焦 150ms 后移动按钮的窗口。
    await page.waitForTimeout(250)
    const pressed = await clear.boundingBox()
    await page.mouse.up()
    assert.equal(pressed.y, box.y)
    assert.equal(await time.inputValue(), '')
    await suggestions.waitFor({ state: 'hidden' })
    // 保存一笔合成数据，重新打开后验证真实项目推荐和键盘导航。
    await page.locator('.cl-keypad-key[aria-label="5"]').click()
    await page.locator('.cl-save-button').click()
    await page.locator('.cl-field-card').waitFor({ state: 'hidden' })
    await page.locator('.cl-row-main').first().click()
    await project.focus()
    const tag = suggestions.getByRole('button').first()
    await tag.waitFor()
    await page.keyboard.press('Tab')
    // WebKit 的默认键盘设置可能直接跳过普通按钮。
    if (await page.evaluate(() => document.activeElement.matches('.cl-project-tag'))) {
      assert.equal(await suggestions.isVisible(), true)
      await page.keyboard.press('Tab')
    } else {
      assert.equal(browser.browserType().name(), 'webkit')
    }
    await suggestions.waitFor({ state: 'hidden' })
    await project.fill('新项')
    await tag.focus()
    await page.keyboard.press('Enter')
    assert.equal(await project.inputValue(), '新项目')
    await suggestions.waitFor({ state: 'hidden' })
    await project.fill('新项')
    await tag.click()
    assert.equal(await project.inputValue(), '新项目')
    await suggestions.waitFor({ state: 'hidden' })
    console.log(browser.browserType().name(), width, colorScheme, 'OK')
  } finally {
    await page.close()
  }
}

async function run() {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    try {
      for (const [w, h] of [
        [430, 932],
        [390, 844],
        [375, 812],
        [320, 568],
      ]) {
        for (const theme of ['light', 'dark']) await check(browser, w, h, theme)
      }
    } finally {
      await browser.close()
    }
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
