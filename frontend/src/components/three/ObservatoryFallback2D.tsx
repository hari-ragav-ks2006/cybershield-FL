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
  const orbitR = 110

  return (
    <div className="flex h-full w-full items-center justify-center bg-ed-parchment p-3">
      <svg
        viewBox="0 0 440 310"
        className="h-full max-h-[360px] w-full"
        role="img"
        aria-label="2D architectural astrolabe blueprint showing five federated client azimuth stations orbiting central FedAvg coordinator"
      >
        {/* Outer Azimuth Graduations */}
        <circle
          cx={cx}
          cy={cy}
          r={orbitR}
          fill="none"
          stroke="#A68446"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={72}
          ry={52}
          transform={`rotate(-22 ${cx} ${cy})`}
          fill="none"
          stroke="#6B1D2F"
          strokeWidth="1.1"
          opacity="0.65"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={72}
          ry={52}
          transform={`rotate(28 ${cx} ${cy})`}
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="1"
          opacity="0.35"
        />

        {nodes.map((node, idx) => {
          const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2
          const nx = cx + Math.cos(angle) * orbitR
          const ny = cy + Math.sin(angle) * orbitR
          const isSelected = selectedClientId === node.clientId
          const malRatio =
            node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
          const accent = isSelected ? '#6B1D2F' : malRatio > 0.35 ? '#D96B38' : '#A68446'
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
                stroke={isSelected ? '#6B1D2F' : '#D96B38'}
                strokeWidth={isSelected ? 2.4 : 1.3}
                strokeOpacity={isSelected ? 0.95 : 0.55}
                strokeDasharray={flowPhase === 'upload' || flowPhase === 'broadcast' ? '5 3' : undefined}
              />
              <rect
                x={nx - nodeR}
                y={ny - nodeR * 0.72}
                width={nodeR * 2}
                height={nodeR * 1.44}
                rx={8}
                fill="#FCFBF8"
                stroke={isSelected ? '#1C1C1E' : accent}
                strokeWidth={isSelected ? 2.4 : 1.5}
              />
              <text
                x={nx}
                y={ny - 2}
                textAnchor="middle"
                fill="#1C1C1E"
                fontSize="9.5"
                fontFamily="Space Mono, monospace"
                fontWeight="700"
              >
                {node.clientId}
              </text>
              <text
                x={nx}
                y={ny + 10}
                textAnchor="middle"
                fill="#6B1D2F"
                fontSize="9"
                fontFamily="Space Mono, monospace"
                fontWeight="400"
              >
                {(node.aggregationWeight * 100).toFixed(1)}%
              </text>
            </g>
          )
        })}

        {/* Central Armillary Coordinator Core */}
        <circle
          cx={cx}
          cy={cy}
          r={32}
          fill="#6B1D2F"
          stroke={flowPhase === 'aggregation' ? '#D96B38' : '#A68446'}
          strokeWidth="2.2"
        />
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fill="#FCFBF8"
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
          fill="#E59467"
          fontSize="8"
          fontFamily="Space Mono, monospace"
        >
          {flowPhase}
        </text>
      </svg>
    </div>
  )
}
