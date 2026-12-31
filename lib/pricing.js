const { partnerPricesInForce } = require('./contract-prices')

const DEFAULT_MAX_DISCOUNT = 100

function today (timeZone = 'UTC', now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

function dayText (day) {
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
}

function specificity (condition) {
  return (condition.salesOrg ? 4 : 0) + (condition.partnerId ? 2 : 0) + (condition.sku ? 1 : 0)
}

function matches (condition, partnerId, sku, salesOrg) {
  const partnerOk = !condition.partnerId || condition.partnerId === partnerId
  const skuOk = !condition.sku || condition.sku === sku
  const orgOk = !condition.salesOrg || !salesOrg || condition.salesOrg === salesOrg
  return partnerOk && skuOk && orgOk
}

function otherSalesOrg (condition, salesOrg) {
  if (condition.salesOrg && salesOrg && condition.salesOrg !== salesOrg) return `for sales organization ${condition.salesOrg}; this is ${salesOrg}`
  return null
}

function ruledOut (condition, { date, qty }) {
  if (condition.validFrom && date < condition.validFrom) return `not valid until ${dayText(condition.validFrom)}`
  if (condition.validTo && date > condition.validTo) return `expired on ${dayText(condition.validTo)}`
  if (condition.minQty && qty < condition.minQty) return `minimum quantity ${condition.minQty}, this line is ${qty}`
  return null
}

function conditionStatus (condition, date = today()) {
  if (condition.validFrom && date < condition.validFrom) return 'scheduled'
  if (condition.validTo && date > condition.validTo) return 'expired'
  return 'active'
}

function mostSpecific (conditions, kind, partnerId, sku, context = { date: today(), qty: 1 }) {
  return conditions
    .filter((c) => c.kind === kind && matches(c, partnerId, sku, context.salesOrg) && !ruledOut(c, context))
    .sort((a, b) => specificity(b) - specificity(a))[0]
}

function round2 (n) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function contractTerms ({ contracts, conditions, partner, sku, qty, date }) {
  const partnerId = partner ? partner.id : undefined
  const customer = partner ? { id: partner.id, priceGroup: partner.priceGroup || null } : null
  const owned = customer ? partnerPricesInForce(contracts, customer, date).filter((l) => l.sku === sku) : []
  if (owned.length === 0) return { term: null, setAside: new Set() }
  const term = owned.filter((l) => l.minQty <= qty).sort((a, b) => b.minQty - a.minQty)[0] || null
  const setAside = new Set(conditions.filter((c) => (c.kind === 'contractPrice' || c.kind === 'contractDiscount') && c.partnerId === partnerId && (!c.sku || c.sku === sku)))
  return { term, setAside, number: owned[0].contractNumber }
}

function basePrice ({ listPrice, term, price, discount, partnerId }) {
  if (term && term.kind === 'price') return { amount: Number(term.price), source: 'contractPrice' }
  if (term) return { amount: round2(listPrice * (1 - Number(term.percent) / 100)), source: 'contractDiscount', percent: Number(term.percent) }
  if (price && price.partnerId === partnerId) return { amount: Number(price.price), source: 'contractPrice' }
  if (discount && discount.partnerId === partnerId) return { amount: round2(listPrice * (1 - Number(discount.percent) / 100)), source: 'contractDiscount', percent: Number(discount.percent) }
  return { amount: listPrice, source: 'list' }
}

function decide ({ product, partner, conditions, contracts = [], qty = 1, date = today(), salesOrg }) {
  const partnerId = partner ? partner.id : undefined
  const sku = product.sku
  const listPrice = Number(product.listPrice) || 0
  const context = { date, qty, salesOrg }
  const terms = contractTerms({ contracts, conditions, partner, sku, qty, date })
  const loose = conditions.filter((c) => !terms.setAside.has(c))
  const price = mostSpecific(loose, 'contractPrice', partnerId, sku, context)
  const discount = mostSpecific(loose, 'contractDiscount', partnerId, sku, context)
  const ceiling = mostSpecific(conditions, 'maxDiscount', partnerId, sku, context)
  const maxDiscountPercent = ceiling ? Number(ceiling.percent) : DEFAULT_MAX_DISCOUNT
  const records = { listPrice, maxDiscountPercent, terms, price, discount, ceiling, context }
  const base = basePrice({ listPrice, term: terms.term, price, discount, partnerId })
  const floor = round2(listPrice * (1 - maxDiscountPercent / 100))
  if (base.amount < floor) return { ...records, amount: floor, source: 'ceiling', percent: maxDiscountPercent }
  return { ...records, ...base }
}

function priceLine ({ product, partner, conditions, contracts = [], qty = 1, date = today(), salesOrg }) {
  const partnerId = partner ? partner.id : undefined
  const sku = product.sku
  const decision = decide({ product, partner, conditions, contracts, qty, date, salesOrg })
  const { listPrice, maxDiscountPercent, terms, price, discount, ceiling, context, source } = decision
  const contractPrice = decision.amount
  const discountPercent = listPrice > 0 ? round2(((listPrice - contractPrice) / listPrice) * 100) : 0
  const applied = new Set([ceiling, price || discount].filter(Boolean))
  const notApplied = conditions
    .filter((c) => matches(c, partnerId, sku) && !applied.has(c) && (c.partnerId === partnerId || c.kind === 'maxDiscount' || !c.partnerId))
    .map((c) => ({ id: c._id, kind: c.kind, reason: ruledOut(c, context) || otherSalesOrg(c, salesOrg) || setAsideBy(c, terms) || outranked(c, { price, discount, ceiling }) }))
    .filter((c) => c.reason)
  const contractNumber = terms.term ? terms.term.contractNumber : null
  return { sku, qty, listPrice, contractPrice: round2(contractPrice), discountPercent, maxDiscountPercent, source, lineTotal: round2(contractPrice * qty), notApplied, contractNumber }
}

function setAsideBy (condition, terms) {
  return terms.setAside.has(condition) ? `price list ${terms.number} prices this product for this customer` : null
}

function outranked (condition, { price, discount, ceiling }) {
  if (condition.kind === 'contractDiscount' && price) return 'a contract price takes precedence'
  if (condition.kind === 'contractPrice' && price) return 'a more specific contract price applies'
  if (condition.kind === 'contractDiscount' && discount) return 'a more specific discount applies'
  if (condition.kind === 'maxDiscount' && ceiling) return 'a more specific discount limit applies'
  return null
}

function quote ({ products, partner, conditions, contracts = [], lines, date = today(), salesOrg }) {
  const bySku = new Map(products.map((m) => [m.sku, m]))
  const priced = []
  for (const line of lines) {
    const product = bySku.get(line.sku)
    if (!product) {
      priced.push({ sku: line.sku, qty: line.qty ?? 1, unknown: true })
      continue
    }
    priced.push(priceLine({ product, partner, conditions, contracts, qty: line.qty ?? 1, date, salesOrg }))
  }
  const total = round2(priced.reduce((sum, l) => sum + (l.lineTotal || 0), 0))
  return { partnerId: partner ? partner.id : null, date, salesOrg: salesOrg || null, lines: priced, total }
}

module.exports = { DEFAULT_MAX_DISCOUNT, specificity, matches, mostSpecific, round2, decide, priceLine, quote, conditionStatus, ruledOut, today, dayText }
