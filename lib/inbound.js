const { receive } = require('./events')

function wordsOf (value, max) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
}

function originOf (body) {
  const origin = body && body.origin
  const system = origin && wordsOf(origin.system, 100)
  if (!system) return undefined
  const document = wordsOf(origin.document, 200)
  const eventId = wordsOf(origin.eventId, 100)
  return { system, ...(document ? { document } : {}), ...(eventId ? { eventId } : {}) }
}

function productChanges (row, stockNotApplied) {
  const parts = []
  if (row.name) parts.push(`name "${row.name}"`)
  if (row.listPrice !== undefined && row.listPrice !== null) parts.push(`price ${row.listPrice}`)
  if (row.stock !== undefined && row.stock !== null) {
    parts.push(
      stockNotApplied.includes(row.sku)
        ? `stock ${row.stock} not applied (it is not stocked in the default source)`
        : `stock ${row.stock}`,
    )
  }
  return parts.join(', ')
}

function stockLines (rows, result, system) {
  const unknown = new Set((result && result.unknown) || [])
  if (rows.length === 0) return []
  if (rows.length > 3) return [`Stock of ${rows.length} products from ${system}${unknown.size ? ` (${unknown.size} not in the ERP)` : ''}`]
  return rows.map((row) => (unknown.has(row.sku)
    ? `Stock of ${row.sku} not applied (the ERP has no such product)`
    : `Stock of ${row.sku}: ${(row.warehouses || []).map((w) => `${w.code} ${w.quantity}`).join(', ')}`))
}

async function journalImport (cols, body, result) {
  const origin = originOf(body)
  if (!origin) return undefined
  const products = Array.isArray(body.products) ? body.products : []
  const partners = Array.isArray(body.partners) ? body.partners : []
  const notApplied = (result.products && result.products.stockNotApplied) || []
  const lines = []
  if (products.length === 1) {
    const verb = result.products && result.products.created ? 'created' : 'updated'
    const changes = productChanges(products[0], notApplied)
    lines.push(`Product ${products[0].sku} ${verb}${changes ? `: ${changes}` : ''}`)
  } else if (products.length > 1) {
    lines.push(`${products.length} products from ${origin.system}`)
  }
  if (partners.length === 1) lines.push(`Customer ${partners[0].id || partners[0].name} updated`)
  else if (partners.length > 1) lines.push(`${partners.length} customers from ${origin.system}`)
  lines.push(...stockLines(Array.isArray(body.stock) ? body.stock : [], result.stock, origin.system))
  return receive(cols, origin, lines.join('. ') || 'Nothing to import', {
    skus: products.map((p) => p.sku),
    partners: partners.map((p) => p.id).filter(Boolean),
  })
}

function journalOrder (cols, body, order) {
  const origin = originOf(body)
  if (!origin) return undefined
  return receive(cols, origin, `Order ${order.purchaseOrderByCustomer} from ${origin.system} received as sales order ${order.number}`, {
    purchaseOrderByCustomer: order.purchaseOrderByCustomer,
    number: order.number,
  })
}

function journalReturn (cols, body, returnOrder) {
  const origin = originOf(body)
  if (!origin) return undefined
  return receive(cols, origin, `Return ${returnOrder.customerReturnReference} from ${origin.system} received as return order ${returnOrder.number} for sales order ${returnOrder.orderNumber}`, {
    customerReturnReference: returnOrder.customerReturnReference,
    returnNumber: returnOrder.number,
    number: returnOrder.orderNumber,
  })
}

module.exports = { originOf, journalImport, journalOrder, journalReturn }
