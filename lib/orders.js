const { findAll } = require('./db')
const { emit } = require('./events')
const { getSettings } = require('./settings')
const { badRequest } = require('./errors')
const { next: nextCounter, formatDocumentNumber, STARTS } = require('./counters')
const { resolvePartner, creditStanding, widenSalesOrgs } = require('./partners')
const { decide } = require('./credit')
const { withCurrent } = require('./spelling')
const { upgradeOrderRecord, findOrderByReference } = require('./legacy')
const { cents, discountOf, lineNet, netOfLines } = require('./line-amounts')
const { paymentSent } = require('./checkout-payment')
const { openItemReader, openItemFor } = require('./open-items')
const { canPayInvoice } = require('./return-moves')

const LINE_STEP = 10

const STATUSES = ['created', 'confirmed', 'shipped', 'invoiced', 'canceled']
const TRANSITIONS = {
  created: ['confirmed', 'canceled'],
  confirmed: ['shipped', 'canceled'],
  shipped: ['invoiced'],
  invoiced: [],
  canceled: []
}

function nextStatuses (status) {
  return TRANSITIONS[status] || []
}

const CANCEL_REASONS = [
  'Customer request',
  'Credit rejected',
  'Out of stock',
  'Pricing error',
  'Duplicate order',
  'Canceled in the web shop'
]

function openQty (line) {
  return Math.max(0, (Number(line.qty) || 0) - (Number(line.shippedQty) || 0) - (Number(line.closedQty) || 0))
}

function waitingShipments (order) {
  return (order.shipments || []).filter((s) => s.status !== 'posted')
}

function reservedQty (order, line) {
  let reserved = 0
  for (const s of waitingShipments(order)) {
    for (const l of s.lines || []) if (l.item === line.item) reserved += Number(l.qty) || 0
  }
  return reserved
}

function uncoveredQty (order, line) {
  return Math.max(0, openQty(line) - reservedQty(order, line))
}

function totals (order) {
  const lines = order.lines || []
  return {
    ordered: lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0),
    shipped: lines.reduce((sum, l) => sum + (Number(l.shippedQty) || 0), 0),
    open: lines.reduce((sum, l) => sum + openQty(l), 0)
  }
}

function netOf (order) {
  return netOfLines(order.lines)
}

function shippingStatus (order) {
  const { shipped, open } = totals(order)
  if (shipped === 0) return 'none'
  return open > 0 ? 'partial' : 'full'
}

function billingStatus (order) {
  if (!order.invoice) return 'none'
  return order.invoice.status === 'credited' ? 'credited' : 'invoiced'
}

function deriveStatus (order) {
  if (order.header === 'canceled') return 'canceled'
  if (order.invoice) return 'invoiced'
  if (totals(order).shipped > 0) return 'shipped'
  return order.header === 'confirmed' ? 'confirmed' : 'created'
}

function overallStatus (order) {
  if (order.header === 'canceled') return 'Canceled'
  if (order.invoice) return 'Completed'
  return order.header === 'confirmed' ? 'In process' : 'Open'
}

function nextMoves (order) {
  if (order.header === 'canceled' || order.invoice) return []
  if (order.header === 'created') return ['confirmed', 'canceled']
  const { shipped, open } = totals(order)
  if (shipped === 0) return open > 0 ? ['shipped', 'canceled'] : ['canceled']
  return open > 0 ? ['shipped'] : ['invoiced']
}

function abilities (order, openItem = null) {
  const { shipped, open } = totals(order)
  const live = order.header === 'confirmed' && !order.invoice
  const held = order.creditStatus === 'held' && order.header !== 'canceled'
  const waiting = live ? waitingShipments(order)[0] : undefined
  const uncovered = order.lines.reduce((sum, l) => sum + uncoveredQty(order, l), 0)
  return {
    confirm: order.header === 'created' && !held,
    ship: live && uncovered > 0,
    post: waiting ? waiting.number : false,
    close: live && uncovered > 0,
    invoice: live && open === 0 && shipped > 0,
    pay: canPayInvoice(order.invoice && { ...order.invoice, ...openItem }),
    cancel: order.header !== 'canceled' && !order.invoice && shipped === 0,
    release: held,
    reject: held,
    repeat: order.header === 'canceled' && !order.repeatedAs
  }
}

