import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { installMockApi } from './mock/api'
import { PetApp } from './pet/PetApp'

// 浏览器里预览桌宠时也要有假后端
installMockApi()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PetApp />
  </StrictMode>
)
