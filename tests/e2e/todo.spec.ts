import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * 待办主路径：添加 → 勾选 → 管理面板里删除 → 回到空态。
 * 覆盖最容易回归的交互，避免只靠人工走查。
 */
let app: ElectronApplication
let main: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kanshan-todo-e2e-'))
  app = await electron.launch({
    args: [resolve('out/main/index.js')],
    env: {
      ...process.env,
      KS_USER_DATA: userData,
      // 确保走打包后的静态资源，而不是 dev server
      ELECTRON_RENDERER_URL: ''
    }
  })
  main = await app.firstWindow()
  await main.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app?.close().catch(() => {})
  try {
    rmSync(userData, { recursive: true, force: true })
  } catch {
    /* 临时目录清理失败不影响结果 */
  }
})

test('今日待办可以添加、勾选并在管理面板里删除', async () => {
  const card = main.locator('.goal-card')
  await expect(card).toBeVisible()

  // 新库应当是空态
  await expect(card.locator('.todo-empty')).toBeVisible()

  const input = card.getByPlaceholder('再加一件今天想做的事…')
  await input.fill('读完那篇讲索引的文章')
  await card.getByRole('button', { name: '添加待办' }).click()

  const row = card.locator('.todo-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('读完那篇讲索引的文章')
  // 空态消失，进度文案切到 0 / 1
  await expect(card.locator('.todo-empty')).toHaveCount(0)
  await expect(card.locator('.goal-stat')).toContainText('0')

  // 勾选后该行带 is-done，进度变 1
  await card.getByRole('button', { name: '标记完成' }).click()
  await expect(row).toHaveClass(/is-done/)
  await expect(card.locator('.goal-stat')).toContainText('1')

  // 打开管理面板，删除这条待办
  await card.getByRole('button', { name: '管理待办' }).click()
  const sheet = main.getByRole('dialog', { name: '管理待办' })
  await expect(sheet).toBeVisible()
  // 已勾选的条目落在默认折叠的「已完成」分组里，先展开再删
  await sheet.getByRole('button', { name: /已完成/ }).click()
  await sheet.getByRole('button', { name: '删除待办' }).click()

  // 面板里今天不再有待办
  await expect(sheet.locator('.sheet-row')).toHaveCount(0)
  await sheet.getByRole('button', { name: '完成', exact: true }).click()
  await expect(sheet).toHaveCount(0)

  // 卡片回到空态
  await expect(card.locator('.todo-empty')).toBeVisible()
  await expect(card.locator('.todo-row')).toHaveCount(0)
})