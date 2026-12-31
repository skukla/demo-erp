const LOW_STOCK_THRESHOLD = 10

function stockStatus (available) {
  if (!(available > 0)) return 'out'
  return available < LOW_STOCK_THRESHOLD ? 'low' : 'in'
}

module.exports = { LOW_STOCK_THRESHOLD, stockStatus }
