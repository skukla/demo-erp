const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { memoryCollections } = require('./helpers/memory-db')
const { importProducts, patchProduct, listProducts, getProduct } = require('../lib/products')
const { importPartners, ensureDefaultPartner, resolvePartner, patchPartner, getPartner, DEFAULT_PARTNER_ID } = require('../lib/partners')
const { upsertCondition, deleteCondition, listConditions } = require('../lib/conditions')
const { pending } = require('../lib/events')
const { wipe } = require('../lib/admin')
const { getSettings, updateSettings, stamp } = require('../lib/settings')
const { DEFAULT_APPEARANCE } = require('../lib/appearance')

let cols
beforeEach(() => { cols = memoryCollections() })

test('import creates then updates; what Commerce sends wins, what it omits keeps its ERP value', async () => {
  const first = await importProducts(cols, [{ sku: 'A1', name: 'Widget', listPrice: 10, warehouses: [{ code: 'default', name: 'Default Source', quantity: 5 }] }])
  assert.deepEqual(first, { created: 1, updated: 0 })
  await patchProduct(cols, 'A1', { listPrice: 12, warehouses: [{ code: 'default', quantity: 9 }] })
  const second = await importProducts(cols, [{ sku: 'A1', name: 'Widget v2', listPrice: 10 }])
  assert.deepEqual(second, { created: 0, updated: 1 })
  const [product] = await listProducts(cols)
  assert.equal(product.name, 'Widget v2')
  assert.equal(product.listPrice, 10)
  assert.equal(product.stock, 9)
})

test('a partner re-import takes the credit limit and website account Commerce reports, and keeps the ERP\'s own credit block', async () => {
  await importPartners(cols, [{ id: 'C2', name: 'Kukla', creditLimit: 100 }])
  await patchPartner(cols, 'C2', { creditLimit: 500, blocking: 'all', paymentTerms: 'NET60' })
  await importPartners(cols, [{ id: 'C2', name: 'Kukla Studios', creditLimit: 250, websiteAccountClosed: false }])
  const partner = await getPartner(cols, 'C2')
  assert.equal(partner.name, 'Kukla Studios')
  assert.equal(partner.creditLimit, 250)
  assert.equal(partner.blocking, 'all')
  assert.equal(partner.websiteAccount, 'active')
  assert.equal(partner.paymentTerms, 'NET60')
})

test('a price or stock edit raises an ERP event only for what changed', async () => {
  await importProducts(cols, [{ sku: 'A1', listPrice: 10, warehouses: [{ code: 'default', name: 'Default Source', quantity: 5 }] }])
  await patchProduct(cols, 'A1', { listPrice: 10, warehouses: [{ code: 'default', quantity: 7 }] })
  const entries = await pending(cols)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].type, 'ProductStock.Changed')
  assert.deepEqual(entries[0].data, { Product: 'A1', Plant: 'default', Quantity: 7, PrevQuantity: 5 })
})

test('bad product values are refused', async () => {
  await importProducts(cols, [{ sku: 'A1', warehouses: [{ code: 'default', name: 'Default Source', quantity: 0 }] }])
  await assert.rejects(patchProduct(cols, 'A1', { listPrice: -1 }), { statusCode: 400 })
  await assert.rejects(patchProduct(cols, 'A1', { warehouses: [{ code: 'default', quantity: 1.5 }] }), { statusCode: 400 })
  assert.equal(await patchProduct(cols, 'ZZ', { warehouses: [{ code: 'default', quantity: 1 }] }), null)
})

test('a customer is found by its own number only; anything else is the walk-in customer', async () => {
  await importPartners(cols, [{ id: 'P1', name: 'Acme' }])
  await ensureDefaultPartner(cols, 'Demo')
  assert.equal((await resolvePartner(cols, { partnerId: 'P1' })).id, 'P1')
  // The ERP knows nothing of Commerce (the integration keeps the key map): Commerce's ids,
  // groups and email domains name nobody here.
  for (const hints of [{ commerceCompanyId: 7 }, { email: 'buyer@acme.example' }, { customerGroupId: '3' }, { partnerId: 'P9' }, {}]) {
    const found = await resolvePartner(cols, hints)
    assert.equal(found.id, DEFAULT_PARTNER_ID, JSON.stringify(hints))
    assert.equal(found.isDefault, true)
  }
})

