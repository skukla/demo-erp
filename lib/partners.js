const { findAll } = require('./db')
const { badRequest } = require('./errors')
const { emit } = require('./events')
const { BLOCKING, hasCredit } = require('./credit')
const { getSettings } = require('./settings')
const { announcing, listContracts } = require('./contracts')
const { getPriceGroup } = require('./price-groups')
const { current } = require('./spelling')
const { openItemReader, invoiceTotal } = require('./open-items')
const { dueDate, termsFor } = require('./terms')
const { today } = require('./pricing')
const { salesOrganizationsOf } = require('./sales-organizations')
const { upgradeOrderRecord } = require('./legacy')
const { cents, netOfLines } = require('./line-amounts')

const DEFAULT_PARTNER_ID = 'P000000'

const COMMERCE_FIELDS = ['commerceCompanyId', 'customerGroupId', 'emailDomain', 'website']

function upgradePartner (stored) {
  if (!stored) return stored
  let partner = Object.fromEntries(Object.entries(stored).filter(([key]) => !COMMERCE_FIELDS.includes(key)))
  if (!BLOCKING.includes(partner.blocking)) {
    const { blocked, ...rest } = partner
    partner = { ...rest, blocking: blocked ? 'all' : 'open' }
  }
  if (!WEBSITE_ACCOUNT.includes(partner.websiteAccount)) {
    partner = { ...partner, websiteAccount: 'active' }
  }
  if (!Array.isArray(partner.salesOrgs)) {
    const { salesOrg, ...rest } = partner
    let salesOrgs = []
    if (partner.isDefault) salesOrgs = ['*']
    else if (salesOrg && salesOrg !== '1000') salesOrgs = [salesOrg]
    partner = { ...rest, salesOrgs, legalName: null, vatTaxId: null, resellerId: null, legalAddress: null }
  }
  return partner
}

function salesOrgList (value) {
  if (!Array.isArray(value)) return null
  return [...new Set(value.map((v) => String(v ?? '').trim()).filter(Boolean))]
}

function legalAddressOf (value) {
  if (!value || typeof value !== 'object') return null
  const street = Array.isArray(value.street) ? value.street.map((l) => String(l).trim()).filter(Boolean) : []
  const address = {
    street,
    city: value.city ? String(value.city) : null,
    region: value.region ? String(value.region) : null,
    postcode: value.postcode ? String(value.postcode) : null,
    countryId: value.countryId ? String(value.countryId) : null,
    telephone: value.telephone ? String(value.telephone) : null
  }
  return street.length || address.city || address.region || address.postcode || address.countryId || address.telephone ? address : null
}

const carried = (row, existing, key, clean = (v) => (v === undefined || v === null || v === '' ? null : String(v))) =>
  (row[key] !== undefined ? clean(row[key]) : (existing ? existing[key] ?? null : null))

const WEBSITE_ACCOUNT = ['active', 'closed']

function websiteAccountOf (row) {
  const closed = typeof row.websiteAccountClosed === 'boolean' ? row.websiteAccountClosed : row.blocked
  return typeof closed === 'boolean' ? (closed ? 'closed' : 'active') : undefined
}

async function importPartners (cols, rows) {
  const { sales } = await getSettings(cols)
  let created = 0
  let updated = 0
  for (const row of rows) {
    if (!row || !row.id) continue
    const existing = upgradePartner(await cols.businessPartners.findOne({ _id: row.id }))
    const partner = {
      _id: row.id,
      id: row.id,
      name: row.name || existing?.name || row.id,
      salesOrgs: salesOrgList(row.salesOrgs) ?? existing?.salesOrgs ?? [],
      legalName: carried(row, existing, 'legalName'),
      vatTaxId: carried(row, existing, 'vatTaxId'),
      resellerId: carried(row, existing, 'resellerId'),
      legalAddress: row.legalAddress !== undefined ? legalAddressOf(row.legalAddress) : (existing?.legalAddress ?? null),
      paymentTerms: existing?.paymentTerms || sales.defaultPaymentTerms,
      creditLimit: row.creditLimit !== undefined && row.creditLimit !== null ? Number(row.creditLimit) : (existing?.creditLimit ?? 50000),
      blocking: existing?.blocking ?? 'open',
      websiteAccount: websiteAccountOf(row) ?? existing?.websiteAccount ?? 'active',
      priceGroup: existing?.priceGroup ?? null,
      updatedAt: new Date().toISOString()
    }
    await cols.businessPartners.replaceOne({ _id: row.id }, partner, { upsert: true })
    if (existing) updated += 1
    else created += 1
  }
  return { created, updated }
}

