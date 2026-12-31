function appliesToOf (list) {
  return list.appliesTo || (list.priceGroup ? 'priceGroup' : 'customer')
}

const within = (date, from, to) => !(from && date < from) && !(to && date > to)

function isInForce (list, date) {
  return Boolean(list) && list.status === 'active' && within(date, list.startingDate, list.endingDate)
}

function lineInForce (line, date) {
  return within(date, line.startingDate, line.endingDate)
}

const startOf = (line, list) => String(line.startingDate || list.startingDate || '')

function outranks (a, b) {
  const [sa, sb] = [startOf(a.line, a.list), startOf(b.line, b.list)]
  if (sa !== sb) return sa > sb
  return String(a.list.number) > String(b.list.number)
}

const minQtyOf = (line) => Number(line.minQty) || 1

function winners (lists, date) {
  const held = new Map()
  for (const list of lists.filter((l) => isInForce(l, date))) {
    for (const line of (list.lines || []).filter((l) => lineInForce(l, date))) {
      const key = JSON.stringify([line.sku, minQtyOf(line)])
      const candidate = { list, line }
      if (!held.has(key) || outranks(candidate, held.get(key))) held.set(key, candidate)
    }
  }
  return held
}

function publishedLine ({ line, list }) {
  const value = line.kind === 'price' ? { price: Number(line.price) } : { percent: Number(line.percent) }
  return { sku: line.sku, kind: line.kind, ...value, minQty: minQtyOf(line), contractNumber: list.number, appliesTo: appliesToOf(list) }
}

const byLine = (a, b) => (a.sku === b.sku ? a.minQty - b.minQty : (a.sku < b.sku ? -1 : 1))

function partnerPricesInForce (lists, customer, date) {
  const own = winners(lists.filter((l) => appliesToOf(l) === 'customer' && l.partnerId === customer.id), date)
  const group = customer.priceGroup
    ? winners(lists.filter((l) => appliesToOf(l) === 'priceGroup' && l.priceGroup === customer.priceGroup), date)
    : new Map()
  for (const [key, found] of group) if (!own.has(key)) own.set(key, found)
  return [...own.values()].map(publishedLine).sort(byLine)
}

function pricesInForce (lists, customers, date) {
  return [...customers]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((c) => ({ partnerId: c.id, lines: partnerPricesInForce(lists, c, date) }))
    .filter((item) => item.lines.length > 0)
}

module.exports = { appliesToOf, isInForce, lineInForce, pricesInForce, partnerPricesInForce }
