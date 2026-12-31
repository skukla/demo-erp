const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { notFound } = require('../../lib/errors')
const { createContract, getContract, listContracts, updateContract, activateContract, deactivateContract, resolvedFor, resolvedForAll } = require('../../lib/contracts')
const { listPriceGroups, savePriceGroup, deletePriceGroup } = require('../../lib/price-groups')
const { today } = require('../../lib/pricing')

const MOVES = { activate: activateContract, deactivate: deactivateContract }

function queryOf (params, key) {
  return typeof params?.[key] === 'string' && params[key].trim() ? params[key].trim() : null
}

async function inForce (cols, partnerId, timeZone) {
  const day = today(timeZone)
  if (partnerId) return { items: [{ partnerId, lines: await resolvedFor(cols, partnerId, day) }] }
  return { items: await resolvedForAll(cols, day) }
}

async function priceGroups ({ cols, method, segments, body }) {
  const code = segments[1]
  if (method === 'GET' && !code) return ok({ items: await listPriceGroups(cols) })
  if (method === 'POST' && !code) return ok(await savePriceGroup(cols, body), 201)
  if (method === 'DELETE' && code) return ok({ deleted: await deletePriceGroup(cols, code) })
}

const found = (contract, number) => {
  if (!contract) throw notFound(`Price list ${number}`)
  return ok(contract)
}

async function handler (ctx) {
  const { cols, method, segments, body, params } = ctx
  const [number, move] = segments
  if (number === 'price-groups') return priceGroups(ctx)
  if (method === 'GET' && !number) return ok({ items: await listContracts(cols, { partnerId: queryOf(params, 'partnerId'), priceGroup: queryOf(params, 'priceGroup') }) })
  if (method === 'GET' && number === 'in-force') return ok(await inForce(cols, queryOf(params, 'partnerId'), ctx.settings?.timeZone))
  if (method === 'GET' && !move) return found(await getContract(cols, number), number)
  if (method === 'POST' && !number) return ok(await createContract(cols, body), 201)
  if (method === 'PATCH' && number && !move) return found(await updateContract(cols, number, body, params), number)
  if (method === 'POST' && MOVES[move]) return found(await MOVES[move](cols, number, params), number)
}

exports.handler = handler
exports.main = (params) => run(params, handler)
