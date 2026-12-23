import { AdminApp } from './admin/AdminApp'
import { AppManager } from './appManager/App'
import { Canvas } from './components/canvas/Canvas'
import { Footer } from './components/layout/Footer'
import { Header } from './components/layout/Header'
import { RightPanel } from './components/layout/RightPanel'
import { Sidebar } from './components/layout/Sidebar'
import { ArtifactWindow } from './components/ai/ArtifactWindow'
import { PrefsDrawer } from './components/ai/PrefsDrawer'
import { AiProvider, useAi } from './context/AiContext'
import { useRef } from 'react'
import { WorkbenchProvider, useWorkbench } from './context/WorkbenchContext'
import { usePointerDelta } from './hooks/usePointerDelta'
import { DesktopMachineButton } from './components/desktop/DesktopMachineButton'
import { WorkbenchGate } from './components/layout/WorkbenchGate'
import { isPbmpDesktop } from './lib/desktop'

function Shell() {
  const { rightOpen, rightWidth, setRightWidth, loading, error } = useWorkbench()
  const { prefs } = useAi()
  const mainRef = useRef<HTMLElement>(null)
  const widthRef = useRef(rightWidth)
  widthRef.current = rightWidth
  const resizePanel = usePointerDelta((dx) => {
    const max = mainRef.current?.clientWidth || window.innerWidth
    const next = Math.min(max, Math.max(48, widthRef.current + dx))
    widthRef.current = next
    setRightWidth(next)
  })

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#f5f7fa] px-6 text-center">
        <p className="text-sm text-slate-500">Loading configuration from MySQL…</p>
        {isPbmpDesktop() ? <DesktopMachineButton /> : null}
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#f5f7fa] px-6 text-center">
        <p className="text-sm font-medium text-slate-800">Could not load workbench config</p>
        <p className="max-w-md text-[13px] text-slate-500">{error}</p>
        <p className="text-[13px] text-slate-400">Check that MySQL is reachable, then refresh.</p>
        {isPbmpDesktop() ? (
          <div className="mt-3">
            <p className="mb-2 text-[12px] text-slate-500">Desktop host is running. Native system info still works:</p>
            <DesktopMachineButton />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-[#f5f7fa]" data-theme={prefs.theme}>
      <Header />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main ref={mainRef} className="flex min-w-0 flex-1">
          {rightOpen ? (
            <div className="relative z-20 flex h-full shrink-0" style={{ width: rightWidth }}>
              <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <RightPanel />
              </div>
              <button
                type="button"
                aria-label="Drag to resize"
                title="Drag to resize"
                className="absolute inset-y-0 right-0 z-10 w-3 cursor-col-resize bg-transparent hover:bg-brand-500/40"
                {...resizePanel}
              />
            </div>
          ) : (
            <div className="hidden xl:block">
              <RightPanel />
            </div>
          )}
          <Canvas />
        </main>
      </div>
      <Footer />
      <PrefsDrawer />
    </div>
  )
}

export default function App() {
  if (window.location.pathname.startsWith('/app-manager')) {
    return <AppManager />
  }

  if (window.location.pathname.startsWith('/admin')) {
    return <AdminApp />
  }

  if (window.location.pathname.startsWith('/artifact/')) {
    const id = window.location.pathname.split('/').filter(Boolean)[1] || ''
    return (
      <WorkbenchGate>
        <WorkbenchProvider>
          <ArtifactWindow id={id} />
        </WorkbenchProvider>
      </WorkbenchGate>
    )
  }

  return (
    <WorkbenchGate>
      <WorkbenchProvider>
        <AiProvider>
          <Shell />
        </AiProvider>
      </WorkbenchProvider>
    </WorkbenchGate>
  )
}
