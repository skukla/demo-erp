const { partnerPricesInForce, appliesToOf } = require('./contract-prices')
const { decide, matches } = require('./pricing')

function listsOf (lists, customer) {
  return lists.filter((l) => (appliesToOf(l) === 'customer' && l.partnerId === customer.id) ||
    (appliesToOf(l) === 'priceGroup' && customer.priceGroup && l.priceGroup === customer.priceGroup))
}

function productsOf (products, named) {
  return products.filter((p) => p.type !== 'configurable' || named.has(p.sku))
}

function breaksOf (sku, listed, conditions, customerId, salesOrg) {
  const breaks = new Set([1])
  for (const line of listed) if (line.sku === sku) breaks.add(line.minQty)
  for (const c of conditions) if (c.minQty && matches(c, customerId, sku, salesOrg)) breaks.add(Number(c.minQty))
  return [...breaks].sort((a, b) => a - b)
}

function valueOf (decision) {
  if (decision.source === 'list') return null
  if (decision.source === 'contractPrice') return { kind: 'price', price: decision.amount }
  return decision.percent > 0 ? { kind: 'discount', percent: decision.percent } : null
}

function originOf (decision) {
  const term = decision.terms.term
  return term ? { contractNumber: term.contractNumber, appliesTo: term.appliesTo } : { contractNumber: null, appliesTo: 'customer' }
}

function netPricesFor ({ products, conditions, lists, customer, date, salesOrgs = [] }) {
  const partner = { id: customer.id, priceGroup: customer.priceGroup || null }
  const contracts = listsOf(lists, partner)
  const theirs = conditions.filter((c) => !c.partnerId || c.partnerId === partner.id)
  const everywhere = (lines) => lines.map((line) => ({ ...line, salesOrg: null }))
  const scoped = theirs.some((c) => c.salesOrg)
  if (!scoped) return everywhere(linesFor({ products, contracts, theirs, partner, date }))
  if (salesOrgs.length === 0) return everywhere(linesFor({ products, contracts, theirs: theirs.filter((c) => !c.salesOrg), partner, date }))
  return [...salesOrgs].sort().flatMap((salesOrg) =>
    linesFor({ products, contracts, theirs, partner, date, salesOrg }).map((line) => ({ ...line, salesOrg })))
}

function linesFor ({ products, contracts, theirs, partner, date, salesOrg }) {
  const listed = partnerPricesInForce(contracts, partner, date)
  const named = new Set([...listed.map((l) => l.sku), ...theirs.filter((c) => c.sku).map((c) => c.sku)])
  const lines = []
  for (const product of productsOf(products, named)) {
    let previous = null
    for (const qty of breaksOf(product.sku, listed, theirs, partner.id, salesOrg)) {
      const decision = decide({ product, partner, conditions: theirs, contracts, qty, date, salesOrg })
      const value = valueOf(decision)
      const key = JSON.stringify(value)
      if (value && key !== previous) lines.push({ sku: product.sku, ...value, minQty: qty, ...originOf(decision) })
      previous = key
    }
  }
  return lines.sort((a, b) => (a.sku === b.sku ? a.minQty - b.minQty : (a.sku < b.sku ? -1 : 1)))
}

function netPricesInForce ({ products, conditions, lists, customers, date, salesOrgs = [] }) {
  return [...customers]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((c) => ({ partnerId: c.id, lines: netPricesFor({ products, conditions, lists, customer: c, date, salesOrgs }) }))
    .filter((item) => item.lines.length > 0)
}

module.exports = { netPricesFor, netPricesInForce }