function upgradeOrder (raw) {
  const stored = upgradeOrderRecord(withCurrent(raw, ['header', 'status', 'cancelReason']))
  const legacy = !stored.header
  const word = stored.status
  const wholeShipped = legacy && (word === 'shipped' || word === 'invoiced')
  const lines = (stored.lines || []).map((l, index) => ({
    ...l,
    item: l.item || (index + 1) * LINE_STEP,
    discount: discountOf(l),
    shippedQty: wholeShipped ? Number(l.qty) || 0 : (Number(l.shippedQty) || 0),
    closedQty: Number(l.closedQty) || 0
  }))
  let header = stored.header
  if (legacy) header = ['created', 'confirmed', 'canceled'].includes(word) ? word : 'confirmed'
  let invoice = stored.invoice || null
  if (legacy && word === 'invoiced') {
    const at = [...(stored.history || [])].reverse().find((h) => h.status === 'invoiced')
    invoice = { number: null, legacy: true, createdAt: at ? at.at : stored.createdAt, status: 'open' }
  }
  const { status: _word, ...rest } = stored
  const creditStatus = stored.creditStatus !== undefined ? stored.creditStatus : (stored.partnerId ? 'approved' : null)
  return {
    ...rest,
    header,
    lines,
    shipments: stored.shipments || [],
    invoice,
    history: (stored.history || []).map((h) => withCurrent(h, ['status', 'reason'])),
    creditStatus,
    creditReason: stored.creditReason ?? null,
    creditDecidedAt: stored.creditDecidedAt ?? null,
    payment: stored.payment ?? null,
    shipping: Number(stored.shipping) || 0,
    repeatOf: stored.repeatOf ?? null,
    repeatedAs: stored.repeatedAs ?? null,
    salesOrg: stored.salesOrg || '1000',
    salesOrgName: stored.salesOrgName ?? null
  }
}

function view (stored) {
  const order = upgradeOrder(stored)
  return { ...order, status: deriveStatus(order) }
}

const referenceText = (value) => (value === undefined || value === null || String(value).trim() === '' ? null : String(value).trim())

function findByReference (cols, reference) {
  return findOrderByReference(cols.salesOrders, reference)
}

function discountSent (line, qty, price, index) {
  if (line.discount === undefined || line.discount === null) return 0
  const most = cents(qty * price)
  const discount = typeof line.discount === 'number' ? cents(line.discount) : NaN
  if (!(discount >= 0 && discount <= most)) throw badRequest(`Line ${index + 1}: the discount must be an amount from 0 to ${most}, the line's quantity × price.`)
  return discount
}

function shippingSent (value, total) {
  if (value === undefined || value === null) return 0
  const shipping = typeof value === 'number' ? cents(value) : NaN
  if (!(shipping >= 0)) throw badRequest('The shipping must be an amount of 0 or more.')
  const whole = total === undefined || total === null ? NaN : Number(total)
  if (Number.isFinite(whole) && shipping > cents(whole)) {
    throw badRequest(`The shipping (${shipping}) is more than the order's total (${cents(whole)}), which includes it.`)
  }
  return shipping
}