async function ensureDefaultPartner (cols, projectName) {
  const existing = await cols.businessPartners.findOne({ _id: DEFAULT_PARTNER_ID })
  if (existing) return existing
  const { sales } = await getSettings(cols)
  const partner = {
    _id: DEFAULT_PARTNER_ID,
    id: DEFAULT_PARTNER_ID,
    name: projectName ? `${projectName} (walk-in)` : 'Walk-in customers',
    salesOrgs: ['*'],
    legalName: null,
    vatTaxId: null,
    resellerId: null,
    legalAddress: null,
    paymentTerms: sales.defaultPaymentTerms,
    creditLimit: 0,
    blocking: 'open',
    websiteAccount: 'active',
    priceGroup: null,
    isDefault: true,
    updatedAt: new Date().toISOString()
  }
  await cols.businessPartners.replaceOne({ _id: DEFAULT_PARTNER_ID }, partner, { upsert: true })
  return partner
}

async function listPartners (cols, options = {}) {
  const rows = await findAll(cols.businessPartners, {}, { limit: options.limit ?? 1000, sort: { _id: 1 } })
  return rows.map(upgradePartner)
}

async function getPartner (cols, id) {
  return upgradePartner(await cols.businessPartners.findOne({ _id: id }))
}

async function resolvePartner (cols, hints = {}) {
  return upgradePartner(await findPartner(cols, hints))
}

async function findPartner (cols, { partnerId } = {}) {
  if (partnerId) {
    const byId = await cols.businessPartners.findOne({ _id: partnerId })
    if (byId) return byId
  }
  return cols.businessPartners.findOne({ _id: DEFAULT_PARTNER_ID })
}

function customerData (partner, before, changedFields) {
  return {
    Customer: partner.id,
    CustomerName: partner.name,
    CreditLimit: partner.creditLimit,
    BlockingLevel: partner.blocking,
    PrevBlockingLevel: before.blocking,
    PaymentTerms: partner.paymentTerms ?? null,
    PriceGroup: partner.priceGroup ?? null,
    ChangedFields: changedFields
  }
}

async function patchPartner (cols, id, patch, params) {
  const current = upgradePartner(await cols.businessPartners.findOne({ _id: id }))
  if (!current) return null
  const next = { ...current, updatedAt: new Date().toISOString() }
  const changedFields = []
  if (patch.creditLimit !== undefined) {
    const limit = Number(patch.creditLimit)
    if (!Number.isFinite(limit) || limit < 0) throw badRequest('creditLimit must be a non-negative number')
    if (limit !== current.creditLimit) {
      next.creditLimit = limit
      changedFields.push('CreditLimit')
    }
  }
  if (patch.blocking !== undefined) {
    if (!BLOCKING.includes(patch.blocking)) throw badRequest(`blocking must be one of ${BLOCKING.join(', ')}`)
    if (patch.blocking !== current.blocking) {
      next.blocking = patch.blocking
      changedFields.push('BlockingLevel')
    }
  }
  if (typeof patch.paymentTerms === 'string' && patch.paymentTerms.trim() && patch.paymentTerms.trim() !== current.paymentTerms) {
    next.paymentTerms = patch.paymentTerms.trim()
    changedFields.push('PaymentTerms')
  }
  if (patch.priceGroup !== undefined) {
    next.priceGroup = await priceGroupOf(cols, patch.priceGroup)
    if (next.priceGroup !== (current.priceGroup ?? null)) changedFields.push('PriceGroup')
  }
  if (changedFields.length > 0) await emit(cols, 'Customer.Changed', customerData(next, current, changedFields), params)
  return announcing(cols, [id], async () => {
    await cols.businessPartners.replaceOne({ _id: id }, next, { upsert: true })
    return next
  }, params)
}

async function priceGroupOf (cols, value) {
  if (value === null || value === '') return null
  const code = String(value).trim().toUpperCase()
  if (!(await getPriceGroup(cols, code))) throw badRequest(`price group ${code} is not a price group of this ERP`)
  return code
}

async function seedPartnerPriceGroups (cols, rows = []) {
  let moved = 0
  for (const row of rows) {
    const id = typeof row?.id === 'string' ? row.id.trim() : ''
    const existing = id ? await cols.businessPartners.findOne({ _id: id }) : null
    if (!existing) continue
    const code = await priceGroupOf(cols, row.priceGroup)
    if ((existing.priceGroup ?? null) === code) continue
    await cols.businessPartners.replaceOne({ _id: id }, { ...existing, priceGroup: code, updatedAt: new Date().toISOString() }, { upsert: true })
    moved += 1
  }
  return moved
}

const netOf = (order) => netOfLines(order.lines)

const OPEN = new Set(['created', 'confirmed', 'shipped'])

const isOpenOrder = (o) => OPEN.has(current(o.status)) && o.creditStatus !== 'held' && !o.payment

async function exposures (cols, filter = {}) {
  const [orders, openItem] = await Promise.all([findAll(cols.salesOrders, filter, { limit: 5000 }), openItemReader(cols, filter)])
  const byPartner = new Map()
  for (const o of orders) {
    if (!o.partnerId) continue
    const parts = byPartner.get(o.partnerId) || { openOrders: 0, openItems: 0 }
    if (isOpenOrder(o)) parts.openOrders = cents(parts.openOrders + netOf(o))
    const item = openItem(o)
    if (item) parts.openItems = cents(parts.openItems + item.openAmount)
    byPartner.set(o.partnerId, parts)
  }
  return byPartner
}

