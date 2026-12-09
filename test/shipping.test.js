/*
 * The order's shipping charge (contract version 25, AB-81). The web shop sends what the buyer
 * paid for shipping, or this ERP's share of it when several ERPs share an order. The ERP keeps
 * it as a Shipping figure on the order and its invoice, apart from the lines and from tax, so
 * a payment of the whole invoice carries it back, and a whole credit gives it back. A return
 * credits only what came back: no shipping.
 */
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const contract = require('../contract/erp-contract.json')
const { memoryCollections } = require('./helpers/memory-db')
const { createOrder, setStatus, getOrder, describeOrder, findByReference } = require('../lib/orders')
const { importProducts } = require('../lib/products')
const { postPayment } = require('../lib/payments')
const { creditInvoice } = require('../lib/credit-memos')
const { createReturn, receiveReturn, creditReturn } = require('../lib/returns')
const { repeatOrder } = require('../lib/repeat-order')
const { pending } = require('../lib/events')

let cols
beforeEach(async () => {
  cols = memoryCollections()
  await importProducts(cols, [
    { sku: 'A1', name: 'Sign', listPrice: 20, warehouses: [{ code: 'default', name: 'Default Source', quantity: 50 }] }
  ])
})

/* One sign: net 20.00, tax 1.21, shipping 5.00; the web shop charged 26.21. */
const input = { purchaseOrderByCustomer: '000000025', total: 26.21, shipping: 5, lines: [{ sku: 'A1', qty: 1, price: 20, customerLineReference: '1' }] }

async function invoiced (body = input) {
  const order = await createOrder(cols, body)
  await setStatus(cols, order.number, 'confirmed')
  await setStatus(cols, order.number, 'shipped')
  return setStatus(cols, order.number, 'invoiced')
}

test('the contract names shipping on the order request and response and on a credit memo (version 25)', () => {
  assert.ok(contract.contractVersion >= 25)
  assert.ok(contract.order.request.includes('shipping'))
  assert.ok(contract.order.response.includes('shipping'))
  assert.ok(contract.creditMemo.response.includes('shipping'))
  assert.ok(contract.events.types['BillingDocument.Created'].data.includes('ShippingAmount'))
  assert.match(contract.order.shippingNote, /^version 25/)
})

test('an order keeps the shipping it was sent, and its tax is what is left after net and shipping', async () => {
  const order = await createOrder(cols, input)
  assert.equal(order.shipping, 5)
  const doc = await describeOrder(cols, await getOrder(cols, order.number))
  assert.deepEqual([doc.net, doc.shipping, doc.tax, doc.total], [20, 5, 1.21, 26.21])
})

test('an order sent no shipping has none, and reads as before', async () => {
  const { shipping: _none, ...without } = input
  const order = await createOrder(cols, { ...without, total: 21.21 })
  assert.equal(order.shipping, 0)
  const doc = await describeOrder(cols, await getOrder(cols, order.number))
  assert.deepEqual([doc.net, doc.shipping, doc.tax, doc.total], [20, 0, 1.21, 21.21])
})

test('an order sent no total is worth its lines plus its shipping', async () => {
  const { total: _none, ...without } = input
  const order = await createOrder(cols, without)
  assert.equal(order.total, 25)
})

test('a shipping amount that is not a number of 0 or more is refused in words', async () => {
  for (const shipping of [-1, 'five', true]) {
    await assert.rejects(createOrder(cols, { ...input, purchaseOrderByCustomer: `x-${shipping}`, shipping }), /shipping must be an amount of 0 or more/)
  }
})

test('shipping larger than the order total it came with is refused in words, as a 400', async () => {
  const sent = { ...input, purchaseOrderByCustomer: 'too-much', total: 4.99, shipping: 5 }
  await assert.rejects(createOrder(cols, sent), (error) => {
    assert.equal(error.statusCode, 400)
    assert.equal(error.code, 'BAD_REQUEST')
    assert.match(error.message, /shipping \(5\) is more than the order's total \(4\.99\)/)
    return true
  })
  assert.equal(await findByReference(cols, 'too-much'), null)
})

test('shipping equal to the order total is kept: an order of shipping alone', async () => {
  const order = await createOrder(cols, { ...input, purchaseOrderByCustomer: 'all-shipping', total: 5, shipping: 5 })
  assert.equal(order.shipping, 5)
})

test('the contract states the shipping rule', () => {
  assert.match(contract.order.shippingNote, /more than the order's total is refused/)
})

test('the invoice shows the shipping apart from tax, and paying it in full carries the shipping back', async () => {
  const order = await invoiced()
  assert.deepEqual([order.invoice.net, order.invoice.shipping, order.invoice.tax, order.invoice.total], [20, 5, 1.21, 26.21])
  const paid = await postPayment(cols, order.invoice.number, { amount: 26.21 })
  assert.equal(paid.amount, 26.21)
  const event = (await pending(cols)).find((e) => e.type === 'BillingDocument.Created')
  assert.equal(event.data.ShippingAmount, 5)
  assert.equal(event.data.TaxAmount, 1.21)
})

test('a whole credit gives back the shipping; its event says how much', async () => {
  const order = await invoiced()
  const credited = await creditInvoice(cols, order.number)
  const [memo] = credited.creditMemos
  assert.deepEqual([memo.net, memo.shipping, memo.tax, memo.total], [20, 5, 1.21, 26.21])
  const events = (await pending(cols)).filter((e) => e.type === 'BillingDocument.Created' && e.data.BillingDocumentType === 'CreditMemo')
  assert.equal(events[0].data.ShippingAmount, 5)
})

test('a return credits only what came back: no shipping, and tax in proportion to the net alone', async () => {
  const order = await invoiced({ ...input, total: 47.42, lines: [{ sku: 'A1', qty: 2, price: 20, customerLineReference: '1' }] })
  const { returnOrder } = await createReturn(cols, { orderNumber: order.number, customerReturnReference: '9', lines: [{ customerLineReference: '1', qty: 1 }] })
  await receiveReturn(cols, returnOrder.number)
  const credited = await creditReturn(cols, returnOrder.number)
  const memo = credited.creditMemo
  assert.deepEqual([memo.net, memo.shipping, memo.tax, memo.total], [20, 0, 1.21, 21.21])
})

test('a repeated order carries the shipping of the order it repeats', async () => {
  const order = await createOrder(cols, input)
  await setStatus(cols, order.number, 'canceled', undefined, { reason: 'Customer request' })
  const repeat = await repeatOrder(cols, order.number)
  assert.equal(repeat.shipping, 5)
})