test("an import holds no Commerce ids, and a customer stored with them loses them when read", async () => {
  await importPartners(cols, [{ id: 'P1', name: 'Acme', commerceCompanyId: '7', customerGroupId: '3', emailDomain: 'acme.example', website: { id: 1, code: 'base' } }])
  const imported = await getPartner(cols, 'P1')
  for (const key of ['commerceCompanyId', 'customerGroupId', 'emailDomain', 'website']) assert.equal(key in imported, false, key)
  await cols.businessPartners.replaceOne({ _id: 'P2' }, { _id: 'P2', id: 'P2', name: 'Old', salesOrgs: [], commerceCompanyId: '8', customerGroupId: '1', emailDomain: 'old.example', website: null, blocking: 'open', creditLimit: 5 }, { upsert: true })
  const stored = await getPartner(cols, 'P2')
  for (const key of ['commerceCompanyId', 'customerGroupId', 'emailDomain', 'website']) assert.equal(key in stored, false, key)
})

test('a credit limit and block change raise one Customer.Changed naming the customer by its own number only', async () => {
  await importPartners(cols, [{ id: 'P1' }])
  await patchPartner(cols, 'P1', { creditLimit: 1000, blocking: 'all' })
  const entries = await pending(cols)
  assert.deepEqual(entries.map((e) => e.type), ['Customer.Changed'])
  const { Customer, CreditLimit, BlockingLevel, PrevBlockingLevel, ChangedFields } = entries[0].data
  assert.deepEqual({ Customer, CreditLimit, BlockingLevel, PrevBlockingLevel, ChangedFields }, { Customer: 'P1', CreditLimit: 1000, BlockingLevel: 'all', PrevBlockingLevel: 'open', ChangedFields: ['CreditLimit', 'BlockingLevel'] })
})

test('conditions validate their shape and can be removed', async () => {
  await assert.rejects(upsertCondition(cols, { kind: 'nope' }), { statusCode: 400 })
  await assert.rejects(upsertCondition(cols, { kind: 'contractPrice', partnerId: 'P1' }), { statusCode: 400 })
  const c = await upsertCondition(cols, { kind: 'contractDiscount', partnerId: 'P1', percent: 10 })
  assert.equal((await listConditions(cols)).length, 1)
  // Validity and minimum quantity are stored as given, null when absent, and checked.
  assert.equal(c.validFrom, null)
  assert.equal(c.minQty, null)
  const dated = await upsertCondition(cols, { kind: 'contractPrice', partnerId: 'P1', sku: 'A1', price: 5, validFrom: '2026-10-01', validTo: '2026-12-31', minQty: 10 })
  assert.deepEqual([dated.validFrom, dated.validTo, dated.minQty], ['2026-10-01', '2026-12-31', 10])
  await assert.rejects(upsertCondition(cols, { kind: 'contractDiscount', partnerId: 'P1', percent: 10, validFrom: 'soon' }), /validFrom/)
  await assert.rejects(upsertCondition(cols, { kind: 'contractDiscount', partnerId: 'P1', percent: 10, validFrom: '2026-12-31', validTo: '2026-01-01' }), /validTo/)
  await assert.rejects(upsertCondition(cols, { kind: 'contractDiscount', partnerId: 'P1', percent: 10, minQty: 0 }), /minQty/)
  await deleteCondition(cols, dated._id)
  assert.equal(await deleteCondition(cols, c._id), 1)
  assert.equal((await listConditions(cols)).length, 0)
})

test('wipe clears records, keeps settings and counters, stamps the time', async () => {
  await importProducts(cols, [{ sku: 'A1' }])
  await importPartners(cols, [{ id: 'P1' }])
  await getSettings(cols, 'Contoso ERP')
  await cols.counters.replaceOne({ _id: 'salesOrder' }, { _id: 'salesOrder', value: 1234 }, { upsert: true })
  const removed = await wipe(cols)
  assert.equal(removed.products, 1)
  assert.equal(removed.businessPartners, 1)
  assert.equal((await cols.counters.findOne({ _id: 'salesOrder' })).value, 1234)
  const settings = await getSettings(cols)
  assert.equal(settings.displayName, 'Contoso ERP')
  assert.ok(settings.lastWipeAt)
})

