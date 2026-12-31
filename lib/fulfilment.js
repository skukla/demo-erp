const { badRequest, notFound } = require('./errors')
const { next: nextCounter, formatDocumentNumber, STARTS } = require('./counters')
const { emit, receive } = require('./events')
const { originOf } = require('./inbound')
const { findAll } = require('./db')
const orders = require('./orders')
const { getProduct } = require('./products')
const { goodsMoves, refuseIfShort, issueGoods, shortfallNote } = require('./goods-issue')
const { getPartner } = require('./partners')
const { getSettings } = require('./settings')
const { blockingRefusal } = require('./credit')
const { daysOf, dueDate, termsFor } = require('./terms')
const { openItemFor, openItemReader } = require('./open-items')
const { companyOf, DEFAULT_COMPANY_CODE } = require('./setup')
const { salesOrganizationsOf, websitesOf } = require('./sales-organizations')
const { discountOf, lineNet } = require('./line-amounts')

const { STATUSES, CANCEL_REASONS, openQty, reservedQty, uncoveredQty, waitingShipments, totals, nextMoves, deriveStatus, upgradeOrder, listOrders, eventItems, salesOrderData, billingData } = orders

const CLOSE_REASONS = ['Customer request', 'Out of stock', 'Product discontinued']

const CARD_REFUND = 'Paid by card in the web shop: the card payment is refunded there, not by the ERP.'

const FIRST = { shipment: STARTS.shipment, invoice: STARTS.invoice }

async function load (cols, number) {
  const found = await cols.salesOrders.findOne({ _id: number })
  return found ? upgradeOrder(found) : null
}

function external (options) {
  return originOf(options)
}

async function journalExternal (cols, options, summary, value) {
  const origin = external(options)
  if (!origin) return undefined
  return receive(cols, origin, summary(origin), value)
}

const invoiceRef = (invoice) => invoice.number || 'before invoices were numbered'

async function save (cols, order) {
  const next = { ...order, status: deriveStatus(order) }
  await cols.salesOrders.replaceOne({ _id: order._id }, next, { upsert: true })
  return next
}

const stamp = () => new Date().toISOString()

function dayOf (iso) {
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
}

function whenStatus (order, status) {
  const entry = [...(order.history || [])].reverse().find((h) => h.status === status)
  return entry ? entry.at : order.createdAt
}

async function unitOf (cols, sku) {
  const product = await cols.products.findOne({ _id: sku })
  return product && product.unit ? product.unit : 'EA'
}

async function mustExist (cols, number) {
  const order = await load(cols, number)
  if (!order) throw notFound(`Sales order ${number}`)
  return order
}

function refuseIfCancelled (order) {
  if (order.header === 'canceled') throw badRequest(`This order was canceled on ${dayOf(whenStatus(order, 'canceled'))}.`)
}

async function refuseIfBlockedForSales (cols, lines) {
  for (const sku of new Set(lines.map((l) => l.sku))) {
    const product = await cols.products.findOne({ _id: sku })
    if (product && product.salesStatus === 'blocked') throw badRequest(`Product ${sku} is blocked for sales.`)
    if (product && product.salesStatus === 'discontinued') throw badRequest(`Product ${sku} is discontinued.`)
  }
}

async function refuseIfBlocked (cols, order, document) {
  if (!order.partnerId) return
  const refusal = blockingRefusal(await getPartner(cols, order.partnerId), document)
  if (refusal) throw badRequest(refusal)
}

async function confirmOrder (cols, number, params) {
  const order = await mustExist(cols, number)
  refuseIfCancelled(order)
  if (order.header === 'confirmed') throw badRequest(`This order was confirmed on ${dayOf(whenStatus(order, 'confirmed'))}.`)
  if (order.creditStatus === 'held') throw badRequest(`${order.creditReason}. Release the order first.`)
  const at = stamp()
  const next = await save(cols, { ...order, header: 'confirmed', history: [...order.history, { status: 'confirmed', at }] })
  await emit(cols, 'SalesOrder.Changed', salesOrderData(next, order), params)
  return next
}

