const { badRequest } = require('./errors')
const { getProduct, takeStock, DEFAULT_WAREHOUSE } = require('./products')

function sourceOf (named, warehouses, lenient) {
  const codes = warehouses.map((w) => w.code)
  if (named && (codes.includes(named) || !lenient)) return named
  return codes.includes(DEFAULT_WAREHOUSE.code) ? DEFAULT_WAREHOUSE.code : (codes[0] || null)
}

async function goodsMoves (cols, shipment, { lenient = false } = {}) {
  const moves = []
  for (const sku of new Set(shipment.lines.map((l) => l.sku))) {
    const product = await getProduct(cols, sku)
    if (!product || product.type === 'configurable') continue
    const lines = shipment.lines.filter((l) => l.sku === sku)
    const code = sourceOf(shipment.warehouse, product.warehouses, lenient)
    const held = product.warehouses.find((w) => w.code === code)
    moves.push({ sku, item: lines[0].item, unit: product.unit || 'EA', code, qty: lines.reduce((sum, l) => sum + l.qty, 0), onHand: held ? held.quantity : 0 })
  }
  return moves
}

const short = (move) => move.qty > move.onHand
const inWarehouse = (move) => (move.code ? ` in warehouse ${move.code}` : '')

function refuseIfShort (moves) {
  const move = moves.find(short)
  if (move) throw badRequest(`Item ${move.item}: ${move.onHand} ${move.unit} of ${move.sku} are on hand${inWarehouse(move)}; this shipment needs ${move.qty}.`)
}

async function issueGoods (cols, moves) {
  for (const move of moves) {
    if (move.code && move.onHand > 0) await takeStock(cols, move.sku, move.code, Math.min(move.qty, move.onHand))
  }
}

function shortfallNote (moves) {
  const missing = moves.filter(short).map((m) => `${m.sku} had ${m.onHand} ${m.unit}${m.code ? ` in ${m.code}` : ''}, ${m.qty - m.onHand} fewer than shipped`)
  return missing.length ? `. On hand was short: ${missing.join('; ')}.` : ''
}

module.exports = { goodsMoves, refuseIfShort, issueGoods, shortfallNote }
