import { useOutletContext } from 'react-router-dom'
import type { ObservatoryOutletContext } from '../components/layout/ObservatoryShell'
import type { ExperimentDetail, ExperimentClientsResponse, ExperimentCompareResponse, RoundMetric } from '../types/api'
import { reportRuns } from './reportData'
import * as api from './api'

const entries = reportRuns.map((run,index) => {
  const id = index + 1
  const rounds: RoundMetric[] = run.history.map(r => ({
    id: r.round, experiment_id: id, round_number: r.round, training_loss: r.train,
    validation_loss: r.val, accuracy: r.accuracy, precision: r.precision, recall: r.recall,
    f1_score: r.f1, roc_auc: r.roc, pr_auc: r.pr, duration_seconds: r.seconds,
  }))
  const [test_accuracy, test_precision, test_recall, test_f1, test_roc_auc, test_pr_auc, test_loss] = run.scores
  const detail: ExperimentDetail = {
    id, experiment_type: run.type, experiment_name: run.name, status: 'completed',
    algorithm: index ? 'FedAvg' : 'Centralized', total_clients: run.clients.length || 1,
    total_rounds: rounds[rounds.length-1].round_number, best_round: run.best,
    best_validation_loss: rounds.find(r => r.round_number === run.best)?.validation_loss ?? null,
    test_accuracy, test_precision, test_recall, test_f1, test_roc_auc, test_pr_auc, test_loss,
    training_duration_seconds: run.time, confusion_matrix: run.matrix,
    configuration: { training: { optimizer: 'Adam', learning_rate: .001, batch_size: 2048, loss_function: 'BCEWithLogitsLoss' } },
    created_at: '2026-12-03T03:17:42Z', started_at: null, completed_at: null,
  }
  const clients = run.clients.map(c => {
    const history = run.history.flatMap(r => r.losses.filter(l => l.id === c.id))
    const last = history[history.length - 1]
    return {
      client_id: c.id, training_samples: c.benign+c.malicious, benign_count: c.benign, malicious_count: c.malicious,
      rounds_participated: history.length, latest_aggregation_weight: last.weight, latest_training_loss: last.loss,
      mean_training_loss: history.reduce((sum, l) => sum + l.loss, 0) / history.length,
    }
  })
  const round_metrics = run.history.flatMap(r => r.losses.map((l,i) => {
    const c = clients.find(client => client.client_id === l.id)!
    return {
      id: r.round * clients.length + i, experiment_id: id, round_number: r.round, client_id: l.id,
      training_samples: c.training_samples, aggregation_weight: l.weight, training_loss: l.loss,
      training_duration_seconds: null, benign_count: c.benign_count, malicious_count: c.malicious_count,
    }
  }))
  const clientData: ExperimentClientsResponse = {
    experiment_id: id, experiment_type: run.type, experiment_name: run.name,
    total_clients: clients.length, clients, round_metrics, round_metrics_total: round_metrics.length,
  }
  return { detail, rounds, clientData }
})

const experiments = entries.map(e => e.detail)
const metrics = ['test_accuracy','test_precision','test_recall','test_f1','test_roc_auc','test_pr_auc','test_loss'] as const
const comparison: ExperimentCompareResponse = {
  experiments: experiments.map(e => ({ ...e, experiment_id: e.id })),
  deltas: Object.fromEntries([[1,0],[2,0],[2,1]].map(([a,b]) => [
    experiments[a].experiment_type + '_vs_' + experiments[b].experiment_type,
    Object.fromEntries(metrics.map(key => [key, experiments[a][key]! - experiments[b][key]!])),
  ])),
  privacy_notes: ['Training records stayed on simulated clients. The experiment used standard FedAvg without differential privacy or secure aggregation.'],
}

function entry(id: number | string) {
  const match = entries.find(e => e.detail.id === Number(id))
  if (!match) throw new Error('This experiment is not in the recorded report.')
  return match
}

type Research = Pick<typeof api, 'getExperiments' | 'getExperimentComparison' | 'getExperimentDetail' | 'getExperimentClients' | 'getExperimentRounds'>
const report: Research = {
  getExperiments: async () => ({total: experiments.length, limit: experiments.length, offset: 0, items: experiments}),
  getExperimentComparison: async () => comparison,
  getExperimentDetail: async id => entry(id).detail,
  getExperimentClients: async id => entry(id).clientData,
  getExperimentRounds: async id => {
    const items = entry(id).rounds
    return { experiment_id: Number(id), total: items.length, limit: items.length, offset: 0, items }
  },
}

export function useResearch() {
  const {recorded} = useOutletContext<ObservatoryOutletContext>()
  return recorded ? report : api
}

export function useReportQuery() {
  const {recorded} = useOutletContext<ObservatoryOutletContext>()
  return recorded ? '?source=report' : ''
}