async function cancelOrder (cols, number, reason, params, options = {}) {
  const order = await mustExist(cols, number)
  if (!CANCEL_REASONS.includes(reason)) throw badRequest(`a cancellation needs one of these reasons: ${CANCEL_REASONS.join(', ')}`)
  if (external(options) && order.header === 'canceled') return order
  refuseIfCancelled(order)
  if (order.invoice) throw badRequest(`This order was invoiced (${invoiceRef(order.invoice)}) and cannot be canceled.`)
  const { shipped } = totals(order)
  if (shipped > 0) {
    const posted = order.shipments.filter((s) => s.status === 'posted').map((s) => s.number).join(', ')
    throw badRequest(`This order has shipped (shipment ${posted}); a shipped order cannot be canceled.`)
  }
  const at = stamp()
  const note = order.payment ? { note: CARD_REFUND } : {}
  const removed = waitingShipments(order).map((s) => s.number)
  const removal = removed.length ? { removedShipments: removed } : {}
  const next = await save(cols, {
    ...order,
    header: 'canceled',
    cancelReason: reason,
    shipments: order.shipments.filter((s) => s.status === 'posted'),
    history: [...order.history, { status: 'canceled', at, reason, ...note, ...removal }]
  })
  await emit(cols, 'SalesOrder.Changed', salesOrderData(next, order, reason), params)
  await journalExternal(cols, options, (o) => `Sales order ${number} canceled in ${o.system}`, { number, reason })
  return next
}

function shipmentsCarrying (order, line) {
  const on = waitingShipments(order).filter((s) => (s.lines || []).some((l) => l.item === line.item)).map((s) => s.number)
  return `${on.length > 1 ? 'shipments' : 'shipment'} ${on.join(', ')}`
}

function refuseIfReserved (order, line, qty, unit) {
  const reserved = reservedQty(order, line)
  const uncovered = uncoveredQty(order, line)
  if (reserved === 0 || qty <= uncovered) return
  const shipments = shipmentsCarrying(order, line)
  if (uncovered === 0) throw badRequest(`Item ${line.item}: the ${openQty(line)} ${unit} still open are on ${shipments}, waiting to be posted. Post that shipment instead of creating another.`)
  throw badRequest(`Item ${line.item}: ${reserved} ${unit} are on ${shipments}, waiting to be posted; ${uncovered} ${unit} of ${line.qty} remain for a new shipment.`)
}

async function shipmentLines (cols, order, requested, { reserve = true } = {}) {
  const asked = (Array.isArray(requested) ? requested : []).filter((l) => Number(l.qty) > 0)
  if (asked.length === 0) throw badRequest('A shipment needs at least one line with a quantity.')
  const lines = []
  for (const ask of asked) {
    const item = Number(ask.item)
    const line = order.lines.find((l) => l.item === item)
    if (!line) throw badRequest(`Item ${ask.item} is not on this order.`)
    const qty = Number(ask.qty)
    if (!Number.isInteger(qty)) throw badRequest(`Item ${item}: the quantity must be a whole number.`)
    const open = openQty(line)
    if (qty > open) throw badRequest(`Item ${item}: ${open} ${await unitOf(cols, line.sku)} remain of ${line.qty}.`)
    if (reserve) refuseIfReserved(order, line, qty, await unitOf(cols, line.sku))
    lines.push({ item, sku: line.sku, qty, customerLineReference: line.customerLineReference ?? null })
  }
  return lines
}

function defaultWarehouse (products, lines) {
  const skus = [...new Set(lines.map((l) => l.sku))]
  const holds = new Map()
  for (const sku of skus) {
    for (const w of products.get(sku)?.warehouses || []) {
      if (!(Number(w.quantity) > 0)) continue
      const h = holds.get(w.code) || { skus: new Set(), stock: 0 }
      h.skus.add(sku)
      h.stock += Number(w.quantity)
      holds.set(w.code, h)
    }
  }
  if (holds.size === 0) return null
  const all = [...holds].filter(([, h]) => h.skus.size === skus.length).map(([code]) => code)
  if (all.length === 1) return all[0]
  return [...holds].sort((a, b) => b[1].stock - a[1].stock || (a[0] < b[0] ? -1 : 1))[0][0]
}

