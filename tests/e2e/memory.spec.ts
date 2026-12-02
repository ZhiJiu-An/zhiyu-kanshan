import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * 长期记忆冒烟：伙伴页展示记忆、删除单条、分类开关持久化。
 * 记忆用 IndexedDB 直接播种，避免依赖模型是否恰好给出提议。
 */
let app: ElectronApplication
let main: Page
let userData: string

async function openMemoryTab() {
  await main.getByRole('button', { name: /^看山伙伴/ }).click()
  await main.getByRole('tab', { name: '共同记忆' }).click()
  await expect(main.getByRole('heading', { name: '看山记得的事' })).toBeVisible()
}

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kanshan-memory-e2e-'))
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
  main.on('dialog', (d) => void d.accept())
})

test.afterAll(async () => {
  await app?.close().catch(() => {})
  try {
    rmSync(userData, { recursive: true, force: true })
  } catch {
    /* 临时目录清理失败不影响结果 */
  }
})

test('伙伴页能展示记忆、删除单条且重启后保留剩余内容', async () => {
  await openMemoryTab()
  // 身份记忆由 Workspace 自动同步，先确认面板已经拿到数据
  await expect(main.getByText('桌宠名字')).toBeVisible()

  // 等应用自己把 v6 库建好，再往 memories 表里播种
  await main.evaluate(async () => {
    const rows = [
      {
        id: 'm-pref',
        kind: 'preference',
        content: '喜欢喝咖啡',
        source: 'chat',
        keywords: ['咖啡'],
        createdAt: Date.now() - 1000,
        updatedAt: Date.now() - 1000,
        lastUsedAt: 0
      },
      {
        id: 'm-event',
        kind: 'event',
        content: '一起整理了《复利效应》',
        source: 'card',
        originId: 'card-1',
        keywords: ['复利'],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        lastUsedAt: 0
      }
    ]
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('kanshan-zhiyu')
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('memories', 'readwrite')
        for (const row of rows) tx.objectStore('memories').put(row)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
      req.onerror = () => reject(req.error)
    })
  })

  await main.reload()
  await main.waitForLoadState('domcontentloaded')
  await openMemoryTab()
  await expect(main.getByText('喜欢喝咖啡')).toBeVisible()
  await expect(main.getByText('一起整理了《复利效应》')).toBeVisible()

  // 删掉偏好那条，事件记忆应保留
  const prefRow = main.locator('.memory-row').filter({ hasText: '喜欢喝咖啡' })
  await prefRow.getByRole('button', { name: '删除' }).click()
  await expect(main.getByText('喜欢喝咖啡')).toHaveCount(0)

  await main.reload()
  await main.waitForLoadState('domcontentloaded')
  await openMemoryTab()
  await expect(main.getByText('喜欢喝咖啡')).toHaveCount(0)
  await expect(main.getByText('一起整理了《复利效应》')).toBeVisible()
})

test('分类开关关闭后重启仍保持', async () => {
  await openMemoryTab()
  const fact = main.getByRole('button', { name: /^事实/ })
  await fact.click()
  await expect(fact).toContainText('已关')

  await main.reload()
  await main.waitForLoadState('domcontentloaded')
  await openMemoryTab()
  await expect(main.getByRole('button', { name: /^事实/ })).toContainText('已关')
})
