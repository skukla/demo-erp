const { findAll } = require('./db')
const { badRequest } = require('./errors')
const { next: nextCounter, formatDocumentNumber, STARTS } = require('./counters')
const { emit } = require('./events')
const { today } = require('./pricing')
const { getSettings } = require('./settings')
const { netPricesFor, netPricesInForce } = require('./net-prices')
const { getPriceGroup } = require('./price-groups')

const STATUSES = ['draft', 'active', 'inactive']
const APPLIES_TO = ['customer', 'priceGroup']
const LINE_KINDS = ['price', 'discount']
const DAY = /^\d{4}-\d{2}-\d{2}$/

function dayOf (value, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required, written YYYY-MM-DD`)
    return null
  }
  if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(value))) {
    throw badRequest(`${field} must be a date written YYYY-MM-DD`)
  }
  return value
}

function lineOf (input, knownSkus) {
  const sku = typeof input?.sku === 'string' ? input.sku.trim() : ''
  if (!sku || !knownSkus.has(sku)) throw badRequest(`line product ${sku || '(none)'} is not a product of this ERP`)
  if (!LINE_KINDS.includes(input.kind)) throw badRequest(`line kind must be one of ${LINE_KINDS.join(', ')}`)
  const minQty = input.minQty === undefined || input.minQty === null || input.minQty === '' ? 1 : Number(input.minQty)
  if (!Number.isInteger(minQty) || minQty < 1) throw badRequest('minQty must be a whole number of 1 or more')
  const startingDate = dayOf(input.startingDate, `the line for ${sku}: startingDate`)
  const endingDate = dayOf(input.endingDate, `the line for ${sku}: endingDate`)
  if (startingDate && endingDate && endingDate < startingDate) throw badRequest(`the line for ${sku}: endingDate must not be before startingDate`)
  return { sku, ...amountOf(input, sku), minQty, startingDate, endingDate }
}

function amountOf (input, sku) {
  if (input.kind === 'price') {
    const price = Number(input.price)
    if (input.price === null || input.price === '' || !Number.isFinite(price) || price < 0) throw badRequest(`the price for ${sku} must be a number of 0 or more`)
    return { kind: 'price', price }
  }
  const percent = Number(input.percent)
  if (input.percent === null || input.percent === '' || !Number.isFinite(percent) || percent <= 0 || percent > 100) throw badRequest(`the discount percent for ${sku} must be above 0 and at most 100`)
  return { kind: 'discount', percent }
}

async function linesOf (cols, input) {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw badRequest('lines must be a list')
  const knownSkus = new Set((await findAll(cols.products, {}, { limit: 5000 })).map((p) => p.sku || p._id))
  const lines = input.map((l) => lineOf(l, knownSkus))
  const seen = new Set()
  for (const line of lines) {
    const key = `${line.sku}@${line.minQty}@${line.startingDate || ''}`
    if (seen.has(key)) throw badRequest(`${line.sku} from quantity ${line.minQty}${line.startingDate ? ` starting ${line.startingDate}` : ''} may appear once in a price list`)
    seen.add(key)
  }
  return lines
}

function checkTerm (startingDate, endingDate) {
  if (endingDate && endingDate < startingDate) throw badRequest('endingDate must not be before startingDate')
}

const describe = (value) => (typeof value === 'string' ? value.trim() : '')

async function appliesToOf (cols, input) {
  const appliesTo = input.appliesTo ?? (input.priceGroup ? 'priceGroup' : 'customer')
  if (!APPLIES_TO.includes(appliesTo)) throw badRequest(`appliesTo must be one of ${APPLIES_TO.join(', ')}`)
  if (appliesTo === 'priceGroup') {
    const code = typeof input.priceGroup === 'string' ? input.priceGroup.trim().toUpperCase() : ''
    if (!code || !(await getPriceGroup(cols, code))) throw badRequest(`price group ${code || '(none)'} is not a price group of this ERP`)
    return { appliesTo, partnerId: null, priceGroup: code }
  }
  const partnerId = typeof input.partnerId === 'string' ? input.partnerId.trim() : ''
  if (!partnerId || !(await cols.businessPartners.findOne({ _id: partnerId }))) throw badRequest(`customer ${partnerId || '(none)'} is not a customer of this ERP`)
  return { appliesTo, partnerId, priceGroup: null }
}

async function createContract (cols, input = {}) {
  const who = await appliesToOf(cols, input)
  const startingDate = dayOf(input.startingDate, 'startingDate', { required: true })
  const endingDate = dayOf(input.endingDate, 'endingDate')
  checkTerm(startingDate, endingDate)
  const lines = await linesOf(cols, input.lines)
  const number = formatDocumentNumber(await nextCounter(cols, 'contract', STARTS.contract))
  const now = new Date().toISOString()
  const contract = { _id: number, number, ...who, description: describe(input.description), startingDate, endingDate, status: 'draft', lines, createdAt: now, updatedAt: now }
  await cols.contracts.replaceOne({ _id: number }, contract, { upsert: true })
  return contract
}

const SEED = 'seed'

const seededBeforeTheMark = (list, group) =>
  !list.source &&
  list.appliesTo === 'priceGroup' &&
  list.status === 'active' &&
  list.createdAt === list.updatedAt &&
  [group.name, group.code].includes(list.description)

const newestFirst = (a, b) => (b.createdAt === a.createdAt ? (b.number > a.number ? 1 : -1) : (b.createdAt > a.createdAt ? 1 : -1))

async function seededListOf (cols, priceGroup) {
  const lists = await findAll(cols.contracts, { priceGroup }, { limit: 5000 })
  const group = (await getPriceGroup(cols, priceGroup)) || { code: priceGroup }
  const marked = lists.filter((l) => l.source === SEED).sort(newestFirst)
  const legacy = lists.filter((l) => seededBeforeTheMark(l, group)).sort(newestFirst)
  const [kept] = [...marked, ...legacy]
  for (const extra of [...marked, ...legacy].filter((l) => l !== kept)) {
    await cols.contracts.deleteMany({ _id: extra._id })
  }
  return kept || null
}

async function seedContracts (cols, rows = []) {
  const out = []
  for (const input of rows) {
    const who = await appliesToOf(cols, { ...input, appliesTo: 'priceGroup' })
    const startingDate = dayOf(input.startingDate, 'startingDate', { required: true })
    const endingDate = dayOf(input.endingDate, 'endingDate')
    checkTerm(startingDate, endingDate)
    const lines = await linesOf(cols, input.lines)
    const now = new Date().toISOString()
    const terms = { description: describe(input.description), startingDate, endingDate, lines, updatedAt: now }
    const existing = await seededListOf(cols, who.priceGroup)
    const contract = existing
      ? { ...existing, ...terms, source: SEED }
      : await newSeededList(cols, who, terms, now)
    await cols.contracts.replaceOne({ _id: contract._id }, contract, { upsert: true })
    out.push(contract)
  }
  return out
}

async function newSeededList (cols, who, terms, now) {
  const number = formatDocumentNumber(await nextCounter(cols, 'contract', STARTS.contract))
  return { _id: number, number, ...who, ...terms, status: 'active', source: SEED, createdAt: now }
}

function getContract (cols, number) {
  return cols.contracts.findOne({ _id: String(number) })
}

function listContracts (cols, { partnerId, priceGroup } = {}) {
  let filter = {}
  if (partnerId) filter = { partnerId }
  else if (priceGroup) filter = { priceGroup }
  return findAll(cols.contracts, filter, { limit: 5000, sort: { _id: -1 } })
}

async function pricingRecords (cols) {
  const [products, conditions, lists, partners, settings] = await Promise.all([
    findAll(cols.products, {}, { limit: 5000 }),
    findAll(cols.pricingConditions, {}, { limit: 5000 }),
    listContracts(cols),
    findAll(cols.businessPartners, {}, { limit: 5000 }),
    getSettings(cols)
  ])
  const customers = partners.map((p) => ({ id: p._id, priceGroup: p.priceGroup || null }))
  const websites = (settings.structureMirror && settings.structureMirror.websites) || []
  const salesOrgs = [...new Set(websites.map((w) => w.salesOrg).filter(Boolean))]
  return { products, conditions, lists, customers, salesOrgs }
}

async function resolvedMany (cols, partnerIds, date) {
  const { products, conditions, lists, customers, salesOrgs } = await pricingRecords(cols)
  const known = new Map(customers.map((c) => [c.id, c]))
  const linesOf = (id) => netPricesFor({ products, conditions, lists, customer: known.get(id) || { id, priceGroup: null }, date, salesOrgs })
  return new Map(partnerIds.map((id) => [id, linesOf(id)]))
}

async function resolvedFor (cols, partnerId, date = today()) {
  return (await resolvedMany(cols, [partnerId], date)).get(partnerId)
}

async function resolvedForAll (cols, date = today()) {
  return netPricesInForce({ ...await pricingRecords(cols), date })
}

async function everyCustomer (cols) {
  return (await findAll(cols.businessPartners, {}, { limit: 5000, sort: { _id: 1 } })).map((p) => p._id)
}

async function customersOf (cols, list) {
  if (list.appliesTo === 'priceGroup') return (await findAll(cols.businessPartners, { priceGroup: list.priceGroup }, { limit: 5000, sort: { _id: 1 } })).map((p) => p._id)
  return [list.partnerId]
}

async function announcing (cols, partnerIds, change, params) {
  const day = today((await getSettings(cols)).timeZone)
  const before = await resolvedMany(cols, partnerIds, day)
  const result = await change()
  const after = await resolvedMany(cols, partnerIds, day)
  for (const id of partnerIds) {
    const lines = after.get(id)
    if (JSON.stringify(lines) !== JSON.stringify(before.get(id))) await emit(cols, 'PriceList.Changed', { Customer: id, Lines: lines }, params)
  }
  return result
}

async function save (cols, contract, params) {
  const next = { ...contract, updatedAt: new Date().toISOString() }
  return announcing(cols, await customersOf(cols, contract), async () => {
    await cols.contracts.replaceOne({ _id: next._id }, next, { upsert: true })
    return next
  }, params)
}

async function updateContract (cols, number, patch = {}, params) {
  const contract = await getContract(cols, number)
  if (!contract) return null
  if (contract.status === 'inactive') throw badRequest(`price list ${contract.number} is inactive; activate it before changing it`)
  const startingDate = 'startingDate' in patch ? dayOf(patch.startingDate, 'startingDate', { required: true }) : contract.startingDate
  const endingDate = 'endingDate' in patch ? dayOf(patch.endingDate, 'endingDate') : contract.endingDate
  checkTerm(startingDate, endingDate)
  const lines = 'lines' in patch ? await linesOf(cols, patch.lines) : contract.lines
  const description = 'description' in patch ? describe(patch.description) : contract.description
  return save(cols, { ...contract, description, startingDate, endingDate, lines }, params)
}

async function move (cols, number, from, to, params) {
  const contract = await getContract(cols, number)
  if (!contract) return null
  if (!from.includes(contract.status)) throw badRequest(`price list ${contract.number} is ${contract.status}; it cannot be set ${to}`)
  return save(cols, { ...contract, status: to }, params)
}

const activateContract = (cols, number, params) => move(cols, number, ['draft', 'inactive'], 'active', params)

const deactivateContract = (cols, number, params) => move(cols, number, ['active'], 'inactive', params)

module.exports = { STATUSES, APPLIES_TO, LINE_KINDS, createContract, seedContracts, getContract, listContracts, updateContract, activateContract, deactivateContract, resolvedFor, resolvedForAll, everyCustomer, announcing }
