const { findAll } = require('./db')
const { badRequest } = require('./errors')
const { randomUUID } = require('crypto')
const { announcing, everyCustomer } = require('./contracts')

const KINDS = ['contractPrice', 'contractDiscount', 'maxDiscount']

const DAY = /^\d{4}-\d{2}-\d{2}$/

function dayOf (value, field) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(value))) {
    throw badRequest(`${field} must be a date written YYYY-MM-DD`)
  }
  return value
}

function listConditions (cols) {
  return findAll(cols.pricingConditions, {}, { limit: 5000 })
}

async function customersOf (cols, records) {
  const named = records.filter(Boolean)
  if (named.some((c) => !c.partnerId)) return everyCustomer(cols)
  return [...new Set(named.map((c) => c.partnerId))].sort()
}

async function storedCondition (cols, id) {
  return id ? cols.pricingConditions.findOne({ _id: id }) : null
}

async function upsertCondition (cols, input, params) {
  if (!KINDS.includes(input.kind)) throw badRequest(`kind must be one of ${KINDS.join(', ')}`)
  if (input.kind === 'contractPrice' && (!input.partnerId || !input.sku)) throw badRequest('a contract price needs partnerId and sku')
  if (input.kind !== 'contractPrice' && !Number.isFinite(Number(input.percent))) throw badRequest('percent must be a number')
  const validFrom = dayOf(input.validFrom, 'validFrom')
  const validTo = dayOf(input.validTo, 'validTo')
  if (validFrom && validTo && validTo < validFrom) throw badRequest('validTo must not be before validFrom')
  let minQty = null
  if (input.minQty !== undefined && input.minQty !== null && input.minQty !== '') {
    minQty = Number(input.minQty)
    if (!Number.isInteger(minQty) || minQty < 1) throw badRequest('minQty must be a whole number of 1 or more')
  }
  const condition = {
    _id: input._id || randomUUID(),
    kind: input.kind,
    partnerId: input.partnerId || null,
    sku: input.sku || null,
    salesOrg: typeof input.salesOrg === 'string' && input.salesOrg.trim() ? input.salesOrg.trim() : null,
    ...(input.kind === 'contractPrice' ? { price: Number(input.price) } : { percent: Number(input.percent) }),
    validFrom,
    validTo,
    minQty,
    updatedAt: new Date().toISOString()
  }
  const customers = await customersOf(cols, [await storedCondition(cols, input._id), condition])
  return announcing(cols, customers, async () => {
    await cols.pricingConditions.replaceOne({ _id: condition._id }, condition, { upsert: true })
    return condition
  }, params)
}

async function deleteCondition (cols, id, params) {
  const existing = await storedCondition(cols, id)
  if (!existing) return 0
  return announcing(cols, await customersOf(cols, [existing]), async () => {
    const result = await cols.pricingConditions.deleteMany({ _id: id })
    return (result && result.deletedCount) || 0
  }, params)
}

module.exports = { KINDS, listConditions, upsertCondition, deleteCondition }
