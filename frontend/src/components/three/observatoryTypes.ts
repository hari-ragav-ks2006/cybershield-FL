import type { ClientAggregate, ClientRoundMetric, RoundMetric } from '../../types/api'

export type FlowPhaseId = 'local_training' | 'upload' | 'aggregation' | 'broadcast'

export interface FlowPhaseStep {
  id: FlowPhaseId
  step: string
  title: string
  description: string
}

export const FEDAVG_FLOW_PHASES: readonly FlowPhaseStep[] = [
  {
    id: 'local_training',
    step: '01',
    title: 'Local Training',
    description:
      'Each organization trains the PyTorch MLP on its private local Edge-IIoTset slice without sharing raw packets.',
  },
  {
    id: 'upload',
    step: '02',
    title: 'Update Transmission',
    description:
      'Clients transmit updated parameter tensors and local training sample counts to the aggregation coordinator.',
  },
  {
    id: 'aggregation',
    step: '03',
    title: 'Weighted FedAvg',
    description:
      'Coordinator averages weights proportionally to each client sample count: w_k = n_k / sum(n).',
  },
  {
    id: 'broadcast',
    step: '04',
    title: 'Global Broadcast',
    description:
      'Aggregated global MLP parameters are distributed back to all five clients for the next federated round.',
  },
]

export interface ClientNodeTelemetry {
  clientId: string
  trainingSamples: number
  benignCount: number
  maliciousCount: number
  aggregationWeight: number
  trainingLoss: number | null
  meanTrainingLoss: number | null
  roundsParticipated: number
}

export function buildRoundClientNodes(
  clients: ClientAggregate[],
  roundMetrics: ClientRoundMetric[],
  selectedRound: number | null
): ClientNodeTelemetry[] {
  const byRound = new Map<string, ClientRoundMetric>()
  if (selectedRound !== null) {
    for (const m of roundMetrics) {
      if (m.round_number === selectedRound) {
        byRound.set(m.client_id, m)
      }
    }
  }

  return clients.map((c) => {
    const rMetric = byRound.get(c.client_id)
    return {
      clientId: c.client_id,
      trainingSamples: rMetric?.training_samples ?? c.training_samples,
      benignCount: rMetric?.benign_count ?? c.benign_count,
      maliciousCount: rMetric?.malicious_count ?? c.malicious_count,
      aggregationWeight: rMetric?.aggregation_weight ?? c.latest_aggregation_weight ?? 0.2,
      trainingLoss: rMetric?.training_loss ?? c.latest_training_loss,
      meanTrainingLoss: c.mean_training_loss,
      roundsParticipated: c.rounds_participated,
    }
  })
}

export interface ObservatorySceneProps {
  nodes: ClientNodeTelemetry[]
  selectedClientId: string | null
  onSelectClient: (clientId: string) => void
  flowPhase: FlowPhaseId
  isPlaying: boolean
  isVisible: boolean
  reducedMotion: boolean
  cameraResetSignal: number
  selectedRoundSummary?: RoundMetric
  variant?: 'observatory' | 'hero'
  scrollProgress?: number
}
