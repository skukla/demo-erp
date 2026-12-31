const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { notFound, badRequest } = require('../../lib/errors')
const { createOrder, findByReference, listOrders, getOrder, describeOrder, shippingStatus, billingStatus, overallStatus } = require('../../lib/orders')
const { confirmOrder, cancelOrder, createShipment, postShipment, closeRemaining, createInvoice, setStatus, releaseCredit, rejectCredit, receiveExternalShipment, holdExternal } = require('../../lib/fulfilment')
const { creditInvoice } = require('../../lib/credit-memos')
const { repeatOrder } = require('../../lib/repeat-order')
const { listPartners } = require('../../lib/partners')
const { journalOrder } = require('../../lib/inbound')

async function listRows (cols) {
  const orders = await listOrders(cols)
  const names = new Map((await listPartners(cols)).map((p) => [p.id, p.name]))
  return orders.map((o) => ({ ...o, partnerName: names.get(o.partnerId) || null, shippingStatus: shippingStatus(o), billingStatus: billingStatus(o), overall: overallStatus(o) }))
}

function referenceOf (order) {
  return String(order.purchaseOrderByCustomer || '')
}

async function move (cols, number, segments, body, params) {
  const [, verb, id, action] = segments
  const origin = body.origin ? { origin: body.origin } : {}
  if (verb === 'confirm') return confirmOrder(cols, number, params)
  if (verb === 'cancel') return cancelOrder(cols, number, body.reason, params, origin)
  if (verb === 'invoice') return createInvoice(cols, number, params)
  if (verb === 'credit-memo') return creditInvoice(cols, number, params)
  if (verb === 'repeat') return repeatOrder(cols, number, params)
  if (verb === 'external-shipment') return receiveExternalShipment(cols, number, body, params)
  if (verb === 'external-invoice') return createInvoice(cols, number, params, { ...origin, externalReference: body.externalReference })
  if (verb === 'shipments' && !id) return createShipment(cols, number, body, params)
  if (verb === 'shipments' && id && action === 'post') return postShipment(cols, number, id, params)
  if (verb === 'lines' && id && action === 'close') return closeRemaining(cols, number, id, body.reason, params)
  if (verb === 'credit' && id === 'release') return releaseCredit(cols, number, params, origin)
  if (verb === 'credit' && id === 'reject') return rejectCredit(cols, number, params)
  if (verb === 'credit' && id === 'hold') return holdExternal(cols, number, params, { ...origin, reason: body.reason })
  if (verb === 'status') {
    if (!body.status) throw badRequest('status is required')
    const order = await setStatus(cols, number, body.status, params, { reason: body.reason })
    if (!order) throw notFound(`Sales order ${number}`)
    return order
  }
  return undefined
}

const CREATES = new Set(['shipments', 'invoice', 'credit-memo', 'repeat'])

const RECORDS = { 'external-shipment': (o) => o.shipments.length, 'external-invoice': (o) => (o.invoice ? 1 : 0) }

async function handler ({ cols, method, segments, body, params }) {
  const number = segments[0] || null
  if (method === 'GET' && !number) {
    const rows = await listRows(cols)
    const ref = typeof params?.reference === 'string' ? params.reference.trim() : ''
    return ok({ items: ref ? rows.filter((o) => referenceOf(o) === ref) : rows })
  }
  if (method === 'GET') {
    const order = await getOrder(cols, number)
    if (!order) throw notFound(`Sales order ${number}`)
    return ok(await describeOrder(cols, order))
  }
  if (method === 'POST' && !number) {
    const reference = body && body.purchaseOrderByCustomer !== undefined && body.purchaseOrderByCustomer !== null ? String(body.purchaseOrderByCustomer).trim() : ''
    const existed = reference ? await findByReference(cols, reference) : null
    const order = await createOrder(cols, body, params)
    if (!existed) await journalOrder(cols, body, order)
    return ok(order, existed ? 200 : 201)
  }
  if (method === 'POST' && segments[1]) {
    const counted = segments.length === 2 ? RECORDS[segments[1]] : undefined
    const before = counted ? await getOrder(cols, number) : null
    const order = await move(cols, number, segments, body || {}, params)
    if (order === undefined) return undefined
    const created = counted
      ? Boolean(before) && counted(order) > counted(before)
      : CREATES.has(segments[1]) && segments.length === 2
    return ok(await describeOrder(cols, order), created ? 201 : 200)
  }
}

exports.handler = handler
exports.main = (params) => run(params, handler)
