const { badRequest, notFound } = require('./errors')
const { getSettings, stamp } = require('./settings')
const { textOf, requiredText, currencyOf, shortCodeOf } = require('./setup-fields')

const byCode = (a, b) => a.code.localeCompare(b.code)

function websitesOf (settings) {
  return (settings.structureMirror && settings.structureMirror.websites) || []
}

function fromWebsites (websites) {
  const orgs = new Map()
  for (const site of websites || []) {
    if (!site || !site.salesOrg || orgs.has(site.salesOrg)) continue
    orgs.set(site.salesOrg, {
      code: site.salesOrg,
      name: site.salesOrgName || site.name || site.salesOrg,
      currency: (site.storeInfo && site.storeInfo.currency) || null,
      websiteCode: site.code || null
    })
  }
  return [...orgs.values()].sort(byCode)
}

function salesOrganizationsOf (settings) {
  const own = settings.salesOrganizations
  return Array.isArray(own) && own.length ? [...own].sort(byCode) : fromWebsites(websitesOf(settings))
}

async function seedSalesOrganizations (cols, websites) {
  const settings = await getSettings(cols)
  if ((settings.salesOrganizations || []).length) return
  const seeded = fromWebsites(websites)
  if (seeded.length) await stamp(cols, { salesOrganizations: seeded })
}

const CODE_REFUSAL = 'A sales organization code is 1 to 4 letters or digits, such as 2000.'

function websiteOf (value) {
  const code = textOf(value)
  if (code === null) return null
  if (!/^[a-z0-9_]+$/i.test(code)) throw badRequest('A website code is letters, digits and underscores, such as base.')
  return code.toLowerCase()
}

function fieldsOf (body, current = {}) {
  return {
    name: body.name !== undefined ? requiredText(body.name, 'A sales organization needs a name.') : current.name,
    currency: body.currency !== undefined ? currencyOf(body.currency) : current.currency,
    websiteCode: body.websiteCode !== undefined ? websiteOf(body.websiteCode) : (current.websiteCode ?? null)
  }
}

function refuseSharedWebsite (list, org) {
  const other = org.websiteCode && list.find((o) => o.code !== org.code && o.websiteCode === org.websiteCode)
  if (other) throw badRequest(`Website ${org.websiteCode} is served by sales organization ${other.code}.`)
}

async function addSalesOrganization (cols, body = {}) {
  const list = salesOrganizationsOf(await getSettings(cols))
  const code = shortCodeOf(body.code, CODE_REFUSAL)
  if (list.some((o) => o.code === code)) throw badRequest(`Sales organization ${code} exists already.`)
  if (body.name === undefined) throw badRequest('A sales organization needs a name.')
  if (body.currency === undefined) throw badRequest('A currency is a three-letter code, such as USD.')
  const org = { code, ...fieldsOf(body) }
  refuseSharedWebsite(list, org)
  const next = [...list, org].sort(byCode)
  await stamp(cols, { salesOrganizations: next })
  return next
}

async function updateSalesOrganization (cols, code, body = {}) {
  const list = salesOrganizationsOf(await getSettings(cols))
  const current = list.find((o) => o.code === String(code))
  if (!current) throw notFound(`Sales organization ${code}`)
  if (body.code !== undefined && String(body.code).trim().toUpperCase() !== current.code) {
    throw badRequest(`A sales organization keeps its code: orders and customers carry ${current.code}.`)
  }
  const org = { code: current.code, ...fieldsOf(body, current) }
  refuseSharedWebsite(list, org)
  const next = list.map((o) => (o.code === org.code ? org : o))
  await stamp(cols, { salesOrganizations: next })
  return next
}

module.exports = { salesOrganizationsOf, seedSalesOrganizations, addSalesOrganization, updateSalesOrganization, websitesOf }