async function createShipment (cols, number, input, params) {
  const order = await mustExist(cols, number)
  refuseIfCancelled(order)
  if (order.header !== 'confirmed') throw badRequest('Confirm the order before shipping it.')
  if (order.invoice) throw badRequest(`This order was invoiced (${invoiceRef(order.invoice)}); nothing more ships against it.`)
  await refuseIfBlocked(cols, order, 'shipment')
  const lines = await shipmentLines(cols, order, input && input.lines)
  await refuseIfBlockedForSales(cols, lines)
  let warehouse = input && typeof input.warehouse === 'string' && input.warehouse.trim() ? input.warehouse.trim() : null
  if (!warehouse) {
    const products = new Map()
    for (const sku of new Set(lines.map((l) => l.sku))) products.set(sku, await getProduct(cols, sku))
    warehouse = defaultWarehouse(products, lines)
  }
  const shipment = {
    number: formatDocumentNumber(await nextCounter(cols, 'shipment', FIRST.shipment)),
    createdAt: stamp(),
    postedAt: null,
    status: 'open',
    warehouse,
    lines
  }
  return save(cols, { ...order, shipments: [...order.shipments, shipment] })
}

function deliveryData (order, shipment, before) {
  return {
    OutboundDelivery: shipment.number,
    SalesOrder: order.number,
    PurchaseOrderByCustomer: order.purchaseOrderByCustomer ?? null,
    SoldToParty: order.partnerId ?? null,
    GoodsMovementStatus: shipment.status,
    PrevGoodsMovementStatus: before.status,
    Plant: shipment.warehouse ?? null,
    Carrier: null,
    TrackingNumber: null,
    Items: eventItems(shipment.lines)
  }
}

async function postShipment (cols, number, shipmentNumber, params) {
  const order = await mustExist(cols, number)
  const shipment = order.shipments.find((s) => s.number === shipmentNumber)
  if (!shipment) throw notFound(`Shipment ${shipmentNumber} on sales order ${number}`)
  if (shipment.status === 'posted') throw badRequest(`Shipment ${shipmentNumber} was posted on ${dayOf(shipment.postedAt)}.`)
  refuseIfCancelled(order)
  await refuseIfBlockedForSales(cols, shipment.lines)
  const lines = order.lines.map((line) => ({ ...line }))
  for (const l of shipment.lines) {
    const line = lines.find((x) => x.item === l.item)
    const open = openQty(line)
    if (l.qty > open) throw badRequest(`Item ${l.item}: ${open} ${await unitOf(cols, line.sku)} remain of ${line.qty}.`)
    line.shippedQty += l.qty
  }
  const moves = await goodsMoves(cols, shipment)
  refuseIfShort(moves)
  const at = stamp()
  const posted = { ...shipment, status: 'posted', postedAt: at }
  const next = await save(cols, {
    ...order,
    lines,
    shipments: order.shipments.map((s) => (s.number === shipmentNumber ? posted : s)),
    history: [...order.history, { status: 'shipped', at, shipment: shipmentNumber }]
  })
  await issueGoods(cols, moves)
  await emit(cols, 'OutboundDelivery.GoodsIssueStatusChanged', deliveryData(next, posted, shipment), params)
  return next
}

