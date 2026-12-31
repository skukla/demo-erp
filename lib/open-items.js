const PAYMENT_STATUSES = ['open', 'partly paid', 'paid', 'credited']

const cents = (value) => Math.round(value * 100) / 100

const sum = (rows, key) => cents(rows.reduce((total, r) => total + (Number(r[key]) || 0), 0))

function invoiceTotal (order) {
  return Number(order.invoice.total ?? order.total) || 0
}

function statusOf (open, paid, credited) {
  if (open > 0) return paid > 0 ? 'partly paid' : 'open'
  return credited > 0 && paid === 0 ? 'credited' : 'paid'
}

function openItemOf (order, payments, credits) {
  const paidAmount = sum(payments, 'amount')
  const numbers = payments.map((p) => p.number).sort()
  if (order.invoice.status === 'credited') return { openAmount: 0, paidAmount, paymentStatus: 'credited', payments: numbers }
  const credited = sum(credits, 'total')
  const openAmount = Math.max(0, cents(invoiceTotal(order) - credited - paidAmount))
  return { openAmount, paidAmount, paymentStatus: statusOf(openAmount, paidAmount, credited), payments: numbers }
}

function byOrder (rows) {
  const grouped = new Map()
  for (const row of rows) grouped.set(row.orderNumber, [...(grouped.get(row.orderNumber) || []), row])
  return grouped
}

async function openItemReader (cols, filter = {}) {
  const read = (collection) => collection.find(filter, { limit: 5000 }).toArray()
  const [payments, returns] = await Promise.all([read(cols.payments), read(cols.returnOrders)])
  const paid = byOrder(payments)
  const credits = byOrder(returns.filter((r) => r.creditMemo).map((r) => ({ ...r.creditMemo, orderNumber: r.orderNumber })))
  return (order) => {
    if (!order || !order.invoice || !order.invoice.number) return null
    return openItemOf(order, paid.get(order.number) || [], credits.get(order.number) || [])
  }
}

async function openItemFor (cols, order) {
  return (await openItemReader(cols, { orderNumber: order.number }))(order)
}

module.exports = { PAYMENT_STATUSES, openItemOf, openItemReader, openItemFor, invoiceTotal }
