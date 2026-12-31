const { Core } = require('@adobe/aio-sdk')
const libDb = require('@adobe/aio-lib-db')

const COLLECTIONS = ['products', 'businessPartners', 'pricingConditions', 'contracts', 'priceGroups', 'salesOrders', 'returnOrders', 'payments', 'events', 'settings', 'counters']

let clientPromise

function isNotFound (error) {
  return Boolean(error && /Document not found$/.test(String(error.message)))
}

function wrapCollection (raw) {
  return {
    async findOne (filter) {
      try {
        return await raw.findOne(filter)
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },
    find (filter, options = {}) {
      let cursor = raw.find(filter)
      if (options.sort) cursor = cursor.sort(options.sort)
      if (options.skip) cursor = cursor.skip(options.skip)
      if (options.limit) cursor = cursor.limit(options.limit)
      return cursor
    },
    countDocuments: (filter) => raw.countDocuments(filter),
    replaceOne: (filter, doc, options) => raw.replaceOne(filter, doc, options),
    deleteMany: (filter) => raw.deleteMany(filter)
  }
}

async function collections (params) {
  if (!clientPromise) {
    clientPromise = (async () => {
      const token = await Core.AuthClient.generateAccessToken(params)
      const db = await libDb.init({ token: token.access_token })
      return db.connect()
    })().catch((error) => {
      clientPromise = undefined
      throw error
    })
  }
  const client = await clientPromise
  return Object.fromEntries(COLLECTIONS.map((name) => [name, wrapCollection(client.collection(name))]))
}

async function findAll (collection, filter = {}, options = {}) {
  const limit = options.limit ?? 1000
  return collection.find(filter, { limit, sort: options.sort }).toArray()
}

module.exports = { COLLECTIONS, collections, findAll, wrapCollection, isNotFound }
