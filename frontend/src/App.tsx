import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ObservatoryShell } from './components/layout/ObservatoryShell'
import { lazy, Suspense } from 'react'

const ClientsPage = lazy(() => import('./pages/ClientsPage').then(m => ({ default: m.ClientsPage })))
const ExperimentDetailPage = lazy(() => import('./pages/ExperimentDetailPage').then(m => ({ default: m.ExperimentDetailPage })))
const ExperimentsComparePage = lazy(() => import('./pages/ExperimentsComparePage').then(m => ({ default: m.ExperimentsComparePage })))
const LandingPage = lazy(() => import('./pages/LandingPage').then(m => ({ default: m.LandingPage })))
const ModelsPage = lazy(() => import('./pages/ModelsPage').then(m => ({ default: m.ModelsPage })))
const OverviewPage = lazy(() => import('./pages/OverviewPage').then(m => ({ default: m.OverviewPage })))
const PredictPage = lazy(() => import('./pages/PredictPage').then(m => ({ default: m.PredictPage })))

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div role="status" className="p-8 text-center">Loading CyberShield…</div>}>
        <Routes>
          <Route element={<ObservatoryShell />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/experiments" element={<ExperimentsComparePage />} />
            <Route path="/experiments/:id" element={<ExperimentDetailPage />} />
            <Route path="/compare" element={<Navigate to="/experiments" replace />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/models" element={<ModelsPage />} />
            <Route path="/predict" element={<PredictPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
