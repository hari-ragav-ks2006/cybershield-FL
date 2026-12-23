import axios, { AxiosError } from 'axios'
import type {
  DatabaseHealthResponse,
  ExperimentClientsResponse,
  ExperimentCompareResponse,
  ExperimentDetail,
  ExperimentListResponse,
  HealthResponse,
  ModelListResponse,
  ModelRegistryItem,
  PredictRequest,
  PredictResponse,
  RoundListResponse,
} from '../types/api'

// Hosted demos must never query a visitor's local API by default.
const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  (local ? 'http://127.0.0.1:8000' : '')
export const reportOnly = !API_BASE_URL

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

if (reportOnly) {
  http.interceptors.request.use(() => {
    throw new Error('This preview only includes recorded experiments.')
  })
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = err.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'msg' in item) {
            return String((item as { msg: unknown }).msg)
          }
          return String(item)
        })
        .join('; ')
    }
    if (err.response?.status) {
      return `HTTP ${err.response.status}: ${err.message}`
    }
    return `Unable to reach API at ${API_BASE_URL} (${err.message})`
  }
  return err instanceof Error ? err.message : 'Unexpected error'
}

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await http.get<HealthResponse>('/api/health')
  return data
}

export async function getDatabaseHealth(): Promise<DatabaseHealthResponse> {
  try {
    const { data } = await http.get<DatabaseHealthResponse>('/api/health/database')
    return data
  } catch (err) {
    if (err instanceof AxiosError && err.response?.status === 503 && err.response.data) {
      return err.response.data as DatabaseHealthResponse
    }
    throw err
  }
}

export async function getExperiments(params?: {
  experiment_type?: string
  limit?: number
  offset?: number
}): Promise<ExperimentListResponse> {
  const { data } = await http.get<ExperimentListResponse>('/api/experiments', { params })
  return data
}

export async function getExperimentComparison(): Promise<ExperimentCompareResponse> {
  const { data } = await http.get<ExperimentCompareResponse>('/api/experiments/compare')
  return data
}

export async function getExperimentDetail(experimentId: number | string): Promise<ExperimentDetail> {
  const { data } = await http.get<ExperimentDetail>(`/api/experiments/${experimentId}`)
  return data
}

export async function getExperimentRounds(
  experimentId: number | string,
  params?: { limit?: number; offset?: number }
): Promise<RoundListResponse> {
  const { data } = await http.get<RoundListResponse>(`/api/experiments/${experimentId}/rounds`, {
    params: { limit: 100, ...params },
  })
  return data
}

export async function getExperimentClients(
  experimentId: number | string,
  params?: { limit?: number; offset?: number }
): Promise<ExperimentClientsResponse> {
  const { data } = await http.get<ExperimentClientsResponse>(
    `/api/experiments/${experimentId}/clients`,
    { params: { limit: 200, ...params } }
  )
  return data
}

export async function getModels(): Promise<ModelListResponse> {
  const { data } = await http.get<ModelListResponse>('/api/models')
  return data
}

export async function getModelById(modelId: number | string): Promise<ModelRegistryItem> {
  const { data } = await http.get<ModelRegistryItem>(`/api/models/${modelId}`)
  return data
}

export async function runPrediction(payload: PredictRequest): Promise<PredictResponse> {
  const { data } = await http.post<PredictResponse>('/api/predict', payload)
  return data
}