test('wipe removes return orders and payments: a Reset starts with nothing returned or paid, and keeps the setup', async () => {
  const { WIPED } = require('../lib/admin')
  assert.ok(WIPED.includes('returnOrders'))
  assert.ok(WIPED.includes('payments'))
  await cols.payments.replaceOne({ _id: '7000000001' }, { _id: '7000000001', number: '7000000001', amount: 1 }, { upsert: true })
  await stamp(cols, { salesOrganizations: [{ code: '1000', name: 'Home', currency: 'USD', websiteCode: null }] })
  assert.equal((await wipe(cols)).payments, 1)
  assert.equal(await cols.payments.countDocuments({}), 0)
  assert.equal((await getSettings(cols)).salesOrganizations.length, 1, 'settings survive a wipe, the setup with them')
})

test('a wipe forgets the warehouses, and the next stock that arrives teaches them again', async () => {
  // Whatever can be done can be undone: a test move of stock to another ERP's warehouse
  // must not leave that warehouse belonging to this ERP for good (AB-96).
  await importProducts(cols, [{ sku: 'A1', warehouses: [{ code: 'east', name: 'East', quantity: 1 }] }])
  assert.deepEqual(Object.keys((await getSettings(cols)).warehouses), ['east'])

  await wipe(cols)
  assert.deepEqual((await getSettings(cols)).warehouses, {})

  await importProducts(cols, [{ sku: 'A1', warehouses: [{ code: 'west', name: 'West', quantity: 2 }] }])
  assert.deepEqual((await getSettings(cols)).warehouses, { west: { name: 'West' } })
})

test('wipe keeps the last import time', async () => {
  await importProducts(cols, [{ sku: 'A1' }])
  await stamp(cols, { lastImportAt: '2026-09-17T18:33:23.836Z' })

  await wipe(cols)

  // The ERP was filled; blanking this read as "never" beside the wipe time.
  assert.equal((await getSettings(cols)).lastImportAt, '2026-09-17T18:33:23.836Z')
})

test('the display name defaults from the deploy input, then from Acme', async () => {
  assert.equal((await getSettings(cols, 'Northwind ERP')).displayName, 'Northwind ERP')
  assert.equal((await getSettings(memoryCollections())).displayName, 'Acme ERP')
})

test('the name is the one the ERP was added with, and cannot be changed on screen', async () => {
  // Fixed at creation (owner, 2026-09-25): a different name means removing the ERP and adding it again.
  await getSettings(cols, 'First ERP')
  await assert.rejects(updateSettings(cols, { displayName: 'Mine' }), /cannot be changed/)
  assert.equal((await getSettings(cols, 'First ERP')).displayName, 'First ERP')
})

test('a record from before the name was fixed drops the on-screen rename flag', async () => {
  await cols.settings.replaceOne({ _id: 'erp' }, { _id: 'erp', displayName: 'Mine', displayNameEdited: true }, { upsert: true })
  const settings = await getSettings(cols, 'Northwind ERP')
  assert.equal(settings.displayName, 'Northwind ERP')
  assert.equal('displayNameEdited' in settings, false)
  assert.equal('displayNameEdited' in (await cols.settings.findOne({ _id: 'erp' })), false)
})

test('an ERP that has never been dressed reads back the default appearance', async () => {
  // There is always something to draw: a name (Acme ERP when the deploy named none)
  // and a logo. The shell bar never has to decide whether to render itself.
  const settings = await getSettings(cols)
  assert.deepEqual(settings.appearance, DEFAULT_APPEARANCE)
})

test('appearance is saved, and saving one part leaves the others alone', async () => {
  await updateSettings(cols, { appearance: { palette: 'plum' } })
  assert.equal((await getSettings(cols)).appearance.palette, 'plum')
  await updateSettings(cols, { appearance: { nav: 'top' } })
  const after = (await getSettings(cols)).appearance
  assert.equal(after.nav, 'top')
  assert.equal(after.palette, 'plum', 'the colour did not move when the menu did')
})

test('a theme id saves the three values it stands for, and not itself', async () => {
  await updateSettings(cols, { appearance: { theme: 'granite' } })
  const { appearance } = await getSettings(cols)
  assert.deepEqual(appearance, { palette: 'slate', logo: 'layers', nav: 'rail' })
  assert.equal(appearance.theme, undefined)
})

test('saving the appearance leaves the name alone', async () => {
  await getSettings(cols, 'Contoso ERP')
  const saved = await updateSettings(cols, { appearance: { logo: 'orbit' } })
  assert.equal(saved.displayName, 'Contoso ERP')
  assert.equal(saved.appearance.logo, 'orbit')
})

