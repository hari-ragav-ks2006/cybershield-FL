export const FEATURE_NAMES: readonly string[] = [
  'arp.opcode',
  'arp.hw.size',
  'icmp.checksum',
  'icmp.seq_le',
  'icmp.transmit_timestamp',
  'http.content_length',
  'http.response',
  'tcp.ack',
  'tcp.ack_raw',
  'tcp.checksum',
  'tcp.connection.fin',
  'tcp.connection.rst',
  'tcp.connection.syn',
  'tcp.connection.synack',
  'tcp.flags',
  'tcp.flags.ack',
  'tcp.len',
  'tcp.seq',
  'udp.port',
  'udp.stream',
  'udp.time_delta',
  'mqtt.conflag.cleansess',
  'mqtt.conflags',
  'mqtt.hdrflags',
  'mqtt.len',
  'mqtt.msgtype',
  'mqtt.proto_len',
  'mqtt.topic_len',
  'mqtt.ver',
  'mbtcp.len',
  'mbtcp.trans_id',
  'mbtcp.unit_id',
  'http.request.method_GET',
  'http.request.method_None',
  'http.request.method_POST',
  'http.request.method_TRACE',
  'http.request.method_infrequent_sklearn',
  'http.request.version_HTTP/1.0',
  'http.request.version_HTTP/1.1',
  'http.request.version_None',
  'http.request.version_infrequent_sklearn',
  'mqtt.conack.flags_0x00000000',
  'mqtt.conack.flags_None',
  'mqtt.conack.flags_infrequent_sklearn',
  'mqtt.protoname_MQTT',
  'mqtt.protoname_None',
  'mqtt.topic_None',
  'mqtt.topic_Temperature_and_Humidity',
]

export interface FeatureGroup {
  id: string
  title: string
  description: string
  startIndex: number
  endIndex: number
}

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    id: 'arp_icmp',
    title: 'ARP & ICMP Telemetry',
    description: 'Link-layer ARP address resolution and ICMP echo diagnostic signals (standardized).',
    startIndex: 0,
    endIndex: 4,
  },
  {
    id: 'http_numeric',
    title: 'HTTP Numeric Payload',
    description: 'Standardized content length and HTTP response status telemetry.',
    startIndex: 5,
    endIndex: 6,
  },
  {
    id: 'tcp_transport',
    title: 'TCP Header & Handshake Flags',
    description: 'Sequence numbers, acknowledgments, checksums, and SYN/FIN/RST connection state signals.',
    startIndex: 7,
    endIndex: 17,
  },
  {
    id: 'udp_transport',
    title: 'UDP Transport Stream',
    description: 'Port, stream index, and inter-packet delta timing (standardized).',
    startIndex: 18,
    endIndex: 20,
  },
  {
    id: 'mqtt_iiot',
    title: 'MQTT Telemetry Protocol',
    description: 'Broker connection flags, topic/payload lengths, and protocol metadata.',
    startIndex: 21,
    endIndex: 28,
  },
  {
    id: 'modbus_ics',
    title: 'Modbus TCP (Industrial)',
    description: 'Industrial Modbus frame length, transaction ID, and unit identifier.',
    startIndex: 29,
    endIndex: 31,
  },
  {
    id: 'onehot_flags',
    title: 'One-Hot Protocol Flags',
    description: 'Binary indicators for HTTP method, HTTP version, MQTT CONACK, protocol name, and topic.',
    startIndex: 32,
    endIndex: 47,
  },
]

export const ZERO_VECTOR_48 = Array.from({ length: 48 }, () => 0)

export const SAMPLE_HTTP_GET_SCALED_48 = [
  0, 0, -0.2, -0.15, 0, 0.45, 1, 0.3, 0.1, 0.25,
  0, 0, 0, 1, 0.5, 1, 0.8, 0.2, -0.1, -0.1,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 1, 0, 0, 0, 0, 0, 1, 0,
  0, 0, 1, 0, 0, 1, 1, 0,
]

export const SAMPLE_SYN_BURST_SCALED_48 = [
  0, 0, -0.2, -0.15, 0, -0.1, 0, 2.5, 1.9, 1.4,
  0, 1, 3.2, 0, 1.6, 0, -0.2, 1.8, -0.1, -0.1,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 1, 0, 0, 0, 0, 0, 1,
  0, 0, 1, 0, 0, 1, 1, 0,
]

export function formatPct(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return `${(val * 100).toFixed(digits)}%`
}

export function formatNum(val: number | null | undefined, digits = 4): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return val.toFixed(digits)
}

export function formatInt(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return val.toLocaleString()
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—'
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const mins = Math.floor(seconds / 60)
  const rem = seconds % 60
  return `${mins}m ${rem.toFixed(0)}s`
}

export function formatTypeLabel(experimentType: string): string {
  switch (experimentType) {
    case 'centralized':
      return 'Centralized'
    case 'iid':
    case 'federated_iid':
      return 'Federated IID'
    case 'non_iid':
    case 'federated_non_iid':
      return 'Federated Non-IID'
    default:
      return experimentType
  }
}

export function isFederatedType(experimentType: string): boolean {
  return (
    experimentType === 'iid' ||
    experimentType === 'non_iid' ||
    experimentType.startsWith('federated')
  )
}
