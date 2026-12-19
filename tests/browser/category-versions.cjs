const { chromium } = require('playwright')
const url = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173) + '/caelum-ledger/'
const fs = require('fs')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const oldDist = process.env.V4_DIST
assert(oldDist, 'V4_DIST 指向 6296b84 的独立生产构建目录')
async function run() {
  const browser = await chromium.launch({ headless: true })
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
    ctx.setDefaultTimeout(3500)
    const legacy = await ctx.newPage(),
      current = await ctx.newPage()
    // 只在旧标签页替换页面和静态资源，两个版本使用同源的临时 IndexedDB。
    await legacy.route(url + '**', (r) => {
      const path = new URL(r.request().url()).pathname.replace('/caelum-ledger/', '')
      return r.fulfill({ path: join(oldDist, path === 'settings' ? 'index.html' : path) })
    })
    const backup = async (p) => {
      const done = p.waitForEvent('download')
      await p.getByText('备份账本', { exact: true }).click()
      return fs.readFileSync(await (await done).path())
    }
    const manager = (p) => p.getByText('分类管理', { exact: true }).first().click()
    const row = (p) => p.locator('[data-category-id="expense-12"]')
    const toggle = (p) => p.locator('input[role=switch]')
    await legacy.goto(url + 'settings')
    const file = await backup(legacy)
    assert.equal(JSON.parse(file).categories.length, 17)
    await current.goto(url + 'settings')
    assert.equal(JSON.parse(await backup(current)).categories.length, 19)
    await manager(legacy)
    await row(legacy).click()
    assert.equal(await toggle(legacy).count(), 1)
    await toggle(legacy).uncheck({ force: true })
    await legacy.locator('button[form=category-editor]').click()
    await row(legacy).waitFor()
    assert.match(await row(legacy).innerText(), /已停用/)
    await manager(current)
    await row(current).click()
    assert.equal(await toggle(current).count(), 1)
    assert.equal(await toggle(current).isChecked(), false)
    await toggle(current).check({ force: true })
    await current.locator('button[form=category-editor]').click()
    await row(current).waitFor()
    assert(!/已停用/.test(await row(current).innerText()))
    await row(current).click()
    assert.equal(await toggle(current).count(), 0)
    await current.keyboard.press('Escape')
    await row(current).waitFor()
    await current.locator('button.add').click()
    await current.locator('#category-name').fill('我的草稿')
    console.log('recover/relock ok')
    await legacy.keyboard.press('Escape')
    await legacy.locator('dialog[open]').waitFor({ state: 'hidden' })
    await legacy
      .locator('input[accept*="json"]')
      .setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: file })
    await legacy.locator('.restore-check input').check()
    await legacy.locator('.dialog-button-danger').click()
    await legacy.locator('.restore-dialog').waitFor({ state: 'hidden' })
    await current.waitForFunction(async () => {
      const conn = await new Promise((resolve) => {
        const req = indexedDB.open('caelum-ledger')
        req.onsuccess = () => resolve(req.result)
      })
      try {
        return await new Promise((resolve) => {
          const req = conn.transaction('categories').objectStore('categories').count()
          req.onsuccess = () => resolve(req.result === 19)
        })
      } finally {
        conn.close()
      }
    })
    assert.equal(await current.locator('#category-name').inputValue(), '我的草稿')
    console.log('legacy restore, live check and intact draft OK')
    await current.locator('dialog[open] .cl-sheet-cancel').first().click()
    await current.locator('.abandon').click()
    await current.reload()
    const after = JSON.parse(await backup(current))
    assert.equal(after.categories.length, 19)
    assert.equal(after.categories.filter((x) => x.defaultOrigin === 'v5').length, 2)
    console.log('reopened', after.categories.length)
    await legacy.close()
    await manager(current)
    await current.locator('button.add').click()
    await current.locator('#category-name').fill('保留草稿')
    // 仅在隔离浏览器中模拟后续版本触发 versionchange，检查旧页面不刷新、不写入。
    const second = await ctx.newPage()
    await second.goto(url + 'settings')
    await second.locator('.setting-row').first().waitFor()
    await second.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('caelum-ledger', 51)
          req.onsuccess = () => {
            req.result.close()
            resolve()
          }
          req.onerror = () => reject(req.error)
        }),
    )
    await current
      .getByText(/账本版本已变化/)
      .first()
      .waitFor()
    assert.equal(await current.locator('#category-name').inputValue(), '保留草稿')
    await current.locator('button[form=category-editor]').click()
    await current.locator('.save-error').first().waitFor()
    assert.equal(await current.locator('#category-name').inputValue(), '保留草稿')
    console.log('stale guarded, draft preserved')
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