test('a wipe keeps the appearance — it is how the ERP is dressed, not a record', async () => {
  await updateSettings(cols, { appearance: { theme: 'meridian' } })
  await wipe(cols)
  assert.equal((await getSettings(cols)).appearance.palette, 'indigo')
})

test('an appearance stored before a palette was renamed is repaired on read', async () => {
  await cols.settings.replaceOne(
    { _id: 'erp' },
    { _id: 'erp', displayName: 'Old ERP', appearance: { palette: 'chartreuse', logo: 'sigil', nav: 'sideways' } },
    { upsert: true }
  )
  assert.deepEqual((await getSettings(cols)).appearance, DEFAULT_APPEARANCE)
})

test('stock is per warehouse: each edit goes to its own source, and the total adds up', async () => {
  await importProducts(cols, [{
    sku: 'T1',
    name: 'Tote',
    listPrice: 189,
    warehouses: [
      { code: 'default', name: 'Default Source', quantity: 120 },
      { code: 'austin_dc', name: 'Austin DC', quantity: 25 },
      { code: 'denver_dc', name: 'Denver DC', quantity: 3 }
    ]
  }])
  const edited = await patchProduct(cols, 'T1', { warehouses: [{ code: 'austin_dc', quantity: 20 }, { code: 'denver_dc', quantity: 0 }, { code: 'default', quantity: 120 }] })
  assert.equal(edited.stock, 140)
  assert.deepEqual(edited.warehouses.map((w) => [w.code, w.name, w.quantity]), [['default', 'Default Source', 120], ['austin_dc', 'Austin DC', 20], ['denver_dc', 'Denver DC', 0]])
  // Only the changed plants, one event each.
  assert.deepEqual((await pending(cols)).map((e) => [e.type, e.data]), [
    ['ProductStock.Changed', { Product: 'T1', Plant: 'austin_dc', Quantity: 20, PrevQuantity: 25 }],
    ['ProductStock.Changed', { Product: 'T1', Plant: 'denver_dc', Quantity: 0, PrevQuantity: 3 }]
  ])
})

test('a name and price edit raises one Product.Changed carrying the whole product and the fields that changed (AB-60)', async () => {
  await importProducts(cols, [{ sku: 'T1', name: 'Tote', listPrice: 189, warehouses: [] }])
  const edited = await patchProduct(cols, 'T1', { name: '  Aurora Tote ', listPrice: 199 })
  assert.equal(edited.name, 'Aurora Tote')
  const entries = await pending(cols)
  assert.equal(entries.length, 1)
  // Contract version 22: what the fields were before the edit.
  assert.deepEqual(entries[0].data, { Product: 'T1', ProductName: 'Aurora Tote', ProductType: 'simple', ParentProduct: null, BaseUnit: 'EA', ListPrice: 199, SalesStatus: 'sellable', ChangedFields: ['ProductName', 'ListPrice'], PrevProductName: 'Tote', PrevListPrice: 189, PrevSalesStatus: 'sellable' })
  // A name alone is not a price change: the price is the same before and after.
  await patchProduct(cols, 'T1', { name: 'Aurora Tote II' })
  const nameOnly = (await pending(cols))[1].data
  assert.deepEqual(nameOnly.ChangedFields, ['ProductName'])
  assert.equal(nameOnly.PrevProductName, 'Aurora Tote')
  assert.equal(nameOnly.PrevListPrice, nameOnly.ListPrice)
})

test('the SKU, a single stock number, an unknown warehouse, an empty name and unknown fields are refused', async () => {
  await importProducts(cols, [{ sku: 'T1', name: 'Tote', warehouses: [{ code: 'default', quantity: 1 }] }])
  await assert.rejects(patchProduct(cols, 'T1', { sku: 'T2' }), (e) => e.statusCode === 400 && /cannot be changed here/.test(e.message))
  await assert.rejects(patchProduct(cols, 'T1', { stock: 5 }), (e) => e.statusCode === 400 && /per warehouse/.test(e.message))
  await assert.rejects(patchProduct(cols, 'T1', { warehouses: [{ code: 'nowhere', quantity: 1 }] }), (e) => e.statusCode === 400 && /nowhere/.test(e.message))
  await assert.rejects(patchProduct(cols, 'T1', { name: '   ' }), { statusCode: 400 })
  await assert.rejects(patchProduct(cols, 'T1', { plant: '2000' }), { statusCode: 400 })
  assert.equal((await pending(cols)).length, 0)
})