async function createOrder (cols, input, params) {
  const reference = referenceText(input && input.purchaseOrderByCustomer)
  if (!reference) throw badRequest("purchaseOrderByCustomer (the customer's order number) is required")
  const existing = await findByReference(cols, reference)
  if (existing) return view(existing)
  const shipping = shippingSent(input.shipping, input.total)
  const partner = await resolvePartner(cols, input)
  const lines = (input.lines || []).map((l, index) => ({
    item: (index + 1) * LINE_STEP,
    sku: l.sku,
    qty: Number(l.qty) || 1,
    price: Number(l.price) || 0,
    discount: discountSent(l, Number(l.qty) || 1, Number(l.price) || 0, index),
    customerLineReference: referenceText(l.customerLineReference),
    shippedQty: 0,
    closedQty: 0
  }))
  return newOrder(cols, {
    reference,
    partner,
    lines,
    currency: input.currency || 'USD',
    salesOrg: typeof input.salesOrg === 'string' && input.salesOrg.trim() ? input.salesOrg.trim() : '1000',
    salesOrgName: typeof input.salesOrgName === 'string' && input.salesOrgName.trim() ? input.salesOrgName.trim() : null,
    total: input.total,
    shipping,
    payment: paymentSent(input.payment)
  }, params)
}

async function newOrder (cols, fields, params) {
  const { partner, lines, currency, payment, repeatOf } = fields
  const net = netOfLines(lines)
  const credit = decide({ partner, ...await creditStanding(cols, partner), net: payment ? 0 : net, currency })
  const number = formatDocumentNumber(await nextCounter(cols, 'salesOrder', STARTS.salesOrder))
  const at = new Date().toISOString()
  const repeat = repeatOf ? { repeatOf } : {}
  const shipping = Number(fields.shipping) || 0
  const order = {
    _id: number,
    number,
    purchaseOrderByCustomer: fields.reference,
    partnerId: partner ? partner.id : null,
    lines,
    currency,
    salesOrg: fields.salesOrg,
    salesOrgName: fields.salesOrgName,
    total: Number(fields.total ?? cents(net + shipping)),
    shipping,
    header: 'created',
    status: 'created',
    shipments: [],
    invoice: null,
    creditStatus: credit.status,
    creditReason: credit.reason,
    creditDecidedAt: null,
    payment,
    ...repeat,
    history: [{ status: 'created', at, ...repeat }, ...(credit.status === 'held' ? [{ status: 'held', at, reason: credit.reason }] : [])],
    createdAt: at
  }
  await cols.salesOrders.replaceOne({ _id: number }, order, { upsert: true })
  if (partner) await widenSalesOrgs(cols, partner.id, order.salesOrg)
  if (credit.status === 'held') await emit(cols, 'SalesOrder.Changed', salesOrderData(order, null, credit.reason), params)
  return view(order)
}

async function listOrders (cols, options = {}) {
  const [rows, openItem] = await Promise.all([
    findAll(cols.salesOrders, {}, { limit: options.limit ?? 500, sort: { _id: -1 } }),
    openItemReader(cols)
  ])
  return rows.map(view).map((order) => ({ ...order, can: abilities(order, openItem(order)) }))
}

async function getOrder (cols, number) {
  const found = await cols.salesOrders.findOne({ _id: number })
  return found ? view(found) : null
}

function setStatus (cols, number, status, params, options) {
  return require('./fulfilment').setStatus(cols, number, status, params, options)
}

