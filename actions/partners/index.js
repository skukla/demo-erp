const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { notFound } = require('../../lib/errors')
const { listPartners, getPartner, patchPartner, describePartner, withCredit, creditStanding } = require('../../lib/partners')
const { assessCredit } = require('../../lib/credit')

async function handler ({ cols, method, segments, body, params }) {
  const id = segments[0] || null
  if (method === 'GET' && !id) return ok({ items: await withCredit(cols, await listPartners(cols)) })
  if (method === 'GET') {
    const partner = await getPartner(cols, id)
    if (!partner) throw notFound(`Customer ${id}`)
    return ok(await describePartner(cols, partner))
  }
  if (method === 'POST' && id && segments[1] === 'credit-check') {
    const partner = await getPartner(cols, id)
    if (!partner) throw notFound(`Customer ${id}`)
    return ok(assessCredit({ partner, ...await creditStanding(cols, partner), net: body && body.net, currency: (body && body.currency) || 'USD' }))
  }
  if ((method === 'PATCH' || method === 'POST') && id) {
    const partner = await patchPartner(cols, id, body, params)
    if (!partner) throw notFound(`Customer ${id}`)
    return ok(partner)
  }
}

exports.handler = handler
exports.main = (params) => run(params, handler)