test('a product stored before warehouses reads as the default source, and saves in the new shape', async () => {
  await cols.products.replaceOne({ _id: 'OLD' }, { _id: 'OLD', sku: 'OLD', name: 'Old', plant: '1000', listPrice: 5, stock: 7 }, { upsert: true })
  const [product] = await listProducts(cols)
  assert.deepEqual(product.warehouses, [{ code: 'default', name: 'Default Source', quantity: 7 }])
  assert.equal(product.stock, 7)
  assert.equal('plant' in product, false)
  await patchProduct(cols, 'OLD', { warehouses: [{ code: 'default', quantity: 8 }] })
  const raw = await cols.products.findOne({ _id: 'OLD' })
  assert.equal('stock' in raw, false)
  assert.equal('plant' in raw, false)
  assert.equal(raw.warehouses[0].quantity, 8)
})

test('an import with a malformed warehouse is refused', async () => {
  await assert.rejects(importProducts(cols, [{ sku: 'X', warehouses: [{ quantity: 1 }] }]), { statusCode: 400 })
  await assert.rejects(importProducts(cols, [{ sku: 'X', warehouses: [{ code: 'default', quantity: -2 }] }]), { statusCode: 400 })
})

async function importOrchard () {
  await importProducts(cols, [
    { sku: 'Orchard2', name: 'Orchard 2', type: 'configurable', listPrice: 0, warehouses: [] },
    { sku: 'Orchard2-Silver-128GB', name: 'Orchard 2-Silver-128GB', type: 'simple', parentSku: 'Orchard2', variantAttributes: [{ label: 'Color', value: 'Silver' }, { label: 'Memory', value: '128GB' }], listPrice: 799.99, warehouses: [{ code: 'default', name: 'Default Source', quantity: 10 }] },
    { sku: 'Orchard2-Black-1TB', name: 'Orchard 2-Black-1TB', type: 'simple', parentSku: 'Orchard2', variantAttributes: [{ label: 'Color', value: 'Black' }, { label: 'Memory', value: '1TB' }], listPrice: 1099, warehouses: [{ code: 'default', name: 'Default Source', quantity: 0 }] },
    { sku: 'Case', name: 'Case', listPrice: 20, warehouses: [{ code: 'default', name: 'Default Source', quantity: 5 }] }
  ])
}

test('a configurable parent lists with its variants\' total stock, count and price range', async () => {
  await importOrchard()
  const rows = await listProducts(cols)
  const parent = rows.find((r) => r.sku === 'Orchard2')
  assert.deepEqual(
    { type: parent.type, stock: parent.stock, variantCount: parent.variantCount, priceRange: parent.priceRange, warehouses: parent.warehouses },
    { type: 'configurable', stock: 10, variantCount: 2, priceRange: { min: 799.99, max: 1099 }, warehouses: [] }
  )
  const standalone = rows.find((r) => r.sku === 'Case')
  assert.equal(standalone.type, 'simple')
  assert.equal(standalone.parentSku, undefined)
})

test('a parent\'s page carries its variants, and a variant\'s page names its parent and values', async () => {
  await importOrchard()
  const parent = await getProduct(cols, 'Orchard2')
  assert.deepEqual(parent.variants.map((v) => v.sku), ['Orchard2-Black-1TB', 'Orchard2-Silver-128GB'])
  const variant = await getProduct(cols, 'Orchard2-Silver-128GB')
  assert.deepEqual(variant.parent, { sku: 'Orchard2', name: 'Orchard 2' })
  assert.deepEqual(variant.variantAttributes, [{ label: 'Color', value: 'Silver' }, { label: 'Memory', value: '128GB' }])
})

test('a parent takes a name but not a price or stock; a variant takes all three', async () => {
  await importOrchard()
  await assert.rejects(patchProduct(cols, 'Orchard2', { listPrice: 5 }), (e) => e.statusCode === 400 && /belong to its variants/.test(e.message))
  await assert.rejects(patchProduct(cols, 'Orchard2', { warehouses: [] }), { statusCode: 400 })
  const renamed = await patchProduct(cols, 'Orchard2', { name: 'Orchard Two' })
  assert.equal(renamed.name, 'Orchard Two')
  const variant = await patchProduct(cols, 'Orchard2-Black-1TB', { listPrice: 999, warehouses: [{ code: 'default', quantity: 4 }] })
  assert.equal(variant.stock, 4)
  assert.equal((await getProduct(cols, 'Orchard2')).stock, 14)
})

