const { badRequest } = require('./errors')
const { next: nextCounter, formatDocumentNumber, STARTS } = require('./counters')
const { emit } = require('./events')
const { findAll } = require('./db')
const orders = require('./orders')
const { mustExist, save, stamp } = require('./fulfilment')
const { upgradeReturnRecord } = require('./legacy')

const { cents, netOf, billingData, listOrders } = orders
const { discountOf, lineNet } = require('./line-amounts')

function invoiceName (invoice) {
  return invoice.number ? `Invoice ${invoice.number}` : "This order's invoice"
}

function refuseIfInvoiceCredited (invoice) {
  if (invoice.status === 'credited') throw badRequest(`${invoiceName(invoice)} was credited by credit memo ${invoice.creditMemo}.`)
}

async function makeCreditMemo (cols, order, lines, returnNumber) {
  const invoice = order.invoice
  const credited = lines.map((l) => ({ item: l.item, sku: l.sku, qty: l.qty, price: l.price, discount: discountOf(l), amount: lineNet(l), customerLineReference: l.customerLineReference ?? null }))
  const net = cents(credited.reduce((sum, l) => sum + l.amount, 0))
  const invoiceNet = Number(invoice.net ?? netOf(order))
  const invoiceShipping = Number(invoice.shipping) || 0
  const invoiceTax = Number(invoice.tax ?? cents(Number(order.total ?? invoiceNet) - invoiceNet - invoiceShipping))
  const tax = invoiceNet ? cents((invoiceTax * net) / invoiceNet) : 0
  const shipping = returnNumber ? 0 : invoiceShipping
  return {
    number: formatDocumentNumber(await nextCounter(cols, 'creditMemo', STARTS.creditMemo)),
    createdAt: stamp(),
    orderNumber: order.number,
    invoiceNumber: invoice.number ?? null,
    returnNumber: returnNumber ?? null,
    lines: credited,
    net,
    shipping,
    tax,
    total: cents(net + shipping + tax)
  }
}

function creditMemoEvent (order, memo, returnOrder) {
  return billingData(order, memo, 'CreditMemo', {
    referenceBillingDocument: memo.invoiceNumber,
    customerReturn: returnOrder ? returnOrder.number : null,
    customerReturnReference: returnOrder ? returnOrder.customerReturnReference : null
  })
}

async function returnsOf (cols, orderNumber) {
  return (await findAll(cols.returnOrders, { orderNumber }, { limit: 500, sort: { _id: 1 } })).map(upgradeReturnRecord)
}

async function returnOrdersOf (cols, orderNumber) {
  return (await returnsOf(cols, orderNumber)).map(({ _id: _key, ...rest }) => rest)
}

async function creditedReturns (cols, orderNumber) {
  return (await returnsOf(cols, orderNumber)).filter((r) => r.creditMemo)
}

async function creditInvoice (cols, number, params) {
  const order = await mustExist(cols, number)
  if (!order.invoice) throw badRequest('This order has no invoice to credit.')
  refuseIfInvoiceCredited(order.invoice)
  const returns = await returnsOf(cols, number)
  const byReturn = returns.find((r) => r.creditMemo)
  if (byReturn) throw badRequest(`Return order ${byReturn.number} credited part of this invoice (credit memo ${byReturn.creditMemo.number}); credit the rest by return.`)
  const open = returns.find((r) => !r.creditMemo)
  if (open) throw badRequest(`Return order ${open.number} is still open on this invoice; receive and credit it, or credit by return.`)
  const invoiced = order.invoice.lines && order.invoice.lines.length ? order.invoice.lines : order.lines
  const lines = invoiced.map((l) => ({ ...l, customerLineReference: order.lines.find((x) => x.item === l.item)?.customerLineReference ?? null }))
  const memo = await makeCreditMemo(cols, order, lines, null)
  const next = await save(cols, {
    ...order,
    invoice: { ...order.invoice, status: 'credited', creditMemo: memo.number },
    creditMemos: [...(order.creditMemos || []), memo],
    history: [...order.history, { status: 'credited', at: memo.createdAt, creditMemo: memo.number }]
  })
  await emit(cols, 'BillingDocument.Created', creditMemoEvent(next, memo, null), params)
  return next
}

async function creditMemosOf (cols, order) {
  const byReturn = (await creditedReturns(cols, order.number)).map((r) => r.creditMemo)
  return [...(order.creditMemos || []), ...byReturn].sort((a, b) => (a.number < b.number ? -1 : 1))
}

async function listCreditMemos (cols) {
  const salesOrders = await listOrders(cols)
  const byNumber = new Map(salesOrders.map((o) => [o.number, o]))
  const returns = (await findAll(cols.returnOrders, {}, { limit: 1000, sort: { _id: -1 } })).map(upgradeReturnRecord)
  const memos = [...salesOrders.flatMap((o) => o.creditMemos || []), ...returns.filter((r) => r.creditMemo).map((r) => r.creditMemo)]
  return memos.map((m) => {
    const order = byNumber.get(m.orderNumber) || {}
    const { lines, ...head } = m
    return { ...head, lines: lines.length, partnerId: order.partnerId ?? null, currency: order.currency ?? null }
  }).sort((a, b) => (a.number < b.number ? 1 : -1))
}

async function getCreditMemo (cols, number) {
  for (const order of await listOrders(cols)) {
    const memo = (order.creditMemos || []).find((m) => m.number === number)
    if (memo) return memo
  }
  const returns = (await findAll(cols.returnOrders, {}, { limit: 1000 })).map(upgradeReturnRecord)
  const found = returns.find((r) => r.creditMemo && r.creditMemo.number === number)
  return found ? found.creditMemo : null
}

module.exports = { makeCreditMemo, creditMemoEvent, refuseIfInvoiceCredited, creditInvoice, creditMemosOf, returnOrdersOf, listCreditMemos, getCreditMemo }
