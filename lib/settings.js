const { normalizeAppearance, themeForErpId } = require('./appearance')
const { badRequest } = require('./errors')

const SETTINGS_ID = 'erp'

const RETURN_REASONS = Object.freeze([
  { code: 'RETURN', description: 'Customer return' },
  { code: 'DAMAGED', description: 'Damaged' },
  { code: 'DEFECTIVE', description: 'Defective' },
  { code: 'WRONGITEM', description: 'Wrong item' },
  { code: 'WRONGSIZE', description: 'Wrong size' },
  { code: 'WRONGCOLOR', description: 'Wrong color' }
])

const SALES_DEFAULTS = Object.freeze({
  defaultPaymentTerms: 'NET30',
  creditWarnings: 'creditLimit',
  returnReasons: RETURN_REASONS,
  defaultReturnReason: 'RETURN'
})

const COMPANY_UNSET = Object.freeze({ code: null, name: null, address: null, taxId: null, currency: null })

function dressSetup (kept) {
  return {
    company: { ...COMPANY_UNSET, ...(kept.company || {}) },
    sales: { ...SALES_DEFAULTS, ...(kept.sales || {}) },
    salesOrganizations: Array.isArray(kept.salesOrganizations) ? kept.salesOrganizations : []
  }
}

async function getSettings (cols, defaultName, erpId) {
  const found = await cols.settings.findOne({ _id: SETTINGS_ID })
  if (found) {
    const { displayNameEdited, ...kept } = found
    const dressed = { ...kept, timeZone: kept.timeZone || 'UTC', appearance: normalizeAppearance(null, found.appearance), ...dressSetup(kept) }
    if ((defaultName && found.displayName !== defaultName) || displayNameEdited !== undefined) {
      const renamed = { ...dressed, displayName: defaultName || dressed.displayName }
      await cols.settings.replaceOne({ _id: SETTINGS_ID }, renamed, { upsert: true })
      return renamed
    }
    return dressed
  }
  const fresh = {
    _id: SETTINGS_ID,
    displayName: defaultName || 'Acme ERP',
    timeZone: 'UTC',
    appearance: normalizeAppearance({ theme: themeForErpId(erpId) }, null),
    lastImportAt: null,
    lastWipeAt: null,
    maintenanceUntil: null,
    warehouses: {},
    structureMirror: null,
    ...dressSetup({})
  }
  await cols.settings.replaceOne({ _id: SETTINGS_ID }, fresh, { upsert: true })
  return fresh
}

function timeZoneOf (value) {
  const name = typeof value === 'string' ? value.trim() : ''
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone
  } catch {
    throw badRequest(`${name || 'That'} is not a time zone. Use a name such as America/New_York.`)
  }
}

async function updateSettings (cols, patch, defaultName) {
  const current = await getSettings(cols, defaultName)
  const next = { ...current }
  if (patch.displayName !== undefined) {
    throw badRequest('The ERP\'s name is set when it is added and cannot be changed here.')
  }
  if (patch.appearance) {
    next.appearance = normalizeAppearance(patch.appearance, current.appearance)
  }
  if (patch.timeZone !== undefined) {
    next.timeZone = timeZoneOf(patch.timeZone)
  }
  if (patch.warehouses && typeof patch.warehouses === 'object') {
    next.warehouses = { ...(current.warehouses || {}) }
    for (const [code, value] of Object.entries(patch.warehouses)) {
      const name = value && typeof value.name === 'string' ? value.name.trim() : ''
      if (!code.trim() || !name) throw badRequest('a warehouse rename needs a code and a non-empty name')
      next.warehouses[code] = { ...(next.warehouses[code] || {}), name }
    }
  }
  await cols.settings.replaceOne({ _id: SETTINGS_ID }, next, { upsert: true })
  return next
}

async function registerWarehouses (cols, list) {
  const current = await getSettings(cols)
  const known = { ...(current.warehouses || {}) }
  let changed = false
  for (const w of list || []) {
    const code = w && typeof w.code === 'string' ? w.code.trim() : ''
    if (!code || known[code]) continue
    known[code] = { name: (w.name && String(w.name).trim()) || code }
    changed = true
  }
  if (changed) await stamp(cols, { warehouses: known })
  return known
}

async function stamp (cols, fields) {
  const current = await getSettings(cols)
  const next = { ...current, ...fields }
  await cols.settings.replaceOne({ _id: SETTINGS_ID }, next, { upsert: true })
  return next
}

module.exports = { SETTINGS_ID, RETURN_REASONS, SALES_DEFAULTS, getSettings, updateSettings, stamp, registerWarehouses }
