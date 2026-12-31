const WORDS = { open: 'Open', 'partly paid': 'Partly paid', paid: 'Paid', credited: 'Credited' }
const LIGHTS = { open: 'notice', 'partly paid': 'info', paid: 'positive', credited: 'neutral' }

const statusOf = (invoice) => invoice.paymentStatus || (invoice.status === 'credited' ? 'credited' : 'open')

export const paymentStatusText = (invoice) => WORDS[statusOf(invoice)] || statusOf(invoice)
export const paymentStatusLight = (invoice) => LIGHTS[statusOf(invoice)] || 'neutral'

function cardText (card) {
  const ending = card.cardLastFour ? `ending ${card.cardLastFour}` : ''
  return [card.cardBrand, ending].filter(Boolean).join(' ') || null
}

export function paidAtCheckoutText (payment) {
  if (!payment) return null
  const card = cardText(payment)
  return [card ? 'Paid by card' : 'Paid in the web shop', card, `reference ${payment.reference}`].filter(Boolean).join(' · ')
}

export function paymentReferenceText (payment) {
  if (!payment.paidInWebShop) return payment.reference || '—'
  return ['Web shop', cardText(payment.paidInWebShop), payment.reference].filter(Boolean).join(' · ')
}
