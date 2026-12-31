const { badRequest } = require('./errors')

const FIELDS = ['method', 'reference', 'cardBrand', 'cardLastFour', 'amount']

const MAX_TEXT = 100
const LAST_FOUR = /^\d{4}$/
const BRAND = /^[A-Za-z][A-Za-z -]{0,29}$/

const absent = (value) => value === undefined || value === null

function textOf (value) {
  if (absent(value)) return null
  return String(value).trim().slice(0, MAX_TEXT) || null
}

function referenceOf (value) {
  const reference = typeof value === 'string' || typeof value === 'number' ? textOf(value) : null
  if (!reference) throw badRequest('payment.reference (the payment reference: the gateway\'s transaction id) is required on an order paid at checkout.')
  return reference
}

function amountOf (value) {
  const amount = typeof value === 'number' ? Math.round(value * 100) / 100 : NaN
  if (!(amount > 0)) throw badRequest('payment.amount must be the amount captured: a number more than 0.')
  return amount
}

function lastFourOf (value) {
  if (absent(value)) return null
  if (typeof value !== 'string' || !LAST_FOUR.test(value)) throw badRequest('payment.cardLastFour must be the last four digits of the card, as text; the ERP never keeps a card number.')
  return value
}

function brandOf (value) {
  if (absent(value)) return null
  if (typeof value !== 'string' || !BRAND.test(value.trim())) throw badRequest('payment.cardBrand must be the card brand\'s name, such as Visa.')
  return value.trim()
}

function paymentSent (payment) {
  if (absent(payment)) return null
  if (typeof payment !== 'object' || Array.isArray(payment)) throw badRequest('payment must be the payment reference of an order paid at checkout: { method, reference, cardBrand, cardLastFour, amount }.')
  return {
    method: textOf(payment.method),
    reference: referenceOf(payment.reference),
    cardBrand: brandOf(payment.cardBrand),
    cardLastFour: lastFourOf(payment.cardLastFour),
    amount: amountOf(payment.amount)
  }
}

module.exports = { FIELDS, paymentSent }
