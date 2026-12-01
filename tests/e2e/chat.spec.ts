import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * 聊天页冒烟：进入页面 → 新建会话 → 发送 → 流式渲染 → 重新加载后消息仍在。
 * 用演示模式（config.json 里 demoMode=true）让主进程返回固定文本，不访问真实模型。
 */
let app: ElectronApplication
let main: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kanshan-chat-e2e-'))
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ demoMode: true }), 'utf-8')
  app = await electron.launch({
    args: [resolve('out/main/index.js')],
    env: {
      ...process.env,
      KS_USER_DATA: userData,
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

test('聊天页可以发送并流式收到回答', async () => {
  await main.getByRole('button', { name: /^和看山聊天/ }).click()
  await expect(main.getByRole('heading', { name: '和看山聊天' })).toBeVisible()

  await main.getByRole('button', { name: '新建对话' }).click()
  const input = main.getByLabel('聊天输入')
  await input.fill('你好，看山')
  await input.press('Enter')

  await expect(main.locator('.msg-user .msg-bubble')).toHaveText('你好，看山')
  await expect(main.locator('.msg-assistant .msg-bubble').last()).toContainText('本地示例回答', {
    timeout: 15_000
  })
  // 等生成真正结束（停止按钮消失）再进入下一条用例，避免消息还没落库就被重载打断
  await expect(main.getByRole('button', { name: '停止' })).toHaveCount(0, { timeout: 15_000 })
  await expect(main.locator('.chat-item')).toHaveCount(1)
})

test('重新加载后会话与消息仍在', async () => {
  await main.reload()
  await main.waitForLoadState('domcontentloaded')
  await main.getByRole('button', { name: /^和看山聊天/ }).click()
  await expect(main.locator('.msg-assistant .msg-bubble').last()).toContainText('本地示例回答', {
    timeout: 15_000
  })
  await expect(main.locator('.msg-user .msg-bubble')).toHaveText('你好，看山')
})

test('删除会话用应用内确认弹窗', async () => {
  await main.getByLabel(/删除对话/).first().click()
  const dialog = main.getByRole('dialog')
  await expect(dialog).toBeVisible()

  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(main.locator('.chat-item')).toHaveCount(1)

  await main.getByLabel(/删除对话/).first().click()
  await main.getByRole('dialog').getByRole('button', { name: '删除对话' }).click()
  await expect(main.locator('.chat-item')).toHaveCount(0)
  await expect(main.getByText(/还没有对话/)).toBeVisible()
})