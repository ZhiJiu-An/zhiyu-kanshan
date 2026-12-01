import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { IS_WEB_PREVIEW } from './lib/preview'
import { installMockApi } from './mock/api'
import { seedPreviewData } from './mock/seed'

// 不在 Electron 里（比如直接用浏览器打开）时，挂一套假后端，方便只调前端；
// 首次预览再补一批示例数据，让页面不是空的。
async function boot() {
  installMockApi()
  if (IS_WEB_PREVIEW) await seedPreviewData()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

void boot()
