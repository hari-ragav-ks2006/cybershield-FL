export interface HealthResponse {
  status: string
  service: string
  version: string
  environment: string
}

export interface DatabaseHealthResponse {
  status: string
  connected: boolean
  dialect: string
  detail: string
}

export interface ConfusionMatrix {
  true_negatives: number
  false_positives: number
  false_negatives: number
  true_positives: number
  matrix_2x2_actual_rows_pred_cols?: number[][]
}

export interface ExperimentSummary {
  id: number
  experiment_name: string
  experiment_type: string
  algorithm: string
  status: string
  total_clients: number
  total_rounds: number
  best_round: number | null
  best_validation_loss: number | null
  test_loss: number | null
  test_accuracy: number | null
  test_precision: number | null
  test_recall: number | null
  test_f1: number | null
  test_roc_auc: number | null
  test_pr_auc: number | null
  training_duration_seconds: number | null
  completed_at: string | null
  created_at: string
}

export interface ExperimentListResponse {
  total: number
  limit: number
  offset: number
  items: ExperimentSummary[]
}

export interface ComparisonRow {
  experiment_id: number
  experiment_name: string
  experiment_type: string
  algorithm: string
  total_clients: number
  total_rounds: number
  best_round: number | null
  best_validation_loss: number | null
  test_loss: number | null
  test_accuracy: number | null
  test_precision: number | null
  test_recall: number | null
  test_f1: number | null
  test_roc_auc: number | null
  test_pr_auc: number | null
  training_duration_seconds: number | null
  confusion_matrix: ConfusionMatrix | null
}

export interface ExperimentCompareResponse {
  experiments: ComparisonRow[]
  deltas: Record<string, Record<string, number | null>>
  privacy_notes: string[]
}

export interface ExperimentDetail extends ExperimentSummary {
  configuration: Record<string, unknown> | null
  confusion_matrix: ConfusionMatrix | null
  started_at: string | null
}

export interface RoundMetric {
  id: number
  experiment_id: number
  round_number: number
  training_loss: number | null
  validation_loss: number | null
  accuracy: number | null
  precision: number | null
  recall: number | null
  f1_score: number | null
  roc_auc: number | null
  pr_auc: number | null
  duration_seconds: number | null
}

export interface RoundListResponse {
  experiment_id: number
  total: number
  limit: number
  offset: number
  items: RoundMetric[]
}

export interface ClientAggregate {
  client_id: string
  training_samples: number
  benign_count: number
  malicious_count: number
  rounds_participated: number
  latest_aggregation_weight: number | null
  latest_training_loss: number | null
  mean_training_loss: number | null
}

export interface ClientRoundMetric {
  id: number
  experiment_id: number
  round_number: number
  client_id: string
  training_samples: number
  aggregation_weight: number
  training_loss: number | null
  training_duration_seconds: number | null
  benign_count: number | null
  malicious_count: number | null
}

export interface ExperimentClientsResponse {
  experiment_id: number
  experiment_name: string
  experiment_type: string
  total_clients: number
  clients: ClientAggregate[]
  round_metrics_total: number
  round_metrics: ClientRoundMetric[]
}

export interface ModelRegistryItem {
  id: number
  experiment_id: number
  model_name: string
  model_type: string
  feature_count: number
  architecture: string
  is_best: boolean
  is_available: boolean
  integrity_verified?: boolean
  created_at: string
}

export interface ModelListResponse {
  total: number
  items: ModelRegistryItem[]
}

export interface PredictRequest {
  features: number[]
  model_name?: string | null
  threshold?: number
}

export interface PredictResponse {
  malicious_probability: number
  predicted_class: 0 | 1
  classification_label: 'Benign' | 'Malicious'
  threshold_used: number
  model_name: string
  model_type: string
  feature_count: number
}
