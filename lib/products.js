const { findAll } = require('./db')
const { registerWarehouses } = require('./settings')
const { badRequest } = require('./errors')
const { emit } = require('./events')
const { announcing, everyCustomer } = require('./contracts')

const DEFAULT_WAREHOUSE = { code: 'default', name: 'Default Source' }

function quantityOf (value, code) {
  const quantity = Number(value)
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw badRequest(`quantity for warehouse ${code} must be a whole number of 0 or more`)
  }
  return quantity
}

function withDefaultStock (existing, stock) {
  const quantity = quantityOf(stock, DEFAULT_WAREHOUSE.code)
  const current = existing ? warehousesOf(existing) : []
  if (current.length === 0) return { warehouses: [{ ...DEFAULT_WAREHOUSE, quantity }], applied: true }
  if (!current.some((w) => w.code === DEFAULT_WAREHOUSE.code)) return { warehouses: current, applied: false }
  return {
    warehouses: current.map((w) => (w.code === DEFAULT_WAREHOUSE.code ? { ...w, quantity } : w)),
    applied: true
  }
}

function cleanWarehouses (list) {
  if (!Array.isArray(list)) throw badRequest('warehouses must be a list')
  const byCode = new Map()
  for (const row of list) {
    const code = row && typeof row.code === 'string' ? row.code.trim() : ''
    if (!code) throw badRequest('every warehouse needs a code')
    byCode.set(code, { code, name: (row.name && String(row.name).trim()) || code, quantity: quantityOf(row.quantity, code) })
  }
  return [...byCode.values()]
}

function warehousesOf (product) {
  if (Array.isArray(product.warehouses)) return product.warehouses
  return [{ ...DEFAULT_WAREHOUSE, quantity: Number(product.stock ?? 0) }]
}

const TYPES = new Set(['simple', 'configurable'])

const SALES_STATUSES = ['sellable', 'blocked', 'discontinued']

function salesStatusOf (product) {
  return SALES_STATUSES.includes(product.salesStatus) ? product.salesStatus : 'sellable'
}

function isParent (product) {
  return product.type === 'configurable'
}

function shape (product) {
  const parent = isParent(product)
  const warehouses = parent ? [] : warehousesOf(product)
  return {
    sku: product.sku,
    name: product.name,
    type: parent ? 'configurable' : 'simple',
    ...(product.parentSku ? { parentSku: product.parentSku, variantAttributes: product.variantAttributes || [] } : {}),
    unit: product.unit || 'EA',
    ...(parent ? {} : { salesStatus: salesStatusOf(product) }),
    listPrice: product.listPrice ?? 0,
    warehouses,
    stock: warehouses.reduce((sum, w) => sum + w.quantity, 0),
    updatedAt: product.updatedAt
  }
}

function stored (product) {
  const { stock, ...rest } = shape(product)
  return { _id: product.sku, ...rest }
}

function withVariants (parent, variants) {
  const prices = variants.map((v) => v.listPrice)
  return {
    ...parent,
    stock: variants.reduce((sum, v) => sum + v.stock, 0),
    variantCount: variants.length,
    priceRange: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null
  }
}

function cleanVariantAttributes (list) {
  if (list === undefined) return []
  if (!Array.isArray(list)) throw badRequest('variantAttributes must be a list')
  return list.map((row) => ({ label: String(row && row.label || '').trim(), value: String(row && row.value || '').trim() }))
}

async function importProducts (cols, rows) {
  let created = 0
  let updated = 0
  const stockNotApplied = []
  await registerWarehouses(cols, rows.flatMap((row) => (row && Array.isArray(row.warehouses) ? row.warehouses : [])))
  for (const row of rows) {
    if (!row || !row.sku) continue
    const existing = await cols.products.findOne({ _id: row.sku })
    const type = row.type || existing?.type || 'simple'
    if (!TYPES.has(type)) throw badRequest(`type must be simple or configurable, not ${type}`)
    const product = stored({
      sku: row.sku,
      name: row.name || existing?.name || row.sku,
      type,
      parentSku: row.parentSku || undefined,
      variantAttributes: row.parentSku ? cleanVariantAttributes(row.variantAttributes) : undefined,
      unit: row.unit || 'EA',
      listPrice: row.listPrice !== undefined && row.listPrice !== null ? Number(row.listPrice) : (existing?.listPrice ?? 0),
      salesStatus: existing?.salesStatus,
      warehouses: warehousesFor(row, existing, stockNotApplied),
      updatedAt: new Date().toISOString()
    })
    await cols.products.replaceOne({ _id: row.sku }, product, { upsert: true })
    if (existing) updated += 1
    else created += 1
  }
  return { created, updated, ...(stockNotApplied.length > 0 ? { stockNotApplied } : {}) }
}

async function importStock (cols, rows) {
  let updated = 0
  const unknown = []
  await registerWarehouses(cols, rows.flatMap((row) => (row && Array.isArray(row.warehouses) ? row.warehouses : [])))
  for (const row of rows) {
    if (!row || !row.sku) continue
    const existing = await cols.products.findOne({ _id: row.sku })
    if (!existing) { unknown.push(row.sku); continue }
    const product = stored({ ...existing, sku: row.sku, warehouses: cleanWarehouses(row.warehouses), updatedAt: new Date().toISOString() })
    await cols.products.replaceOne({ _id: row.sku }, product, { upsert: true })
    updated += 1
  }
  return { updated, unknown }
}

function warehousesFor (row, existing, stockNotApplied) {
  if (row.warehouses !== undefined) return cleanWarehouses(row.warehouses)
  if (row.stock !== undefined && row.stock !== null) {
    const { warehouses, applied } = withDefaultStock(existing, row.stock)
    if (!applied) stockNotApplied.push(row.sku)
    return warehouses
  }
  return existing ? warehousesOf(existing) : []
}