async function describeOrder (cols, stored) {
  const order = view(stored)
  const partner = order.partnerId
    ? await cols.businessPartners.findOne({ _id: order.partnerId })
    : null
  const products = new Map()
  const lines = []
  for (const line of order.lines) {
    // biome-ignore lint/performance/noAwaitInLoops: one product per line, in line order
    const product = products.get(line.sku) || await cols.products.findOne({ _id: line.sku })
    if (product) products.set(line.sku, product)
    lines.push({
      ...line,
      openQty: openQty(line),
      uncoveredQty: uncoveredQty(order, line),
      name: product ? product.name : line.sku,
      unit: product && product.unit ? product.unit : 'EA',
      amount: lineNet(line)
    })
  }
  const named = (l) => ({ ...l, name: lines.find((x) => x.item === l.item)?.name || l.sku, unit: lines.find((x) => x.item === l.item)?.unit || 'EA' })
  const settings = await getSettings(cols)
  const ownNames = settings.warehouses || {}
  const warehouses = new Map()
  for (const product of products.values()) {
    for (const w of product.warehouses || []) {
      const own = ownNames[w.code] && ownNames[w.code].name
      warehouses.set(w.code, { code: w.code, name: own || w.name || w.code })
    }
  }
  const openItem = order.invoice ? await openItemFor(cols, order) : null
  const can = abilities(order, openItem)
  const net = cents(lines.reduce((sum, l) => sum + l.amount, 0))
  const total = cents(Number(order.total ?? net))
  return {
    ...order,
    lines,
    nextStatuses: nextMoves(order),
    partner: partner
      ? { id: partner.id, name: partner.name, paymentTerms: partner.paymentTerms }
      : null,
    shippingStatus: shippingStatus(order),
    billingStatus: billingStatus(order),
    overall: overallStatus(order),
    credit: order.creditStatus ? { status: order.creditStatus, reason: order.creditReason, decidedAt: order.creditDecidedAt } : null,
    can,
    shipments: order.shipments.map((s) => ({ ...s, lines: s.lines.map(named) })),
    invoice: order.invoice ? { ...order.invoice, lines: (order.invoice.lines || []).map(named), ...openItem } : null,
    creditMemos: await require('./credit-memos').creditMemosOf(cols, order),
    returnOrders: await require('./credit-memos').returnOrdersOf(cols, order.number),
    payments: await require('./payments').paymentsOf(cols, order.number),
    warehouses: [...warehouses.values()],
    net,
    tax: cents(total - net - order.shipping),
    total,
    cancelReasons: can.cancel ? CANCEL_REASONS : [],
    closeReasons: can.close ? require('./fulfilment').CLOSE_REASONS : []
  }
}

function eventItems (lines) {
  return (lines || []).map((l) => ({ SalesOrderItem: l.item, Material: l.sku, Quantity: l.qty, CustomerLineReference: l.customerLineReference ?? null }))
}

function salesOrderData (order, before, reason = null) {
  return {
    SalesOrder: order.number,
    PurchaseOrderByCustomer: order.purchaseOrderByCustomer ?? null,
    SoldToParty: order.partnerId ?? null,
    SalesOrganization: order.salesOrg ?? null,
    TransactionCurrency: order.currency ?? null,
    OverallStatus: deriveStatus(order),
    PrevOverallStatus: before ? deriveStatus(before) : null,
    CreditBlock: order.creditStatus === 'held',
    PrevCreditBlock: before ? before.creditStatus === 'held' : false,
    Reason: reason,
    Items: eventItems(order.lines)
  }
}

function withReferences (order, lines) {
  return (lines || []).map((l) => ({ ...l, customerLineReference: l.customerLineReference ?? (order.lines || []).find((x) => x.item === l.item)?.customerLineReference ?? null }))
}

function billingData (order, doc, type, refs = {}) {
  return {
    BillingDocument: doc.number,
    BillingDocumentType: type,
    SalesOrder: order.number,
    PurchaseOrderByCustomer: order.purchaseOrderByCustomer ?? null,
    SoldToParty: order.partnerId ?? null,
    ReferenceBillingDocument: refs.referenceBillingDocument ?? null,
    CustomerReturn: refs.customerReturn ?? null,
    CustomerReturnReference: refs.customerReturnReference ?? null,
    TotalNetAmount: doc.net ?? null,
    TaxAmount: doc.tax ?? null,
    ShippingAmount: Number(doc.shipping) || 0,
    TotalGrossAmount: doc.total ?? null,
    TransactionCurrency: order.currency ?? null,
    Items: eventItems(withReferences(order, doc.lines))
  }
}

module.exports = {
  STATUSES, TRANSITIONS, CANCEL_REASONS, LINE_STEP,
  cents, netOf, openQty, waitingShipments, reservedQty, uncoveredQty, totals, shippingStatus, billingStatus, deriveStatus, overallStatus, nextMoves, abilities,
  upgradeOrder, view, nextStatuses, createOrder, newOrder, findByReference, listOrders, getOrder, describeOrder, setStatus,
  eventItems, salesOrderData, billingData, withReferences
}
