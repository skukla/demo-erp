const { run } = require('../../lib/action')
const { ok } = require('../../lib/http')
const { COLLECTIONS } = require('../../lib/db')
const { pending } = require('../../lib/events')
const { workList } = require('../../lib/work')
const { describeStructure } = require('../../lib/structure')
const { peek } = require('../../lib/counters')
const { maintenanceOf } = require('../../lib/maintenance')

async function handler ({ cols, settings }) {
  const counts = {}
  for (const name of COLLECTIONS) {
    if (name === 'settings' || name === 'counters') continue
    counts[name] = await cols[name].countDocuments({})
  }
  const eventsPending = (await pending(cols)).length
  const work = await workList(cols)
  const structure = await describeStructure(cols)
  const numbering = await peek(cols)
  const currency = structure.companyCode.currency || null
  return ok({ ok: true, displayName: settings.displayName, maintenance: maintenanceOf(settings), appearance: settings.appearance, eventsPending, lastImportAt: settings.lastImportAt, lastWipeAt: settings.lastWipeAt, counts, work, structure, numbering, currency })
}

exports.handler = handler
exports.openInMaintenance = true
exports.main = (params) => run(params, handler, { openInMaintenance: true })
