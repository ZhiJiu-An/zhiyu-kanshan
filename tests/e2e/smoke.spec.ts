import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * 冒烟级别：验证打包产物能启动、主窗口与桌宠窗口都在、主要页面能切换。
 * 不覆盖业务细节（那部分靠 src/**\/*.test.ts 的单测）。
 */
let app: ElectronApplication
let main: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kanshan-e2e-'))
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

test('主窗口可以启动并显示导航', async () => {
  await expect(main).toHaveTitle(/看山/)
  for (const label of ['今日工作台', '发现与问答', '我的知识', '看山伙伴', '阅读足迹']) {
    // 「我的知识」按钮里还有数量角标，所以用前缀匹配
    await expect(main.getByRole('button', { name: new RegExp(`^${label}`) })).toBeVisible()
  }
})

test('可以切换主要页面', async () => {
  await main.getByRole('button', { name: /^发现与问答/ }).click()
  await expect(main.getByRole('heading', { name: '发现', exact: true })).toBeVisible()

  await main.getByRole('button', { name: /^看山伙伴/ }).click()
  await expect(main.getByRole('heading', { name: '你好，我是你的看山' })).toBeVisible()

  await main.getByRole('button', { name: /^阅读足迹/ }).click()
  await expect(main.getByRole('heading', { name: '每一步小小的探索，都算数' })).toBeVisible()
})

test('桌宠窗口独立存在且渲染出形象', async () => {
  await expect.poll(() => app.windows().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2)
  const pet = app.windows().find((w) => w.url().includes('pet.html'))
  expect(pet, '未找到桌宠窗口').toBeTruthy()
  await expect(pet!.locator('.pet-root')).toBeVisible()
  // 桌宠窗口不应该是白板：至少渲染出一个形象
  await expect(pet!.locator('.pet-avatar-slot')).toBeVisible()
})
