const { importPriceGroups } = require('./price-groups')
const { seedPartnerPriceGroups } = require('./partners')
const { seedContracts } = require('./contracts')

async function seedPricing (cols, seed = {}) {
  const priceGroups = await importPriceGroups(cols, seed.priceGroups || [])
  const partnerGroups = await seedPartnerPriceGroups(cols, seed.partnerGroups || [])
  const contracts = await seedContracts(cols, seed.contracts || [])
  return { priceGroups: priceGroups.length, partnerGroups, contracts: contracts.length }
}

module.exports = { seedPricing }
