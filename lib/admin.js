const { COLLECTIONS, findAll } = require('./db')
const { findOrderByReference, upgradeOrderRecord } = require('./legacy')
const { stamp } = require('./settings')

const WIPED = COLLECTIONS.filter((name) => name !== 'counters' && name !== 'settings')

async function wipe (cols) {
  const removed = {}
  for (const name of WIPED) {
    const result = await cols[name].deleteMany({})
    removed[name] = (result && result.deletedCount) || 0
  }
  await stamp(cols, { lastWipeAt: new Date().toISOString(), warehouses: {} })
  return removed
}

const PAGE = 500

const entryOf = (numbers) => (entry) =>
  (entry.data && numbers.has(String(entry.data.SalesOrder))) ||
  (entry.value && numbers.has(String(entry.value.number)))

async function removeEntries (cols, numbers) {
  const ids = []
  for (let skip = 0; ; skip += PAGE) {
    const page = await cols.events.find({}, { sort: { _id: 1 }, skip, limit: PAGE }).toArray()
    ids.push(...page.filter(entryOf(numbers)).map((entry) => entry._id))
    if (page.length < PAGE) break
  }
  for (const _id of ids) await cols.events.deleteMany({ _id })
  return ids.length
}

async function ordersToRemove (cols, references) {
  const found = []
  const notFound = []
  for (const reference of references) {
    const stored = await findOrderByReference(cols.salesOrders, reference)
    if (stored) found.push(stored)
    else notFound.push(reference)
  }
  const orders = [...found]
  for (let i = 0; i < orders.length; i += 1) {
    orders.push(...await findAll(cols.salesOrders, { repeatOf: orders[i].number }))
  }
  return { orders: orders.map(upgradeOrderRecord), removed: found.map((o) => upgradeOrderRecord(o).purchaseOrderByCustomer), notFound }
}

async function removeOrder (cols, order, removed) {
  const returns = await findAll(cols.returnOrders, { orderNumber: order.number }, { limit: 10000 })
  removed.shipments += (order.shipments || []).length
  removed.invoices += order.invoice ? 1 : 0
  removed.creditMemos += (order.creditMemos || []).length + returns.filter((r) => r.creditMemo).length
  removed.returnOrders += (await cols.returnOrders.deleteMany({ orderNumber: order.number })).deletedCount || 0
  removed.payments += (await cols.payments.deleteMany({ orderNumber: order.number })).deletedCount || 0
  removed.salesOrders += (await cols.salesOrders.deleteMany({ _id: order._id })).deletedCount || 0
}

async function removeOrders (cols, references) {
  const { orders, removed: named, notFound } = await ordersToRemove(cols, [...new Set(references)])
  const removed = { salesOrders: 0, shipments: 0, invoices: 0, creditMemos: 0, returnOrders: 0, payments: 0, events: 0 }
  for (const order of orders) await removeOrder(cols, order, removed)
  removed.events = await removeEntries(cols, new Set(orders.map((o) => String(o.number))))
  return { removed, references: { removed: named, notFound } }
}

module.exports = { WIPED, wipe, removeOrders }