async function listProducts (cols, options = {}) {
  const rows = (await findAll(cols.products, {}, { limit: options.limit ?? 1000, sort: { _id: 1 } })).map(shape)
  const variantsOf = new Map()
  for (const row of rows) {
    if (!row.parentSku) continue
    if (!variantsOf.has(row.parentSku)) variantsOf.set(row.parentSku, [])
    variantsOf.get(row.parentSku).push(row)
  }
  return rows.map((row) => (row.type === 'configurable' ? withVariants(row, variantsOf.get(row.sku) || []) : row))
}

async function getProduct (cols, sku) {
  const found = await cols.products.findOne({ _id: sku })
  if (!found) return null
  const product = shape(found)
  if (product.type === 'configurable') {
    const variants = (await findAll(cols.products, { parentSku: sku }, { limit: 1000, sort: { _id: 1 } })).map(shape)
    return { ...withVariants(product, variants), variants }
  }
  if (product.parentSku) {
    const parent = await cols.products.findOne({ _id: product.parentSku })
    return { ...product, parent: parent ? { sku: parent.sku, name: parent.name } : { sku: product.parentSku, name: product.parentSku } }
  }
  return product
}

const EDITABLE = new Set(['name', 'listPrice', 'warehouses', 'salesStatus'])

function productData (product, changedFields, previous = {}) {
  return {
    Product: product.sku,
    ProductName: product.name,
    ProductType: product.type,
    ParentProduct: product.parentSku ?? null,
    BaseUnit: product.unit,
    ListPrice: product.listPrice,
    SalesStatus: product.salesStatus ?? null,
    ChangedFields: changedFields,
    ...previous
  }
}

async function patchProduct (cols, sku, patch, params) {
  const found = await cols.products.findOne({ _id: sku })
  if (!found) return null
  for (const key of Object.keys(patch || {})) {
    if (key === 'sku') throw badRequest('The SKU links this product to the web shop and cannot be changed here. Change it in the web shop and sync.')
    if (key === 'stock') throw badRequest('Stock is per warehouse: send warehouses [{ code, quantity }].')
    if (!EDITABLE.has(key)) throw badRequest(`${key} cannot be edited`)
  }
  const current = shape(found)
  if (current.type === 'configurable' && (patch.listPrice !== undefined || patch.warehouses !== undefined || patch.salesStatus !== undefined)) {
    throw badRequest("A configurable product's price, stock and sales status belong to its variants. Open a variant to change them.")
  }
  const next = { ...current, updatedAt: new Date().toISOString() }

  const changedFields = []
  const previous = { PrevProductName: current.name, PrevListPrice: current.listPrice ?? null, PrevSalesStatus: current.salesStatus ?? null }
  if (patch.name !== undefined) {
    const name = typeof patch.name === 'string' ? patch.name.trim() : ''
    if (!name) throw badRequest('name cannot be empty')
    if (name !== current.name) { next.name = name; changedFields.push('ProductName') }
  }
  if (patch.listPrice !== undefined) {
    const price = Number(patch.listPrice)
    if (!Number.isFinite(price) || price < 0) throw badRequest('listPrice must be a non-negative number')
    if (price !== current.listPrice) { next.listPrice = price; changedFields.push('ListPrice') }
  }

  if (patch.salesStatus !== undefined) {
    if (!SALES_STATUSES.includes(patch.salesStatus)) throw badRequest(`salesStatus must be ${SALES_STATUSES.slice(0, -1).join(', ')} or ${SALES_STATUSES.at(-1)}`)
    if (patch.salesStatus !== current.salesStatus) changedFields.push('SalesStatus')
    next.salesStatus = patch.salesStatus
  }

  const stockChanges = []
  if (patch.warehouses !== undefined) {
    if (!Array.isArray(patch.warehouses)) throw badRequest('warehouses must be a list')
    const byCode = new Map(current.warehouses.map((w) => [w.code, w]))
    for (const edit of patch.warehouses) {
      const code = edit && edit.code
      const warehouse = byCode.get(code)
      if (!warehouse) throw badRequest(`This product has no stock in warehouse ${code}.`)
      const quantity = quantityOf(edit.quantity, code)
      if (quantity !== warehouse.quantity) {
        byCode.set(code, { ...warehouse, quantity })
        stockChanges.push({ Product: sku, Plant: code, Quantity: quantity, PrevQuantity: warehouse.quantity })
      }
    }
    next.warehouses = [...byCode.values()]
  }

  if (changedFields.length > 0) {
    await emit(cols, 'Product.Changed', productData(next, changedFields, previous), params)
  }
  for (const change of stockChanges) {
    await emit(cols, 'ProductStock.Changed', change, params)
  }
  const store = () => cols.products.replaceOne({ _id: sku }, stored(next), { upsert: true })
  if (next.listPrice !== current.listPrice) await announcing(cols, await everyCustomer(cols), store, params)
  else await store()
  return shape(next)
}

async function takeStock (cols, sku, code, qty) {
  const found = await cols.products.findOne({ _id: sku })
  if (!found) return
  const warehouses = warehousesOf(found).map((w) => (w.code === code ? { ...w, quantity: Math.max(0, w.quantity - qty) } : w))
  await cols.products.replaceOne({ _id: sku }, stored({ ...found, warehouses, updatedAt: new Date().toISOString() }), { upsert: true })
}

module.exports = {
  SALES_STATUSES, takeStock,
  importStock, DEFAULT_WAREHOUSE, importProducts, listProducts, getProduct, patchProduct }
