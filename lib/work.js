const { listOrders, abilities, netOf, cents } = require('./orders')
const { listPartners } = require('./partners')
const { pending, failed } = require('./events')
const { listReturns } = require('./returns')
const { returnMoves } = require('./return-moves')

const { CUES, ORDER_CUE_ABILITIES } = require('./cues')

function orderCues (order) {
  const can = order.can || abilities(order)
  const cues = {}
  for (const [key, moves] of Object.entries(ORDER_CUE_ABILITIES)) cues[key] = moves.some((move) => Boolean(can[move]))
  return cues
}

function recentDocuments (orders, limit = 5) {
  const rows = []
  for (const order of orders) {
    const last = (order.history || []).reduce((at, h) => (h.at > at ? h.at : at), order.createdAt || '')
    rows.push({ kind: 'order', number: order.number, at: last, title: `Sales Order ${order.number}` })
    for (const s of order.shipments || []) {
      rows.push({ kind: 'shipment', number: s.number, at: s.postedAt || s.createdAt, title: `Shipment ${s.number}` })
    }
    if (order.invoice && order.invoice.number) {
      rows.push({ kind: 'invoice', number: order.invoice.number, at: order.invoice.createdAt, title: `Invoice ${order.invoice.number}` })
    }
  }
  return rows.filter((r) => r.at).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit)
}

async function workList (cols) {
  const [orders, partners, waiting, dead, returns] = await Promise.all([listOrders(cols), listPartners(cols), pending(cols), failed(cols), listReturns(cols)])
  const counts = { toConfirm: 0, onHold: 0, toShip: 0, toInvoice: 0, invoicesToCollect: 0, toPost: 0, returnsToReceive: 0, returnsToCredit: 0, blockedCustomers: 0, eventsFailed: dead.length, eventsPending: waiting.length }
  let amount = 0
  const currencies = new Set()
  for (const order of orders) {
    const cues = orderCues(order)
    for (const key of Object.keys(cues)) if (cues[key]) counts[key] += 1
    counts.toPost += (order.shipments || []).filter((s) => s.status !== 'posted').length
    if (order.can.pay) counts.invoicesToCollect += 1
    if (order.header !== 'canceled' && !order.invoice) {
      amount += netOf(order)
      currencies.add(order.currency || 'USD')
    }
  }
  for (const r of returns) {
    const can = returnMoves(r)
    if (can.receive) counts.returnsToReceive += 1
    if (can.credit) counts.returnsToCredit += 1
  }
  counts.blockedCustomers = partners.filter((p) => (p.blocking && p.blocking !== 'open') || p.websiteAccount === 'closed').length
  return {
    counts,
    openValue: { amount: cents(amount), currency: currencies.size === 1 ? [...currencies][0] : null },
    recent: recentDocuments(orders)
  }
}

module.exports = { CUES, orderCues, recentDocuments, workList }