async function receiveExternalShipment (cols, number, input, params) {
  const order = await mustExist(cols, number)
  const externalReference = input && input.externalReference !== undefined && input.externalReference !== null ? String(input.externalReference).trim() : ''
  if (!externalReference) throw badRequest('A shipment posted elsewhere needs its externalReference.')
  if (!external(input)) throw badRequest('A shipment posted elsewhere names the system it came from (origin.system).')
  if (order.shipments.some((s) => s.externalReference === externalReference)) return order
  refuseIfCancelled(order)
  const requested = (Array.isArray(input.lines) ? input.lines : []).map((i) => {
    const line = order.lines.find((l) => l.customerLineReference !== null && l.customerLineReference !== undefined && String(l.customerLineReference) === String(i.customerLineReference))
    if (!line) throw badRequest(`Customer line reference ${i.customerLineReference} is not on this order.`)
    return { item: line.item, qty: Number(i.qty) }
  })
  const sameLines = (s) => s.lines.length === requested.length && requested.every((r) => s.lines.some((l) => l.item === r.item && l.qty === r.qty))
  const own = order.shipments.find((s) => s.status === 'posted' && !s.externalReference && sameLines(s))
  if (own) {
    const next = await save(cols, { ...order, shipments: order.shipments.map((s) => (s === own ? { ...s, externalReference } : s)) })
    await journalExternal(cols, input, (o) => `Shipment ${externalReference} in ${o.system} is ERP shipment ${own.number} on sales order ${number}; nothing shipped twice`, { number, shipment: own.number, externalReference })
    return next
  }
  const lines = await shipmentLines(cols, order, requested, { reserve: false })
  const at = stamp()
  const shipment = {
    number: formatDocumentNumber(await nextCounter(cols, 'shipment', FIRST.shipment)),
    createdAt: at,
    postedAt: at,
    status: 'posted',
    warehouse: typeof input.warehouse === 'string' && input.warehouse.trim() ? input.warehouse.trim() : null,
    externalReference,
    lines
  }
  const shipped = order.lines.map((l) => {
    const part = lines.find((x) => x.item === l.item)
    return part ? { ...l, shippedQty: (Number(l.shippedQty) || 0) + part.qty } : l
  })
  const header = order.header === 'created' ? 'confirmed' : order.header
  const trimmed = trimWaitingShipments(order, shipped)
  const next = await save(cols, {
    ...order,
    header,
    lines: shipped,
    shipments: [...trimmed.shipments, shipment],
    history: [...order.history, ...(header !== order.header ? [{ status: 'confirmed', at }] : []), { status: 'shipped', at, shipment: shipment.number }]
  })
  const moves = await goodsMoves(cols, shipment, { lenient: true })
  await issueGoods(cols, moves)
  const shippedQty = shipment.lines.reduce((sum, l) => sum + l.qty, 0)
  const from = shipment.warehouse ? ` from ${shipment.warehouse}` : ''
  const trimNote = (o) => (trimmed.notes.length ? `; ${trimmed.notes.join('; ')}: its goods left in ${o.system}` : '')
  await journalExternal(cols, input, (o) => `Goods issue posted from ${o.system}: shipment ${shipment.number} for sales order ${number} (${shippedQty} shipped${from})${trimNote(o)}${shortfallNote(moves)}`, { number, shipment: shipment.number, externalReference })
  await emit(cols, 'OutboundDelivery.GoodsIssueStatusChanged', deliveryData(next, shipment, { status: 'open' }), params)
  return next
}

function trimWaitingShipments (order, lines) {
  const shipments = order.shipments.map((s) => (s.status === 'posted' ? s : { ...s, lines: s.lines.map((l) => ({ ...l })) }))
  const took = new Map()
  for (const line of lines) {
    let excess = reservedQty({ shipments }, line) - openQty(line)
    for (const s of [...shipments].reverse()) {
      if (excess <= 0) break
      const l = s.status === 'posted' ? null : s.lines.find((x) => x.item === line.item)
      if (!l) continue
      const take = Math.min(excess, l.qty)
      l.qty -= take
      excess -= take
      took.set(s.number, (took.get(s.number) || 0) + take)
    }
  }
  const kept = shipments
    .map((s) => (s.status === 'posted' ? s : { ...s, lines: s.lines.filter((l) => l.qty > 0) }))
    .filter((s) => s.status === 'posted' || s.lines.length > 0)
  const notes = [...took].map(([number, qty]) => (kept.some((s) => s.number === number)
    ? `shipment ${number}, waiting to be posted, reduced by ${qty}`
    : `shipment ${number}, waiting to be posted, removed`))
  return { shipments: kept, notes }
}

