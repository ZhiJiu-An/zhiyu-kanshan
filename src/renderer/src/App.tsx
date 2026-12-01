import Workspace from './next/Workspace'

/**
 * 主窗口入口：使用新前端「看山 · 知隅」界面。
 * 桌面壳层（Electron 主进程、桌宠窗口、托盘）保持不变，由 next/ 模块按需调用 window.api。
 */
export default function App() {
  return <Workspace />
}
