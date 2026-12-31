const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { notFound } = require('../../lib/errors')
const { createReturn, listReturns, getReturn, receiveReturn, creditReturn } = require('../../lib/returns')
const { listPartners } = require('../../lib/partners')

async function listRows (cols) {
  const [rows, partners] = await Promise.all([listReturns(cols), listPartners(cols)])
  const names = new Map(partners.map((p) => [p.id, p.name]))
  return rows.map((r) => ({ ...r, partnerName: names.get(r.partnerId) || null }))
}

async function handler ({ cols, method, segments, body, params }) {
  const [number, verb] = segments
  if (method === 'GET' && !number) return ok({ items: await listRows(cols) })
  if (method === 'GET' && !verb) {
    const found = await getReturn(cols, number)
    if (!found) throw notFound(`Return order ${number}`)
    return ok(found)
  }
  if (method === 'POST' && !number) {
    const { returnOrder, created } = await createReturn(cols, body || {})
    return ok(returnOrder, created ? 201 : 200)
  }
  if (method === 'POST' && verb === 'receive' && segments.length === 2) return ok(await receiveReturn(cols, number, params))
  if (method === 'POST' && verb === 'credit-memo' && segments.length === 2) return ok(await creditReturn(cols, number, params), 201)
  return undefined
}

exports.handler = handler
exports.main = (params) => run(params, handler)