async function closeRemaining (cols, number, item, reason, params) {
  const order = await mustExist(cols, number)
  if (!CLOSE_REASONS.includes(reason)) throw badRequest(`closing a line needs one of these reasons: ${CLOSE_REASONS.join(', ')}`)
  refuseIfCancelled(order)
  if (order.header !== 'confirmed') throw badRequest('Confirm the order first.')
  if (order.invoice) throw badRequest(`This order was invoiced (${invoiceRef(order.invoice)}).`)
  const line = order.lines.find((l) => l.item === Number(item))
  if (!line) throw badRequest(`Item ${item} is not on this order.`)
  const open = openQty(line)
  if (open === 0) throw badRequest(`Item ${item} has nothing open.`)
  const closing = uncoveredQty(order, line)
  if (closing === 0) throw badRequest(`Item ${line.item}: the ${open} ${await unitOf(cols, line.sku)} still open are on ${shipmentsCarrying(order, line)}, waiting to be posted; nothing is left to close.`)
  const lines = order.lines.map((l) => (l.item === line.item ? { ...l, closedQty: l.closedQty + closing, closeReason: reason, closedAt: stamp() } : l))
  return save(cols, { ...order, lines })
}

async function createInvoice (cols, number, params, options = {}) {
  const order = await mustExist(cols, number)
  if (external(options) && order.invoice) return order
  if (order.invoice) throw badRequest(`This order is already invoiced (${invoiceRef(order.invoice)}).`)
  refuseIfCancelled(order)
  if (order.header !== 'confirmed') throw badRequest('Confirm the order before invoicing it.')
  await refuseIfBlocked(cols, order, 'invoice')
  const short = order.lines.find((l) => openQty(l) > 0)
  if (short) throw badRequest(`Item ${short.item}: ${openQty(short)} ${await unitOf(cols, short.sku)} are not yet shipped. Ship them, or close the remainder.`)
  if (totals(order).shipped === 0) throw badRequest('Nothing on this order has shipped.')
  const at = stamp()
  const net = orders.netOf(order)
  const total = orders.cents(Number(order.total ?? net))
  const invoice = {
    number: formatDocumentNumber(await nextCounter(cols, 'invoice', FIRST.invoice)),
    createdAt: at,
    status: 'open',
    lines: order.lines.map((l) => ({ item: l.item, sku: l.sku, qty: l.qty, price: l.price, discount: discountOf(l), amount: lineNet(l) })),
    net,
    shipping: order.shipping,
    tax: orders.cents(total - net - order.shipping),
    total,
    shipments: order.shipments.filter((s) => s.status === 'posted').map((s) => s.number)
  }
  const externalReference = options.externalReference !== undefined && options.externalReference !== null && String(options.externalReference).trim() ? String(options.externalReference).trim() : undefined
  const next = await save(cols, { ...order, invoice: externalReference ? { ...invoice, externalReference } : invoice, history: [...order.history, { status: 'invoiced', at, invoice: invoice.number }] })
  await require('./payments').payCheckoutInvoice(cols, next)
  await emit(cols, 'BillingDocument.Created', billingData(next, invoice, 'Invoice'), params)
  await journalExternal(cols, options, (o) => `Invoice ${invoice.number} for sales order ${number} posted from ${o.system}`, { number, invoice: invoice.number, externalReference })
  return next
}

async function releaseCredit (cols, number, params, options = {}) {
  const order = await mustExist(cols, number)
  if (external(options) && order.creditStatus !== 'held') return order
  refuseIfCancelled(order)
  if (order.creditStatus !== 'held') throw badRequest('This order is not on credit hold.')
  const at = stamp()
  const next = await save(cols, {
    ...order,
    creditStatus: 'released',
    creditDecidedAt: at,
    history: [...order.history, { status: 'released', at }]
  })
  await emit(cols, 'SalesOrder.Changed', salesOrderData(next, order, null), params)
  await journalExternal(cols, options, (o) => `Sales order ${number} taken off hold in ${o.system}`, { number })
  return next
}

