const { serveScreen } = require('../../lib/screen')

const handlers = {
  health: require('../health'),
  settings: require('../settings'),
  admin: require('../admin'),
  products: require('../products'),
  partners: require('../partners'),
  pricing: require('../pricing'),
  contracts: require('../contracts'),
  orders: require('../orders'),
  shipments: require('../shipments'),
  invoices: require('../invoices'),
  returns: require('../returns'),
  'credit-memos': require('../credit-memos'),
  payments: require('../payments'),
  events: require('../events'),
  search: require('../search')
}

const assets = require('./assets.generated')

exports.handlers = handlers
exports.main = (params) => serveScreen(params, { assets, handlers })
