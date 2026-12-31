const WORDS = { open: 'Open', received: 'Received', credited: 'Credited' }
const LIGHTS = { open: 'notice', received: 'info', credited: 'positive' }

export const returnStatusText = (r) => WORDS[r.status] || r.status
export const returnStatusLight = (r) => LIGHTS[r.status] || 'neutral'

export const returnReasonText = (line) => (line.reasonCode ? `${line.reasonCode} · ${line.reason}` : line.reason)
