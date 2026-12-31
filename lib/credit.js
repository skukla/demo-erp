const BLOCKING = ['open', 'shipping', 'invoicing', 'all']

const CREDIT_WARNINGS = ['both', 'creditLimit', 'overdue', 'none']

const STOPS = {
  order: new Set(['shipping', 'invoicing', 'all']),
  shipment: new Set(['shipping', 'invoicing', 'all']),
  invoice: new Set(['invoicing', 'all'])
}

function hasCredit (partner) {
  return Boolean(partner) && !partner.isDefault
}

function amount (value, currency) {
  const figure = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0)
  return currency ? `${currency} ${figure}` : figure
}

function blockedText (level) {
  return level === 'all' ? 'blocked for all business' : `blocked for ${level}`
}

function decide ({ partner, exposure, net, currency, overdue = 0, warnings = 'creditLimit' }) {
  if (!hasCredit(partner)) return { status: null, reason: null }
  if (partner.websiteAccount === 'closed') {
    return { status: 'held', reason: 'Customer\'s website account is closed' }
  }
  if (STOPS.order.has(partner.blocking)) {
    return { status: 'held', reason: `Customer ${blockedText(partner.blocking)}` }
  }
  const limit = Number(partner.creditLimit) || 0
  const over = Math.round((exposure + net - limit) * 100) / 100
  if (checksLimit(warnings) && over > 0) return { status: 'held', reason: `Credit limit ${amount(limit, currency)} exceeded by ${amount(over, currency)}` }
  if (checksOverdue(warnings) && overdue > 0) return { status: 'held', reason: `Overdue balance ${amount(overdue, currency)}` }
  return { status: 'approved', reason: null }
}

function checksLimit (warnings) {
  return warnings === 'both' || warnings === 'creditLimit' || !CREDIT_WARNINGS.includes(warnings)
}

function checksOverdue (warnings) {
  return warnings === 'both' || warnings === 'overdue'
}

function blockingRefusal (partner, document) {
  if (!hasCredit(partner)) return null
  if (!STOPS[document].has(partner.blocking)) return null
  return `Customer ${partner.id} is ${blockedText(partner.blocking)}.`
}

function assessCredit ({ partner, exposure = 0, net = 0, currency, overdue = 0, warnings }) {
  const round = (value) => Math.round((Number(value) || 0) * 100) / 100
  const decision = decide({ partner, exposure, net, currency, overdue, warnings })
  const limit = hasCredit(partner) ? (Number(partner.creditLimit) || 0) : null
  const used = round(exposure)
  return {
    partnerId: partner ? partner.id : null,
    status: decision.status,
    reason: decision.reason,
    requested: round(net),
    exposure: used,
    limit,
    available: limit === null ? null : round(limit - used)
  }
}

module.exports = { BLOCKING, CREDIT_WARNINGS, STOPS, hasCredit, amount, decide, blockingRefusal, assessCredit }
