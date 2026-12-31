const { badRequest } = require('./errors')
const { getSettings, stamp } = require('./settings')
const { CREDIT_WARNINGS } = require('./credit')
const { daysOf } = require('./terms')
const { numberSeries, checkNext, setNext } = require('./counters')
const { salesOrganizationsOf, websitesOf } = require('./sales-organizations')
const { textOf, requiredText, currencyOf, shortCodeOf } = require('./setup-fields')

const DEFAULT_COMPANY_CODE = '1000'

function homeWebsite (settings) {
  const websites = websitesOf(settings)
  return websites.find((w) => w.salesOrg === DEFAULT_COMPANY_CODE) || websites[0] || null
}

function companyOf (settings, website = homeWebsite(settings)) {
  const set = settings.company || {}
  const info = (website && website.storeInfo) || {}
  return {
    code: set.code || DEFAULT_COMPANY_CODE,
    name: set.name || settings.displayName,
    address: set.address || info.address || null,
    taxId: set.taxId || info.vatNumber || null,
    currency: set.currency || info.currency || null
  }
}

function addressOf (value) {
  if (value === null || value === '') return null
  if (typeof value !== 'object') throw badRequest('An address has street, city, region, postcode and countryId.')
  const lines = Array.isArray(value.street) ? value.street : String(value.street || '').split('\n')
  const country = (textOf(value.countryId) || '').toUpperCase()
  if (country && !/^[A-Z]{2}$/.test(country)) throw badRequest('A country is a two-letter code, such as US.')
  const address = {
    street: lines.map(textOf).filter(Boolean),
    city: textOf(value.city),
    region: textOf(value.region),
    postcode: textOf(value.postcode),
    countryId: country || null
  }
  return address.street.length || address.city || address.region || address.postcode || address.countryId ? address : null
}

function companyPatch (current, patch) {
  if (!patch || typeof patch !== 'object') throw badRequest('company takes code, name, address, taxId and currency.')
  const next = { ...current }
  if (patch.code !== undefined) next.code = shortCodeOf(patch.code, 'A company code is 1 to 4 letters or digits, such as 1000.')
  if (patch.name !== undefined) next.name = requiredText(patch.name, 'The company needs a name.')
  if (patch.currency !== undefined) next.currency = currencyOf(patch.currency)
  if (patch.taxId !== undefined) next.taxId = textOf(patch.taxId)
  if (patch.address !== undefined) next.address = addressOf(patch.address)
  return next
}

function termsOf (value) {
  const terms = (textOf(value) || '').toUpperCase().replace(/\s+/g, '')
  if (daysOf(terms) === null) throw badRequest('Payment terms are NET and a number of days, such as NET30.')
  return terms
}

function returnReasonsOf (value) {
  if (!Array.isArray(value) || value.length === 0) throw badRequest('The ERP needs at least one return reason.')
  const reasons = value.map((r) => ({
    code: (textOf(r && r.code) || '').toUpperCase(),
    description: requiredText(r && r.description, 'Each return reason needs a description.')
  }))
  for (const r of reasons) {
    if (!/^[A-Z0-9]{1,10}$/.test(r.code)) throw badRequest('A return reason code is 1 to 10 letters or digits, such as DAMAGED.')
  }
  const twice = (key) => reasons.find((r, i) => reasons.some((o, j) => j > i && o[key].toLowerCase() === r[key].toLowerCase()))
  const code = twice('code')
  if (code) throw badRequest(`Return reason ${code.code} is listed twice.`)
  const description = twice('description')
  if (description) throw badRequest(`Two return reasons are described as ${description.description}.`)
  return reasons
}

function salesPatch (current, patch) {
  if (!patch || typeof patch !== 'object') throw badRequest('sales takes defaultPaymentTerms, creditWarnings, returnReasons and defaultReturnReason.')
  const next = { ...current }
  if (patch.defaultPaymentTerms !== undefined) next.defaultPaymentTerms = termsOf(patch.defaultPaymentTerms)
  if (patch.creditWarnings !== undefined) {
    if (!CREDIT_WARNINGS.includes(patch.creditWarnings)) throw badRequest(`Credit warnings are one of ${CREDIT_WARNINGS.join(', ')}.`)
    next.creditWarnings = patch.creditWarnings
  }
  if (patch.returnReasons !== undefined) next.returnReasons = returnReasonsOf(patch.returnReasons)
  if (patch.defaultReturnReason !== undefined) next.defaultReturnReason = (textOf(patch.defaultReturnReason) || '').toUpperCase()
  if (!next.returnReasons.some((r) => r.code === next.defaultReturnReason)) {
    throw badRequest(`The default return reason ${next.defaultReturnReason || '(none)'} is not one of the return reasons.`)
  }
  return next
}

async function numbersOf (cols, patch) {
  if (!patch || typeof patch !== 'object') throw badRequest('numberSeries takes { [type]: { next } }.')
  const checked = []
  for (const [type, value] of Object.entries(patch)) {
    const wanted = value && typeof value === 'object' ? value.next : value
    // eslint-disable-next-line no-await-in-loop -- one read per series named
    checked.push([type, await checkNext(cols, type, wanted)])
  }
  return checked
}

async function describeSetup (cols, defaultName) {
  const settings = await getSettings(cols, defaultName)
  return {
    company: companyOf(settings),
    sales: settings.sales,
    numberSeries: await numberSeries(cols),
    salesOrganizations: salesOrganizationsOf(settings)
  }
}

async function updateSetup (cols, patch = {}, defaultName) {
  const current = await getSettings(cols, defaultName)
  const fields = {}
  if (patch.company !== undefined) fields.company = companyPatch(current.company, patch.company)
  if (patch.sales !== undefined) fields.sales = salesPatch(current.sales, patch.sales)
  const numbers = patch.numberSeries !== undefined ? await numbersOf(cols, patch.numberSeries) : []
  if (Object.keys(fields).length) await stamp(cols, fields)
  for (const [type, wanted] of numbers) {
    // eslint-disable-next-line no-await-in-loop -- one write per series moved
    await setNext(cols, type, wanted)
  }
  return describeSetup(cols, defaultName)
}

module.exports = { DEFAULT_COMPANY_CODE, companyOf, homeWebsite, describeSetup, updateSetup }