const NONE = Object.freeze({ openOrders: 0, openItems: 0 })
const totalOf = (parts) => cents(parts.openOrders + parts.openItems)

async function openItemsOf (cols, partner) {
  const filter = { partnerId: partner.id }
  const [orders, openItem, settings] = await Promise.all([findAll(cols.salesOrders, filter, { limit: 500 }), openItemReader(cols, filter), getSettings(cols)])
  const terms = termsFor(partner, settings.sales.defaultPaymentTerms)
  return orders
    .map((o) => ({ o, item: openItem(o) }))
    .filter(({ item }) => item && item.openAmount > 0)
    .map(({ o, item }) => ({
      invoiceNumber: o.invoice.number,
      orderNumber: o.number,
      createdAt: o.invoice.createdAt,
      dueDate: dueDate(o.invoice.createdAt, terms),
      total: invoiceTotal(o),
      openAmount: item.openAmount,
      paymentStatus: item.paymentStatus,
      currency: o.currency || 'USD'
    }))
    .sort((a, b) => (a.invoiceNumber < b.invoiceNumber ? -1 : 1))
}

async function ordersOf (cols, partnerId) {
  const orders = (await findAll(cols.salesOrders, { partnerId }, { limit: 500, sort: { _id: -1 } })).map(upgradeOrderRecord)
  return orders.map((o) => ({
    number: o.number,
    createdAt: o.createdAt,
    status: current(o.status),
    creditStatus: o.creditStatus ?? null,
    purchaseOrderByCustomer: o.purchaseOrderByCustomer,
    currency: o.currency,
    net: netOf(o)
  }))
}

async function withCredit (cols, partners) {
  const exposure = await exposures(cols)
  return partners.map((p) => {
    if (!hasCredit(p)) return { ...p, exposure: null, available: null }
    const used = totalOf(exposure.get(p.id) || NONE)
    return { ...p, exposure: used, available: cents((Number(p.creditLimit) || 0) - used) }
  })
}

async function exposureOf (cols, partnerId) {
  return totalOf((await exposures(cols, { partnerId })).get(partnerId) || NONE)
}

async function creditStanding (cols, partner) {
  const settings = await getSettings(cols)
  const warnings = settings.sales.creditWarnings
  if (!partner) return { exposure: 0, overdue: 0, warnings }
  const [exposure, items] = await Promise.all([exposureOf(cols, partner.id), openItemsOf(cols, partner)])
  const day = today(settings.timeZone)
  const overdue = cents(items.filter((i) => i.dueDate && i.dueDate.slice(0, 10) < day).reduce((sum, i) => sum + i.openAmount, 0))
  return { exposure, overdue, warnings }
}

async function describePartner (cols, partner) {
  const [rows, parts, openItems, conditions, own, group] = await Promise.all([
    ordersOf(cols, partner.id),
    exposures(cols, { partnerId: partner.id }),
    openItemsOf(cols, partner),
    findAll(cols.pricingConditions, { partnerId: partner.id }, { limit: 1000 }),
    listContracts(cols, { partnerId: partner.id }),
    partner.priceGroup ? listContracts(cols, { priceGroup: partner.priceGroup }) : []
  ])
  const contracts = [...own, ...group]
  const { openOrders, openItems: openItemsAmount } = parts.get(partner.id) || NONE
  const exposure = cents(openOrders + openItemsAmount)
  const held = rows.filter((o) => o.creditStatus === 'held' && o.status !== 'canceled').length
  const limit = Number(partner.creditLimit) || 0
  return {
    ...partner,
    salesOrgNames: await salesOrgNames(cols),
    credit: hasCredit(partner) ? { limit, exposure, openOrders, openItems: openItemsAmount, available: cents(limit - exposure), held } : null,
    openItems,
    orders: rows,
    conditions,
    contracts
  }
}

async function widenSalesOrgs (cols, partnerId, salesOrg) {
  if (!partnerId || !salesOrg) return
  const stored = upgradePartner(await cols.businessPartners.findOne({ _id: partnerId }))
  if (!stored || stored.salesOrgs.includes('*') || stored.salesOrgs.includes(salesOrg)) return
  await cols.businessPartners.replaceOne({ _id: partnerId }, { ...stored, salesOrgs: [...stored.salesOrgs, salesOrg] }, { upsert: true })
}

async function salesOrgNames (cols) {
  const names = {}
  for (const org of salesOrganizationsOf(await getSettings(cols))) names[org.code] = org.name
  return names
}

module.exports = { DEFAULT_PARTNER_ID, BLOCKING, widenSalesOrgs, salesOrgNames, importPartners, seedPartnerPriceGroups, ensureDefaultPartner, listPartners, getPartner, resolvePartner, patchPartner, describePartner, exposureOf, creditStanding, withCredit, upgradePartner }
