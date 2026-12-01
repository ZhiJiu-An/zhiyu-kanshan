import { defineConfig } from '@playwright/test'

/**
 * Electron 端到端冒烟：跑的是 out/ 里的真实产物，需要先 npm run build。
 * 只覆盖「窗口能起来、主要页面能切换」这类回归成本最高的链路。
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure'
  }
})