test('an unknown product type is refused', async () => {
  await assert.rejects(importProducts(cols, [{ sku: 'K', type: 'bundle' }]), { statusCode: 400 })
})

test('the ERP has no product delete (contract version 17): DELETE products/:sku is no route, and the product stays', async () => {
  const { importProducts, getProduct } = require('../lib/products')
  const { invoke } = require('./helpers/memory-db')
  const products = require('../actions/products')
  await importProducts(cols, [{ sku: 'LONE', name: 'Belt', listPrice: 5 }])
  const res = await invoke(products, cols, { method: 'DELETE', path: '/LONE', body: { origin: { system: 'Adobe Commerce', document: 'product LONE' } } })
  assert.equal(res.statusCode, 404)
  assert.equal((await getProduct(cols, 'LONE')).name, 'Belt')
  assert.equal(require('../lib/products').deleteProduct, undefined)
  const { recent } = require('../lib/events')
  assert.deepEqual(await recent(cols), [])
})

test('a product is sellable until blocked for sales; the block is the ERP\'s own, is announced as a Product.Changed like any edit, and survives an import', async () => {
  await importProducts(cols, [{ sku: 'A1', name: 'Trouser', listPrice: 10, warehouses: [{ code: 'default', name: 'Default Source', quantity: 5 }] }])
  assert.equal((await getProduct(cols, 'A1')).salesStatus, 'sellable')
  const blocked = await patchProduct(cols, 'A1', { salesStatus: 'blocked' })
  assert.equal(blocked.salesStatus, 'blocked')
  // Version 16: any product edit is a Product.Changed naming its fields; a subscriber decides
  // what it carries (the web shop integration carries a sales status nowhere).
  assert.deepEqual((await pending(cols)).map((e) => e.data.ChangedFields), [['SalesStatus']])
  await importProducts(cols, [{ sku: 'A1', name: 'Trouser', listPrice: 12, stock: 7 }])
  assert.equal((await getProduct(cols, 'A1')).salesStatus, 'blocked')
  assert.equal((await getProduct(cols, 'A1')).listPrice, 12)
  await assert.rejects(patchProduct(cols, 'A1', { salesStatus: 'maybe' }), /salesStatus must be sellable, blocked or discontinued/)
  const back = await patchProduct(cols, 'A1', { salesStatus: 'sellable' })
  assert.equal(back.salesStatus, 'sellable')
})

test('a product this ERP no longer carries is discontinued (version 20): the record stays, an import never resets it, and it is announced like any edit', async () => {
  await importProducts(cols, [{ sku: 'A1', name: 'Trouser', listPrice: 10, warehouses: [{ code: 'default', name: 'Default Source', quantity: 5 }] }])
  const gone = await patchProduct(cols, 'A1', { salesStatus: 'discontinued' })
  assert.equal(gone.salesStatus, 'discontinued')
  assert.deepEqual((await pending(cols)).map((e) => e.data.ChangedFields), [['SalesStatus']])
  await importProducts(cols, [{ sku: 'A1', name: 'Trouser', listPrice: 12, stock: 7 }])
  assert.equal((await getProduct(cols, 'A1')).salesStatus, 'discontinued')
  assert.equal((await getProduct(cols, 'A1')).listPrice, 12)
  // Setting it discontinued again changes nothing and announces nothing.
  await patchProduct(cols, 'A1', { salesStatus: 'discontinued' })
  assert.equal((await pending(cols)).length, 1)
})

test('a configurable parent has no sales status of its own; its variants do', async () => {
  await importProducts(cols, [{ sku: 'P', name: 'Coat', type: 'configurable' }, { sku: 'P-S', name: 'Coat S', parentSku: 'P', listPrice: 1, warehouses: [] }])
  await assert.rejects(patchProduct(cols, 'P', { salesStatus: 'blocked' }), /belong to its variants/)
  assert.equal((await patchProduct(cols, 'P-S', { salesStatus: 'blocked' })).salesStatus, 'blocked')
})
