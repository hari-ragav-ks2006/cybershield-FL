import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ObservatoryShell } from './components/layout/ObservatoryShell'
import { ClientsPage } from './pages/ClientsPage'
import { ExperimentDetailPage } from './pages/ExperimentDetailPage'
import { ExperimentsComparePage } from './pages/ExperimentsComparePage'
import { LandingPage } from './pages/LandingPage'
import { ModelsPage } from './pages/ModelsPage'
import { OverviewPage } from './pages/OverviewPage'
import { PredictPage } from './pages/PredictPage'

export function App() {
  return (
    <BrowserRouter>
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
    </BrowserRouter>
  )
}

export default App
