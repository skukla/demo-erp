const { badRequest } = require('./errors')
const { newOrder } = require('./orders')
const { getPartner } = require('./partners')
const { mustExist, save, stamp, dayOf } = require('./fulfilment')

async function repeatOrder (cols, number, params) {
  const original = await mustExist(cols, number)
  if (original.header !== 'canceled') throw badRequest(`Sales order ${number} is not canceled; only a canceled order is repeated.`)
  if (original.repeatedAs) {
    const when = (original.history || []).find((h) => h.status === 'repeated')
    throw badRequest(`This order was repeated as sales order ${original.repeatedAs} on ${dayOf(when ? when.at : original.createdAt)}.`)
  }
  const repeat = await newOrder(cols, {
    reference: null,
    partner: original.partnerId ? await getPartner(cols, original.partnerId) : null,
    lines: original.lines.map((l) => ({ item: l.item, sku: l.sku, qty: l.qty, price: l.price, discount: l.discount, customerLineReference: null, shippedQty: 0, closedQty: 0 })),
    currency: original.currency,
    salesOrg: original.salesOrg,
    salesOrgName: original.salesOrgName,
    total: original.total,
    shipping: original.shipping,
    payment: null,
    repeatOf: number
  }, params)
  await save(cols, { ...original, repeatedAs: repeat.number, history: [...original.history, { status: 'repeated', at: stamp(), order: repeat.number }] })
  return repeat
}

module.exports = { repeatOrder }
