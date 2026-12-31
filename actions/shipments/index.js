const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { notFound } = require('../../lib/errors')
const { listShipments, getShipment, warehouseOf } = require('../../lib/fulfilment')
const { listPartners } = require('../../lib/partners')
const { listProducts } = require('../../lib/products')
const { getSettings } = require('../../lib/settings')

async function listRows (cols) {
  const [rows, partners, products, settings] = await Promise.all([listShipments(cols), listPartners(cols), listProducts(cols), getSettings(cols)])
  const names = new Map(partners.map((p) => [p.id, p.name]))
  const bySku = new Map(products.map((p) => [p.sku, p]))
  return rows.map((s) => {
    const warehouse = warehouseOf(s.warehouse, bySku, settings.warehouses || {})
    return { ...s, partnerName: names.get(s.partnerId) || null, warehouseName: warehouse ? warehouse.name : null }
  })
}

async function handler ({ cols, method, segments }) {
  const number = segments[0] || null
  if (method === 'GET' && !number) return ok({ items: await listRows(cols) })
  if (method === 'GET') {
    const shipment = await getShipment(cols, number)
    if (!shipment) throw notFound(`Shipment ${number}`)
    return ok(shipment)
  }
}

exports.handler = handler
exports.main = (params) => run(params, handler)