async function holdExternal (cols, number, params, options = {}) {
  const order = await mustExist(cols, number)
  const origin = external(options)
  if (!origin) throw badRequest('A hold from another system names the system it came from (origin.system).')
  if (order.creditStatus === 'held') return order
  refuseIfCancelled(order)
  if (order.invoice) throw badRequest(`This order was invoiced (${invoiceRef(order.invoice)}) and cannot be held.`)
  const at = stamp()
  const reason = typeof options.reason === 'string' && options.reason.trim() ? options.reason.trim() : `Put on hold in ${origin.system}`
  const next = await save(cols, {
    ...order,
    creditStatus: 'held',
    creditReason: reason,
    creditDecidedAt: null,
    history: [...order.history, { status: 'held', at, reason }]
  })
  await journalExternal(cols, options, (o) => `Sales order ${number} put on hold in ${o.system}`, { number, reason })
  await emit(cols, 'SalesOrder.Changed', salesOrderData(next, order, reason), params)
  return next
}

async function rejectCredit (cols, number, params) {
  const order = await mustExist(cols, number)
  refuseIfCancelled(order)
  if (order.creditStatus !== 'held') throw badRequest('This order is not on credit hold.')
  const cancelled = await cancelOrder(cols, number, 'Credit rejected', params)
  return save(cols, { ...cancelled, creditDecidedAt: stamp() })
}

async function setStatus (cols, number, status, params, options = {}) {
  const order = await load(cols, number)
  if (!order) return null
  if (!STATUSES.includes(status)) throw badRequest(`status must be one of ${STATUSES.join(', ')}`)
  if (!nextMoves(order).includes(status)) {
    throw badRequest(`an order in status "${deriveStatus(order)}" cannot move to "${status}"`)
  }
  if (status === 'confirmed') return confirmOrder(cols, number, params)
  if (status === 'canceled') return cancelOrder(cols, number, options.reason, params)
  if (status === 'invoiced') return createInvoice(cols, number, params)
  let latest = order
  for (const s of waitingShipments(order)) latest = await postShipment(cols, number, s.number, params)
  const lines = latest.lines.filter((l) => openQty(l) > 0).map((l) => ({ item: l.item, qty: openQty(l) }))
  if (lines.length === 0) return latest
  const withShipment = await createShipment(cols, number, { lines }, params)
  return postShipment(cols, number, withShipment.shipments.at(-1).number, params)
}

async function productsFor (cols, skus) {
  const found = new Map()
  for (const sku of new Set(skus)) {
    const product = await cols.products.findOne({ _id: sku })
    if (product) found.set(sku, product)
  }
  return found
}

function warehouseOf (code, products, settingsWarehouses = {}) {
  if (!code) return null
  let imported = code
  for (const product of products.values()) {
    const match = (product.warehouses || []).find((w) => w.code === code)
    if (match) { imported = match.name || code; break }
  }
  const own = settingsWarehouses[code] && settingsWarehouses[code].name
  return { code, name: own || imported }
}

async function describeShipment (cols, order, shipment) {
  const [products, partner, settings] = await Promise.all([
    productsFor(cols, shipment.lines.map((l) => l.sku)),
    order.partnerId ? cols.businessPartners.findOne({ _id: order.partnerId }) : null,
    getSettings(cols)
  ])
  return {
    ...shipment,
    orderNumber: order.number,
    purchaseOrderByCustomer: order.purchaseOrderByCustomer,
    partner: partner ? { id: partner.id, name: partner.name } : null,
    warehouse: warehouseOf(shipment.warehouse, products, settings.warehouses || {}),
    lines: shipment.lines.map((l) => {
      const product = products.get(l.sku)
      return { ...l, name: product ? product.name : l.sku, unit: product && product.unit ? product.unit : 'EA' }
    })
  }
}

