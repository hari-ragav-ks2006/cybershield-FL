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
    <div className="flex h-full w-full items-center justify-center bg-cs-stone p-3">
      <svg
        viewBox="0 0 440 310"
        className="h-full max-h-[360px] w-full"
        role="img"
        aria-label="2D architectural schematic of five federated learning client nodes communicating with central FedAvg coordinator"
      >
        <circle
          cx={cx}
          cy={cy}
          r={orbitR}
          fill="none"
          stroke="#D7D3C9"
          strokeDasharray="5 5"
          strokeWidth="1.4"
        />
        <circle cx={cx} cy={cy} r={62} fill="none" stroke="#B8ACD8" strokeWidth="1.2" />

        {nodes.map((node, idx) => {
          const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2
          const nx = cx + Math.cos(angle) * orbitR
          const ny = cy + Math.sin(angle) * orbitR
          const isSelected = selectedClientId === node.clientId
          const malRatio =
            node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
          const accent = isSelected ? '#C5ED70' : malRatio > 0.35 ? '#E98262' : '#294B3A'
          const nodeR = Math.max(17, Math.min(28, 15 + node.aggregationWeight * 24))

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
                stroke={isSelected ? '#294B3A' : '#B8ACD8'}
                strokeWidth={isSelected ? 2.5 : 1.4}
                strokeDasharray={flowPhase === 'upload' || flowPhase === 'broadcast' ? '5 3' : undefined}
              />
              <rect
                x={nx - nodeR}
                y={ny - nodeR * 0.72}
                width={nodeR * 2}
                height={nodeR * 1.44}
                rx={8}
                fill="#FAF8F3"
                stroke={isSelected ? '#202522' : accent}
                strokeWidth={isSelected ? 2.4 : 1.6}
              />
              <text
                x={nx}
                y={ny - 2}
                textAnchor="middle"
                fill="#202522"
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
                fill="#294B3A"
                fontSize="9"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="500"
              >
                {(node.aggregationWeight * 100).toFixed(1)}%
              </text>
            </g>
          )
        })}

        {/* Central Coordinator Monolith */}
        <circle
          cx={cx}
          cy={cy}
          r={32}
          fill="#294B3A"
          stroke={flowPhase === 'broadcast' ? '#C5ED70' : '#202522'}
          strokeWidth="2"
        />
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fill="#FAF8F3"
          fontSize="10.5"
          fontFamily="Syne, sans-serif"
          fontWeight="700"
        >
          FedAvg
        </text>
        <text
          x={cx}
          y={cy + 11}
          textAnchor="middle"
          fill="#C5ED70"
          fontSize="8.5"
          fontFamily="IBM Plex Mono, monospace"
        >
          {flowPhase}
        </text>
      </svg>
    </div>
  )
}
