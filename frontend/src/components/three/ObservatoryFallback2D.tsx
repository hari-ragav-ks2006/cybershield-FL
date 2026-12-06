import type { ClientNodeTelemetry, FlowPhaseId } from './observatoryTypes'

export function ObservatoryFallback2D({
  nodes,
  selectedClientId,
  onSelectClient,
  flowPhase,
}: {
  nodes: ClientNodeTelemetry[]
  selectedClientId: string | null
  onSelectClient: (clientId: string) => void
  flowPhase: FlowPhaseId
}) {
  const cx = 220
  const cy = 155
  const orbitR = 108

  return (
    <div className="flex h-full w-full items-center justify-center bg-obs-void p-2">
      <svg
        viewBox="0 0 440 310"
        className="h-full max-h-[340px] w-full"
        role="img"
        aria-label="2D topology of five federated learning client nodes communicating with central FedAvg coordinator"
      >
        <circle
          cx={cx}
          cy={cy}
          r={orbitR}
          fill="none"
          stroke="#1e2d47"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />
        <circle cx={cx} cy={cy} r={54} fill="none" stroke="#1e2d47" strokeWidth="1" />

        {nodes.map((node, idx) => {
          const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2
          const nx = cx + Math.cos(angle) * orbitR
          const ny = cy + Math.sin(angle) * orbitR
          const isSelected = selectedClientId === node.clientId
          const malRatio =
            node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
          const accent = malRatio > 0.5 ? '#f59e0b' : '#22d3ee'
          const nodeR = Math.max(15, Math.min(26, 13 + node.aggregationWeight * 24))

          return (
            <g
              key={node.clientId}
              className="cursor-pointer"
              onClick={() => onSelectClient(node.clientId)}
            >
              <line
                x1={cx}
                y1={cy}
                x2={nx}
                y2={ny}
                stroke={isSelected ? '#22d3ee' : '#1e2d47'}
                strokeWidth={isSelected ? 2.4 : 1.3}
                strokeDasharray={flowPhase === 'upload' || flowPhase === 'broadcast' ? '5 3' : undefined}
              />
              <circle
                cx={nx}
                cy={ny}
                r={nodeR}
                fill="#0d1526"
                stroke={isSelected ? '#ffffff' : accent}
                strokeWidth={isSelected ? 2.2 : 1.5}
              />
              <text
                x={nx}
                y={ny - 2}
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
              >
                {node.clientId}
              </text>
              <text
                x={nx}
                y={ny + 10}
                textAnchor="middle"
                fill={accent}
                fontSize="9"
                fontFamily="IBM Plex Mono, monospace"
              >
                {(node.aggregationWeight * 100).toFixed(1)}%
              </text>
            </g>
          )
        })}

        {/* Central Coordinator */}
        <circle
          cx={cx}
          cy={cy}
          r={28}
          fill="#0f172a"
          stroke={flowPhase === 'broadcast' ? '#10b981' : '#22d3ee'}
          strokeWidth="2"
        />
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fill="#f1f5f9"
          fontSize="10"
          fontFamily="Space Grotesk, sans-serif"
          fontWeight="700"
        >
          FedAvg
        </text>
        <text
          x={cx}
          y={cy + 10}
          textAnchor="middle"
          fill="#22d3ee"
          fontSize="8.5"
          fontFamily="IBM Plex Mono, monospace"
        >
          Global MLP
        </text>
      </svg>
    </div>
  )
}
