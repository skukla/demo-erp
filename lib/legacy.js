const OLD = {
  orderId: 'commerceOrderId',
  orderNumber: 'commerceIncrementId',
  lineId: 'commerceItemId',
  returnId: 'commerceReturnId',
  returnNumber: 'commerceReturnIncrementId',
  shipmentId: 'commerceShipmentId',
  invoiceId: 'commerceInvoiceId'
}

const REASONS = {
  'Cancelled in Commerce': 'Canceled in the web shop',
  'Canceled in Commerce': 'Canceled in the web shop',
  'Put on hold in Commerce': 'Put on hold in the web shop',
  "Customer's website account is closed in Commerce": "Customer's website account is closed"
}

const has = (record, key) => Boolean(record) && Object.prototype.hasOwnProperty.call(record, key)
const text = (value) => (value === undefined || value === null || value === '' ? null : String(value))

function reasonNow (value) {
  return typeof value === 'string' && has(REASONS, value) ? REASONS[value] : value
}

function without (record, keys) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))
}

function upgradeLine (line) {
  if (!has(line, OLD.lineId)) return line
  return { ...without(line, [OLD.lineId]), customerLineReference: line.customerLineReference ?? text(line[OLD.lineId]) }
}

function upgradeDocument (doc, oldKey) {
  if (!doc) return doc
  const lines = Array.isArray(doc.lines) ? { lines: doc.lines.map(upgradeLine) } : {}
  if (!has(doc, oldKey)) return { ...doc, ...lines }
  return { ...without(doc, [oldKey]), ...lines, externalReference: doc.externalReference ?? text(doc[oldKey]) }
}

function upgradeOrderRecord (stored) {
  if (!stored) return stored
  const reference = stored.purchaseOrderByCustomer ?? text(stored[OLD.orderNumber]) ?? text(stored[OLD.orderId])
  const order = { ...without(stored, [OLD.orderId, OLD.orderNumber]), purchaseOrderByCustomer: reference ?? null }
  if (Array.isArray(stored.lines)) order.lines = stored.lines.map(upgradeLine)
  if (Array.isArray(stored.shipments)) order.shipments = stored.shipments.map((s) => upgradeDocument(s, OLD.shipmentId))
  if (stored.invoice) order.invoice = upgradeDocument(stored.invoice, OLD.invoiceId)
  if (Array.isArray(stored.creditMemos)) order.creditMemos = stored.creditMemos.map((m) => upgradeDocument(m, OLD.invoiceId))
  if (has(stored, 'cancelReason')) order.cancelReason = reasonNow(stored.cancelReason)
  if (has(stored, 'creditReason')) order.creditReason = reasonNow(stored.creditReason)
  if (Array.isArray(stored.history)) order.history = stored.history.map((h) => (has(h, 'reason') ? { ...h, reason: reasonNow(h.reason) } : h))
  return order
}

function upgradeReturnRecord (stored) {
  if (!stored) return stored
  const reference = stored.customerReturnReference ?? text(stored[OLD.returnId])
  const record = { ...without(stored, [OLD.returnId, OLD.returnNumber]), customerReturnReference: reference ?? null }
  if (Array.isArray(stored.lines)) record.lines = stored.lines.map(upgradeLine)
  if (stored.creditMemo) record.creditMemo = upgradeDocument(stored.creditMemo, OLD.invoiceId)
  return record
}

async function findOrderByReference (collection, reference) {
  return (await collection.findOne({ purchaseOrderByCustomer: reference })) ||
    collection.findOne({ [OLD.orderNumber]: reference })
}

async function findReturnByReference (collection, reference) {
  return (await collection.findOne({ customerReturnReference: reference })) ||
    collection.findOne({ [OLD.returnId]: reference })
}

module.exports = { upgradeOrderRecord, upgradeReturnRecord, upgradeLine, reasonNow, findOrderByReference, findReturnByReference }
