const { badRequest, notFound } = require('./errors')
const { next: nextCounter, formatDocumentNumber, STARTS } = require('./counters')
const { emit } = require('./events')
const { findAll } = require('./db')
const { amount: amountText } = require('./credit')
const { cents, listOrders } = require('./orders')
const { openItemFor, invoiceTotal } = require('./open-items')
const { stamp } = require('./fulfilment')

function view (stored) {
  const { _id: _key, ...rest } = stored
  return { ...rest, paidInWebShop: stored.paidInWebShop ?? null }
}

function amountOf (value) {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  const rounded = Number.isFinite(number) ? cents(number) : 0
  if (!(rounded > 0)) throw badRequest('A payment needs an amount: a number more than 0.')
  return rounded
}

function referenceOf (value) {
  if (value === undefined || value === null) return null
  const text = String(value).trim()
  return text || null
}

async function orderOfInvoice (cols, invoiceNumber) {
  const order = (await listOrders(cols)).find((o) => o.invoice && o.invoice.number === invoiceNumber)
  if (!order) throw notFound(`Invoice ${invoiceNumber}`)
  return order
}

function nothingOpen (invoiceNumber, item) {
  const why = item.paymentStatus === 'credited' ? 'was credited' : 'is paid'
  return badRequest(`Invoice ${invoiceNumber} ${why}; nothing is open on it.`)
}

function paymentEvent (order, payment) {
  return {
    Payment: payment.number,
    BillingDocument: payment.invoiceNumber,
    SalesOrder: order.number,
    PurchaseOrderByCustomer: order.purchaseOrderByCustomer ?? null,
    Customer: payment.partnerId ?? null,
    Amount: payment.amount,
    Currency: payment.currency,
    PaymentReference: payment.reference
  }
}

async function postPayment (cols, invoiceNumber, input = {}, params) {
  const order = await orderOfInvoice(cols, invoiceNumber)
  const amount = amountOf(input && input.amount)
  const item = await openItemFor(cols, order)
  if (item.openAmount === 0) throw nothingOpen(invoiceNumber, item)
  if (amount > item.openAmount) {
    throw badRequest(`Invoice ${invoiceNumber} has ${amountText(item.openAmount)} open; a payment of ${amountText(amount)} is more than that.`)
  }
  const payment = await record(cols, order, { amount, reference: referenceOf(input && input.reference), paidInWebShop: null })
  await emit(cols, 'IncomingPayment.Posted', paymentEvent(order, payment), params)
  return payment
}

async function record (cols, order, { amount, reference, paidInWebShop }) {
  const payment = {
    number: formatDocumentNumber(await nextCounter(cols, 'payment', STARTS.payment)),
    createdAt: stamp(),
    partnerId: order.partnerId,
    orderNumber: order.number,
    invoiceNumber: order.invoice.number,
    amount,
    currency: order.currency || 'USD',
    reference,
    paidInWebShop
  }
  await cols.payments.replaceOne({ _id: payment.number }, { _id: payment.number, ...payment }, { upsert: true })
  return payment
}

async function payCheckoutInvoice (cols, order) {
  const paid = order.payment
  if (!paid || !order.invoice || !order.invoice.number) return null
  const amount = cents(Math.min(Number(paid.amount) || 0, invoiceTotal(order)))
  if (!(amount > 0)) return null
  const { method, cardBrand, cardLastFour } = paid
  return record(cols, order, { amount, reference: paid.reference, paidInWebShop: { method, cardBrand, cardLastFour } })
}

async function listPayments (cols, filter = {}) {
  return (await findAll(cols.payments, filter, { limit: 1000, sort: { _id: -1 } })).map(view)
}

async function getPayment (cols, number) {
  const found = await cols.payments.findOne({ _id: number })
  return found ? view(found) : null
}

async function paymentsOf (cols, orderNumber) {
  return (await listPayments(cols, { orderNumber })).reverse()
}

module.exports = { postPayment, payCheckoutInvoice, listPayments, getPayment, paymentsOf, paymentEvent }
