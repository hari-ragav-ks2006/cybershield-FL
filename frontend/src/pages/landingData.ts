// Project measurements from ml/experiments/federated_comparison_report.md.
export const benchmark = [
  { type: 'centralized', label: 'Centralized', scores: [.9052, .9066, .7290, .8082, .9312] },
  { type: 'iid', label: 'Federated IID', scores: [.8787, .7867, .7646, .7755, .9297] },
  { type: 'non_iid', label: 'Federated non-IID', scores: [.9009, .9077, .7105, .7971, .9296] },
]

export const partitions = [
  { samples: 824662, benign: 89.02 },
  { samples: 136072, benign: 53.94 },
  { samples: 112138, benign: 22.79 },
  { samples: 148330, benign: 37.83 },
  { samples: 327155, benign: 72.84 },
]

// The IID run partitions the same training set almost evenly.
const iidSamples = [309670, 309672, 309671, 309672, 309672]
export const totalSamples = partitions.reduce((total, client) => total + client.samples, 0)
export const contributions = [partitions.map(p => p.samples), iidSamples].map(counts =>
  counts.map(samples => ({ samples, weight: samples / totalSamples }))
)

export const anchors = [[.5, .155], [.822, .395], [.707, .765], [.293, .765], [.178, .395]]
