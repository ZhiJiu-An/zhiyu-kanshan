import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { installMockApi } from './mock/api'

// 不在 Electron 里（比如直接用浏览器打开）时，挂一套假后端，方便只调前端
installMockApi()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