async function listShipments (cols) {
  const rows = []
  for (const order of await listOrders(cols)) {
    for (const s of order.shipments) {
      rows.push({
        number: s.number,
        orderNumber: order.number,
        partnerId: order.partnerId,
        createdAt: s.createdAt,
        postedAt: s.postedAt,
        status: s.status,
        warehouse: s.warehouse,
        lines: s.lines.length,
        qty: s.lines.reduce((sum, l) => sum + l.qty, 0)
      })
    }
  }
  return rows.sort((a, b) => (a.number < b.number ? 1 : -1))
}

async function getShipment (cols, number) {
  for (const order of await listOrders(cols)) {
    const shipment = order.shipments.find((s) => s.number === number)
    if (shipment) return describeShipment(cols, order, shipment)
  }
  return null
}

async function describeInvoice (cols, order, invoice) {
  const [products, partner, settings] = await Promise.all([
    productsFor(cols, (invoice.lines || []).map((l) => l.sku)),
    order.partnerId ? cols.businessPartners.findOne({ _id: order.partnerId }) : null,
    getSettings(cols)
  ])
  const terms = termsFor(partner, settings.sales.defaultPaymentTerms)
  return {
    ...invoice,
    ...await openItemFor(cols, order),
    payment: order.payment ?? null,
    orderNumber: order.number,
    purchaseOrderByCustomer: order.purchaseOrderByCustomer,
    currency: order.currency,
    partner: partner ? { id: partner.id, name: partner.name, paymentTerms: terms } : null,
    paymentDays: daysOf(terms),
    dueDate: dueDate(invoice.createdAt, terms),
    seller: sellerOf(settings, order),
    lines: (invoice.lines || []).map((l) => {
      const product = products.get(l.sku)
      return { ...l, name: product ? product.name : l.sku, unit: product && product.unit ? product.unit : 'EA' }
    })
  }
}

function sellerOf (settings, order) {
  const websites = websitesOf(settings)
  const salesOrg = order.salesOrg || DEFAULT_COMPANY_CODE
  const through = websites.find((w) => w.salesOrg === salesOrg) || websites.find((w) => w.salesOrg === DEFAULT_COMPANY_CODE) || websites[0] || null
  const company = companyOf(settings, through)
  const org = salesOrganizationsOf(settings).find((o) => o.code === salesOrg)
  return {
    companyCode: company.code,
    name: company.name,
    salesOrg,
    salesOrgName: (org && org.name) || order.salesOrgName || (through && through.salesOrgName) || null,
    currency: (org && org.currency) || company.currency || order.currency || null,
    countryId: (company.address && company.address.countryId) || (through && through.storeInfo && through.storeInfo.countryId) || null,
    vatNumber: company.taxId,
    address: company.address
  }
}

async function listInvoices (cols) {
  const rows = []
  const openItem = await openItemReader(cols)
  for (const order of await listOrders(cols)) {
    if (!order.invoice) continue
    rows.push({
      number: order.invoice.number,
      legacy: Boolean(order.invoice.legacy),
      orderNumber: order.number,
      partnerId: order.partnerId,
      createdAt: order.invoice.createdAt,
      status: order.invoice.status,
      currency: order.currency,
      total: order.invoice.total ?? order.total,
      ...openItem(order)
    })
  }
  return rows.sort((a, b) => (String(a.number) < String(b.number) ? 1 : -1))
}

async function getInvoice (cols, number) {
  for (const order of await listOrders(cols)) {
    if (order.invoice && order.invoice.number === number) return describeInvoice(cols, order, order.invoice)
  }
  return null
}

module.exports = {
  receiveExternalShipment, holdExternal, mustExist, save, stamp, dayOf, unitOf,
  CLOSE_REASONS, FIRST,
  confirmOrder, cancelOrder, createShipment, postShipment, closeRemaining, createInvoice, setStatus,
  releaseCredit, rejectCredit,
  describeShipment, listShipments, getShipment, describeInvoice, listInvoices, getInvoice, warehouseOf,
  defaultWarehouse
}
