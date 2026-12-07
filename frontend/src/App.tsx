import { APIProvider } from '@vis.gl/react-google-maps'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { configureApi } from './api/client'
import BottomNav from './components/BottomNav'
import CodeGate from './components/CodeGate'
import EventBar from './components/EventBar'
import { SyncRunner } from './components/SyncUi'
import Toast from './components/Toast'
import ExportPage from './pages/ExportPage'
import PlanPage from './pages/PlanPage'
import PublicPage from './pages/PublicPage'
import RosterPage from './pages/RosterPage'
import SetupPage from './pages/SetupPage'
import { usePlanStore } from './store/plan'
import { useUi } from './store/ui'

const MAPS_KEY = import.meta.env.VITE_GOOGLE_BROWSER_KEY ?? ''

function CoordinatorApp() {
  return (
    <CodeGate>
      <div className="flex h-full flex-col">
        <EventBar />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<SetupPage />} />
            <Route path="/roster" element={<RosterPage />} />
            <Route path="/plan" element={<PlanPage />} />
            <Route path="/export" element={<ExportPage />} />
          </Routes>
        </div>
      </div>
      <BottomNav />
      <SyncRunner />
    </CodeGate>
  )
}

export default function App() {
  useEffect(() => {
    configureApi({
      getCode: () => usePlanStore.getState().code,
      onUnauthorized: () => {
        usePlanStore.getState().setCode('')
        useUi.getState().show('访问码已失效，请重新输入', 'error')
      },
    })
  }, [])
  return (
    <APIProvider apiKey={MAPS_KEY} language="en" region="US">
      <BrowserRouter>
        <Routes>
          <Route path="/p/:token" element={<PublicPage />} />
          <Route path="/*" element={<CoordinatorApp />} />
        </Routes>
        <Toast />
      </BrowserRouter>
    </APIProvider>
  )
}
