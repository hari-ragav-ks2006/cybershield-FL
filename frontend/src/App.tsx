import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ClientsPage } from './pages/ClientsPage'
import { ComparePage } from './pages/ComparePage'
import { ExperimentDetailPage } from './pages/ExperimentDetailPage'
import { ModelsPage } from './pages/ModelsPage'
import { OverviewPage } from './pages/OverviewPage'
import { PredictPage } from './pages/PredictPage'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/experiments" element={<ExperimentDetailPage />} />
          <Route path="/experiments/:experimentId" element={<ExperimentDetailPage />} />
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
