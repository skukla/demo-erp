import { money } from '../money.js'
import { returnMoves, canPayInvoice } from '../../../lib/return-moves.js'

const latest = (rows, key) => rows.reduce((best, r) => (r[key] && (!best || r[key] > best[key]) ? r : best), null)

const lastMove = (order, status) => [...(order.history || [])].reverse().find((h) => h.status === status)

const docOf = (kind, row) => (row && row.number ? { kind, number: row.number } : undefined)

const link = (text, doc) => ({ text, doc })

function quantities (order) {
  const sum = (key) => (order.lines || []).reduce((total, l) => total + (Number(l[key]) || 0), 0)
  return { shipped: sum('shippedQty'), needed: sum('qty') - sum('closedQty') }
}

function creditCheck (order) {
  const credit = order.credit || {}
  const stage = { key: 'creditCheck', label: 'Credit check' }
  if (credit.status === 'released') return { ...stage, done: true, detail: 'Released', date: credit.decidedAt }
  if (credit.status !== 'held') return null
  if (order.header !== 'canceled') return { ...stage, attention: true, detail: 'On hold' }
  return order.cancelReason === 'Credit rejected' ? { ...stage, stopped: true, detail: 'Rejected' } : null
}

function confirmed (order) {
  const move = lastMove(order, 'confirmed')
  return { key: 'confirmed', label: 'Confirmed', done: order.header === 'confirmed' || Boolean(move), date: move && move.at }
}

function delivery (order) {
  const shipments = order.shipments || []
  const first = shipments[0]
  return {
    key: 'delivery',
    label: 'Delivery created',
    done: shipments.length > 0 || quantities(order).shipped > 0,
    detail: shipments.length > 1 ? `${shipments.length} shipments` : undefined,
    date: first && first.createdAt,
    doc: docOf('shipment', first)
  }
}

function goodsIssue (order) {
  const shipments = order.shipments || []
  const { shipped, needed } = quantities(order)
  const done = shipped > 0 && shipped >= needed
  const waiting = shipments.find((s) => s.status !== 'posted')
  const posted = latest(shipments, 'postedAt')
  return {
    key: 'goodsIssue',
    label: 'Goods issued',
    done,
    detail: !done && shipped > 0 ? `${shipped} of ${needed} shipped` : undefined,
    date: done && posted ? posted.postedAt : undefined,
    doc: docOf('shipment', done ? posted : waiting)
  }
}

function invoiced (order) {
  const invoice = order.invoice
  return { key: 'invoiced', label: 'Invoiced', done: Boolean(invoice), date: invoice && invoice.createdAt, doc: docOf('invoice', invoice) }
}

function paid (order) {
  const invoice = order.invoice
  const stage = { key: 'paid', label: 'Paid' }
  if (!invoice) return stage
  const payments = order.payments || []
  const status = invoice.paymentStatus
  if (!invoice.number || (status === 'credited' && payments.length === 0)) return null
  const last = latest(payments, 'createdAt')
  if (status === 'paid' || status === 'credited') return { ...stage, done: true, date: last && last.createdAt, doc: docOf('payment', last) }
  if (!canPayInvoice(invoice)) return stage
  const open = `${money(invoice.openAmount, order.currency)} open`
  return { ...stage, detail: status === 'partly paid' ? `Partly paid · ${open}` : open }
}

function returned (order) {
  const returns = order.returnOrders || []
  if (returns.length === 0) return null
  const waiting = returns.find((r) => r.status === 'open')
  const back = returns.filter((r) => r.status !== 'open')
  const last = latest(back, 'receivedAt')
  return {
    key: 'returned',
    label: 'Returned',
    done: !waiting,
    detail: waiting && returns.length > 1 ? `${back.length} of ${returns.length} received` : undefined,
    date: !waiting && last ? last.receivedAt : undefined,
    doc: docOf('return', waiting || last),
    hint: waiting && returnMoves(waiting).receive ? link(`Next: receive return order ${waiting.number}`, docOf('return', waiting)) : undefined
  }
}

function credited (order) {
  const returns = order.returnOrders || []
  const memos = order.creditMemos || []
  if (returns.length === 0 && memos.length === 0) return null
  const stage = { key: 'credited', label: 'Credited' }
  const settled = returns.filter((r) => r.status === 'credited')
  if (memos.length > 0 && settled.length === returns.length) {
    const last = latest(memos, 'createdAt')
    const total = memos.reduce((sum, m) => sum + (Number(m.total) || 0), 0)
    return { ...stage, done: true, detail: money(total, order.currency), date: last && last.createdAt, doc: docOf('creditMemo', last) }
  }
  const waiting = returns.find((r) => returnMoves(r).credit)
  return {
    ...stage,
    detail: returns.length > 1 ? `${settled.length} of ${returns.length} credited` : undefined,
    doc: docOf('return', waiting),
    hint: waiting && link(`Next: post the credit memo for return order ${waiting.number}`, docOf('return', waiting))
  }
}

function shown (stage, state) {
  const out = { key: stage.key, label: stage.label, state }
  for (const field of ['detail', 'date', 'doc']) if (stage[field]) out[field] = stage[field]
  return out
}

function finish (stages) {
  let standing = null
  const out = stages.map((stage) => {
    if (stage.stopped) return shown(stage, 'stopped')
    if (stage.done) return shown(stage, 'done')
    if (standing) return shown(stage, 'upcoming')
    standing = stage
    return shown(stage, stage.attention ? 'attention' : 'current')
  })
  return { stages: out, nextHint: (standing && standing.hint) || null }
}

export function flowOf (order) {
  const stages = [
    { key: 'received', label: 'Received', done: true, date: order.createdAt },
    creditCheck(order),
    confirmed(order),
    delivery(order),
    goodsIssue(order),
    invoiced(order),
    paid(order),
    returned(order),
    credited(order)
  ].filter(Boolean)
  if (order.header !== 'canceled') return finish(stages)
  const move = lastMove(order, 'canceled')
  const reached = stages.filter((s) => s.done || s.stopped)
  return finish([...reached, { key: 'canceled', label: 'Canceled', stopped: true, date: move && move.at }])
}

export function returnFlowOf (returnOrder) {
  const memo = returnOrder.creditMemo
  return finish([
    { key: 'created', label: 'Return created', done: true, date: returnOrder.createdAt },
    { key: 'received', label: 'Goods received', done: returnOrder.status !== 'open', date: returnOrder.receivedAt },
    { key: 'credited', label: 'Credited', done: returnOrder.status === 'credited', date: memo && memo.createdAt, doc: docOf('creditMemo', memo) }
  ])
}
