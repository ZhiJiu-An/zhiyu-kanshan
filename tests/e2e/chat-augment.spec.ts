import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * 聊天增强冒烟：选一张知识卡 → 提问 → 回答里带参考 → 重载后参考仍在。
 * 卡直接写进 IndexedDB，避免依赖发现页的抓取链路；模型仍走演示模式。
 */
let app: ElectronApplication
let main: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kanshan-augment-e2e-'))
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

const CARD_TITLE = '注意力机制'

/** 直接往 IndexedDB 播一张卡：不经过发现页，单测只关心引用链路 */
async function seedCard(page: Page) {
  await page.evaluate(async (title) => {
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open('kanshan-zhiyu')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => fail(req.error)
    })
    await new Promise<void>((ok, fail) => {
      const tx = db.transaction('cards', 'readwrite')
      tx.objectStore('cards').put({
        id: 'e2e-card-1',
        title,
        conclusion: '按相关性分配权重',
        points: ['Q 查 K', 'softmax 归一'],
        excerpt: '节选',
        source: { author: '', platform: 'zhihu', url: '', snapshot: { voteUp: 0, comment: 0, savedAt: 1 } },
        baseId: 'tech',
        tags: ['深度学习'],
        note: '',
        confidence: 1,
        originalAlive: true,
        createdAt: 1,
        updatedAt: 1
      })
      tx.oncomplete = () => ok()
      tx.onerror = () => fail(tx.error)
    })
    db.close()
  }, CARD_TITLE)
}

test('选卡提问后回答带知识卡参考，重载后仍在', async () => {
  await main.getByRole('button', { name: /^和看山聊天/ }).click()
  await expect(main.getByRole('heading', { name: '和看山聊天' })).toBeVisible()

  await main.getByRole('button', { name: '新建对话' }).click()
  // 新建会话会先打开数据库，之后再播种卡片，避免库还没建出来
  await seedCard(main)

  await main.getByRole('button', { name: '引用知识卡' }).click()
  const picker = main.getByRole('dialog', { name: '选择要引用的知识卡' })
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: new RegExp(CARD_TITLE) }).click()
  await expect(picker.getByText('已选 1/3')).toBeVisible()
  await picker.getByRole('button', { name: '关闭选择器' }).click()

  // 选完立刻变成输入区上方的标签
  await expect(main.locator('.chat-chip')).toContainText(CARD_TITLE)

  const input = main.getByLabel('聊天输入')
  await input.fill('这张卡讲的是什么')
  await input.press('Enter')

  await expect(main.locator('.msg-assistant .msg-bubble').last()).toContainText('本地示例回答', {
    timeout: 15_000
  })
  await expect(main.locator('.msg-assistant .chat-refs').last()).toContainText('知识卡')
  await expect(main.locator('.msg-assistant .chat-refs').last()).toContainText(CARD_TITLE)
  await expect(main.getByRole('button', { name: '停止' })).toHaveCount(0, { timeout: 15_000 })

  // 重载：会话、输入区标签、消息内参考都应该从库里恢复
  await main.reload()
  await main.waitForLoadState('domcontentloaded')
  await main.getByRole('button', { name: /^和看山聊天/ }).click()

  await expect(main.locator('.msg-assistant .chat-refs').last()).toContainText(CARD_TITLE, {
    timeout: 15_000
  })
  await expect(main.locator('.chat-chip')).toContainText(CARD_TITLE)
})
