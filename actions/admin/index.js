const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { badRequest } = require('../../lib/errors')
const { wipe, removeOrders } = require('../../lib/admin')
const { importProducts, importStock } = require('../../lib/products')
const { importPartners, ensureDefaultPartner } = require('../../lib/partners')
const { seedPricing } = require('../../lib/seed-pricing')
const { stamp } = require('../../lib/settings')
const { journalImport } = require('../../lib/inbound')
const { seedSalesOrganizations } = require('../../lib/sales-organizations')

async function handler ({ cols, method, segments, body }) {
  if (method !== 'POST') return
  if (segments[0] === 'wipe') return ok({ wiped: await wipe(cols) })
  if (segments[0] === 'remove-orders') {
    const references = body.references
    if (!Array.isArray(references) || references.length === 0 || !references.every((r) => typeof r === 'string' && r.trim())) {
      throw badRequest('remove-orders needs references: the web shop order numbers of the orders to remove')
    }
    return ok(await removeOrders(cols, references.map((r) => r.trim())))
  }
  if (segments[0] === 'import') {
    const mirror = Array.isArray(body.products) || Array.isArray(body.partners) || Array.isArray(body.stock)
    if (!mirror && !body.seed) {
      throw badRequest('import needs a products array, a partners array, a stock array, a seed, or some of them')
    }
    const products = await importProducts(cols, body.products || [])
    const partners = await importPartners(cols, body.partners || [])
    const stock = Array.isArray(body.stock) ? await importStock(cols, body.stock) : undefined
    await ensureDefaultPartner(cols, body.projectName)
    const seed = body.seed ? await seedPricing(cols, body.seed) : undefined
    if (body.structure && Array.isArray(body.structure.websites)) {
      await stamp(cols, { structureMirror: { websites: body.structure.websites } })
      await seedSalesOrganizations(cols, body.structure.websites)
    }
    if (Array.isArray(body.products)) await stamp(cols, { lastImportAt: new Date().toISOString() })
    if (mirror) await journalImport(cols, body, { products, partners, stock })
    return ok({ products, partners, ...(stock ? { stock } : {}), ...(seed ? { seed } : {}) })
  }
}

exports.handler = handler
exports.main = (params) => run(params, handler)
