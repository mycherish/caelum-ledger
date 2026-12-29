// 在本地 Vite preview 和独立 Playwright 环境中运行。每个场景均使用全新浏览器上下文。
const { chromium, webkit } = require('playwright')
const assert = require('node:assert/strict')

const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'
const PROJECT = '新项目超长名称用于窄屏横向滚动测试显示完整名称'

async function check(browser, width, height, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme, reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  try {
    await page.goto(base + 'record')
    const amount = page.getByLabel('金额', { exact: true })
    const time = page.getByLabel('时间', { exact: true })
    const project = page.getByLabel('项目', { exact: true })
    const suggestions = page.getByRole('group', { name: '项目推荐' })
    const clear = page.getByRole('button', { name: '清除时间' })
    // 先保存一条历史项目；新规格下空输入没有历史时不显示推荐面板。
    await amount.fill('5')
    await project.fill(PROJECT)
    await page.locator('.cl-save-button').click()
    await page.locator('.cl-field-card').waitFor({ state: 'hidden' })
    // 重新打开这笔账单，在编辑态验证推荐。
    await page.locator('.cl-row-main').first().click()
    await time.fill('12:23')
    await project.focus()
    await suggestions.waitFor()

    // 单行横向胶囊：最多 3 个、不换行、36px 高、8px 间距、窄屏可横向滚动。
    const layout = await suggestions.evaluate((el) => {
      const style = getComputedStyle(el)
      const tag = el.querySelector('.cl-project-tag')
      return {
        flexWrap: style.flexWrap,
        overflowX: style.overflowX,
        columnGap: style.columnGap,
        tagHeight: tag ? tag.getBoundingClientRect().height : 0,
        count: el.querySelectorAll('.cl-project-tag').length,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }
    })
    assert.equal(layout.flexWrap, 'nowrap')
    assert.equal(layout.overflowX, 'auto')
    assert.equal(layout.columnGap, '8px')
    assert.ok(layout.count >= 1 && layout.count <= 3, '最多显示 3 个项目')
    assert.ok(layout.tagHeight >= 34 && layout.tagHeight <= 38, `胶囊高度应在 34–38px，实际 ${layout.tagHeight}`)
    if (width <= 390) {
      assert.ok(layout.scrollWidth > layout.clientWidth, '窄屏长名称应产生横向滚动')
      const scrolled = await suggestions.evaluate((el) => { el.scrollLeft = 9999; return el.scrollLeft })
      assert.ok(scrolled > 0, '推荐胶囊行应可横向滚动')
    }

    // 覆盖旧实现失焦 150ms 后移动按钮的窗口：按住清除时间按钮期间布局不被挤动。
    await clear.scrollIntoViewIfNeeded()
    const box = await clear.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(250)
    const pressed = await clear.boundingBox()
    await page.mouse.up()
    assert.equal(pressed.y, box.y)
    assert.equal(await time.inputValue(), '')
    await suggestions.waitFor({ state: 'hidden' })

    // pointerdown 历史标签：输入框保持焦点、推荐不移除、click 正常选中并保持焦点。
    await project.focus()
    await suggestions.waitFor()
    const tag = suggestions.getByRole('button').first()
    await tag.waitFor()
    const tagBox = await tag.boundingBox()
    await page.mouse.move(Math.min(tagBox.x + 20, width - 20), tagBox.y + tagBox.height / 2)
    await page.mouse.down()
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '项目')
    assert.equal(await suggestions.isVisible(), true)
    await page.mouse.up()
    assert.equal(await project.inputValue(), PROJECT)
    await suggestions.waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '项目')

    // 再次聚焦可以重新显示推荐。
    await project.blur()
    await suggestions.waitFor({ state: 'hidden' })
    await project.focus()
    await suggestions.waitFor()

    // 键盘导航：Tab 进入推荐，再按 Tab 离开推荐后隐藏。
    await page.keyboard.press('Tab')
    if (await page.evaluate(() => document.activeElement?.matches('.cl-project-tag'))) {
      assert.equal(await suggestions.isVisible(), true)
      await page.keyboard.press('Tab')
    } else {
      assert.equal(browser.browserType().name(), 'webkit')
    }
    await suggestions.waitFor({ state: 'hidden' })

    // 搜索 + Enter 选择。
    await project.fill('新项')
    const enterTag = suggestions.getByRole('button').first()
    await enterTag.waitFor()
    await enterTag.focus()
    await page.keyboard.press('Enter')
    assert.equal(await project.inputValue(), PROJECT)
    await suggestions.waitFor({ state: 'hidden' })

    // 再次搜索 + 点击选择。
    await project.fill('新项')
    const clickTag = suggestions.getByRole('button').first()
    await clickTag.waitFor()
    await clickTag.click()
    assert.equal(await project.inputValue(), PROJECT)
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
