const { badRequest } = require('./errors')
const { SETTINGS_ID, getSettings } = require('./settings')

const DEFAULT_MINUTES = 30
const MAX_MINUTES = 24 * 60

function clockTime (iso, timeZone = 'UTC') {
  return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone, timeZoneName: 'short' }).format(new Date(iso))
}

function maintenanceOf (settings, now = new Date()) {
  const until = settings && settings.maintenanceUntil
  if (!until || Date.parse(until) <= now.getTime()) return null
  return { until, message: `${settings.displayName} is in maintenance until ${clockTime(until, settings.timeZone)}.` }
}

function minutesOf (value) {
  if (value === undefined) return DEFAULT_MINUTES
  if (!Number.isInteger(value) || value < 1 || value > MAX_MINUTES) {
    throw badRequest(`A maintenance window is 1 to ${MAX_MINUTES} minutes.`)
  }
  return value
}

async function writeUntil (cols, defaultName, until) {
  const current = await getSettings(cols, defaultName)
  const next = { ...current, maintenanceUntil: until }
  await cols.settings.replaceOne({ _id: SETTINGS_ID }, next, { upsert: true })
  return maintenanceOf(next)
}

function startMaintenance (cols, minutes, defaultName) {
  const until = new Date(Date.now() + minutesOf(minutes) * 60 * 1000).toISOString()
  return writeUntil(cols, defaultName, until)
}

function endMaintenance (cols, defaultName) {
  return writeUntil(cols, defaultName, null)
}

module.exports = { DEFAULT_MINUTES, MAX_MINUTES, maintenanceOf, startMaintenance, endMaintenance }
