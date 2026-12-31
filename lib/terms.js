const NET_DAYS = /^NET\s*(\d{1,3})$/i

function daysOf (terms) {
  const match = typeof terms === 'string' ? terms.trim().match(NET_DAYS) : null
  return match ? Number(match[1]) : null
}

function dueDate (from, terms) {
  const days = daysOf(terms)
  if (days === null || !from) return null
  const due = new Date(from)
  if (Number.isNaN(due.getTime())) return null
  due.setUTCDate(due.getUTCDate() + days)
  return due.toISOString()
}

function termsFor (partner, defaultTerms) {
  if (!partner) return null
  return partner.paymentTerms || defaultTerms || null
}

module.exports = { daysOf, dueDate, termsFor }
