import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installErrorReporting } from './lib/errorReporting'
import { installMockApi } from './mock/api'
import { PetApp } from './pet/PetApp'

installErrorReporting('pet-window')

// 浏览器里预览桌宠时也要有假后端
installMockApi()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="看山">
      <PetApp />
    </ErrorBoundary>
  </StrictMode>
)
