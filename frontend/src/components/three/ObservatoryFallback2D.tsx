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
  const orbitR = 112

  return (
    <div className="flex h-full w-full items-center justify-center bg-ed-obsidian p-3">
      <svg
        viewBox="0 0 440 310"
        className="h-full max-h-[380px] w-full"
        role="img"
        aria-label="2D cosmic astrolabe schematic showing five federated client spires orbiting the central FedAvg coordinator"
      >
        <circle
          cx={cx}
          cy={cy}
          r={orbitR}
          fill="none"
          stroke="#CBD0D8"
          strokeDasharray="4 4"
          strokeOpacity="0.35"
          strokeWidth="1.2"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={78}
          ry={54}
          transform={`rotate(-22 ${cx} ${cy})`}
          fill="none"
          stroke="#912A42"
          strokeWidth="1.3"
          opacity="0.85"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={78}
          ry={54}
          transform={`rotate(28 ${cx} ${cy})`}
          fill="none"
          stroke="#B8ACD8"
          strokeWidth="1.1"
          opacity="0.55"
        />

        {nodes.map((node, idx) => {
          const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2
          const nx = cx + Math.cos(angle) * orbitR
          const ny = cy + Math.sin(angle) * orbitR
          const isSelected = selectedClientId === node.clientId
          const malRatio =
            node.trainingSamples > 0 ? node.maliciousCount / node.trainingSamples : 0.25
          const accent = isSelected ? '#EA9465' : malRatio > 0.35 ? '#D96B38' : '#B8ACD8'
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
                stroke={isSelected ? '#EA9465' : '#912A42'}
                strokeWidth={isSelected ? 2.4 : 1.3}
                strokeOpacity={isSelected ? 0.95 : 0.65}
                strokeDasharray={flowPhase === 'upload' || flowPhase === 'broadcast' ? '5 3' : undefined}
              />
              <rect
                x={nx - nodeR}
                y={ny - nodeR * 0.72}
                width={nodeR * 2}
                height={nodeR * 1.44}
                rx={8}
                fill="#17171D"
                stroke={isSelected ? '#F6F3EC' : accent}
                strokeWidth={isSelected ? 2.2 : 1.5}
              />
              <text
                x={nx}
                y={ny - 2}
                textAnchor="middle"
                fill="#F6F3EC"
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
                fill={accent}
                fontSize="9"
                fontFamily="Space Mono, monospace"
              >
                {(node.aggregationWeight * 100).toFixed(1)}%
              </text>
            </g>
          )
        })}

        {/* Central Astrolabe Core */}
        <circle
          cx={cx}
          cy={cy}
          r={33}
          fill="#6B1D2F"
          stroke={flowPhase === 'aggregation' ? '#EA9465' : '#CBD0D8'}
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
          fill="#EA9465"
          fontSize="8"
          fontFamily="Space Mono, monospace"
        >
          {flowPhase}
        </text>
      </svg>
    </div>
  )
}
