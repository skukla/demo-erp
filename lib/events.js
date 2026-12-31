const { randomUUID } = require('crypto')
const { Core } = require('@adobe/aio-sdk')
const { findAll } = require('./db')
const { withCurrent } = require('./spelling')
const { reasonNow } = require('./legacy')

const DELIVER_TIMEOUT_MS = 5000
const MAX_ATTEMPTS = 10

const EVENT_TYPES = [
  'SalesOrder.Changed',
  'OutboundDelivery.GoodsIssueStatusChanged',
  'BillingDocument.Created',
  'CustomerReturn.Changed',
  'IncomingPayment.Posted',
  'Product.Changed',
  'ProductStock.Changed',
  'Customer.Changed',
  'PriceList.Changed'
]

const SPEC_VERSION = '1.0'
const DATA_CONTENT_TYPE = 'application/json'

function input (params, name) {
  const value = params && params[name]
  if (typeof value !== 'string' || !value.trim() || value === `$${name}`) return undefined
  return value
}

function webhookUrl (params) {
  const configured = input(params, 'EVENTS_WEBHOOK_URL')
  if (configured) return configured
  const ns = process.env.__OW_NAMESPACE
  return ns ? `https://${ns}.adobeio-static.net/api/v1/web/ingestion/webhook` : null
}

function publishingCredential (params) {
  const clientId = input(params, 'EVENTS_AUTH_CLIENT_ID')
  const clientSecret = input(params, 'EVENTS_AUTH_CLIENT_SECRET')
  const orgId = input(params, 'EVENTS_AUTH_ORG_ID')
  if (!clientId || !clientSecret || !orgId) return undefined
  return { clientId, clientSecret, orgId, scopes: scopesOf(input(params, 'EVENTS_AUTH_SCOPES')) }
}

function scopesOf (text) {
  try {
    const scopes = JSON.parse(text || '[]')
    return Array.isArray(scopes) ? scopes.map(String) : []
  } catch (e) {
    return []
  }
}

async function authHeaders (params, deps = {}) {
  const mint = deps.generateAccessToken || Core.AuthClient.generateAccessToken
  const publishing = publishingCredential(params)
  if (publishing) {
    const token = await mint(publishing, params.__ims_env)
    return {
      Authorization: `Bearer ${token.access_token}`,
      'Content-Type': 'application/json',
      'x-api-key': publishing.clientId,
      'x-gw-ims-org-id': publishing.orgId
    }
  }
  if (!params.__ims_oauth_s2s) return { 'Content-Type': 'application/json' }
  const token = await mint(params)
  const s2s = typeof params.__ims_oauth_s2s === 'string' ? JSON.parse(params.__ims_oauth_s2s) : (params.__ims_oauth_s2s || {})
  const headers = { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' }
  if (s2s.client_id) headers['x-api-key'] = s2s.client_id
  const org = s2s.ims_org_id || s2s.org_id || params.__ims_org_id
  if (org) headers['x-gw-ims-org-id'] = org
  return headers
}

const ERP_ID = /^[a-z][a-z0-9-]{0,62}$/

function sourceOf (params) {
  const id = params && typeof params.ERP_ID === 'string' ? params.ERP_ID : ''
  return ERP_ID.test(id) ? `/erp/${id}` : '/erp'
}

function envelope (entry, params) {
  return {
    specversion: SPEC_VERSION,
    id: entry._id,
    source: sourceOf(params),
    type: entry.type,
    time: entry.at,
    datacontenttype: DATA_CONTENT_TYPE,
    data: entry.data
  }
}

async function deliver (params, entry, deps = {}) {
  const url = webhookUrl(params)
  if (!url) return { delivered: false, error: 'no webhook address (no namespace)' }
  const doFetch = deps.fetch || fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DELIVER_TIMEOUT_MS)
  try {
    const headers = deps.headers || await authHeaders(params, deps)
    const res = await doFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(envelope(entry, params)),
      signal: controller.signal
    })
    if (!res.ok) return { delivered: false, status: res.status, error: (await res.text()).slice(0, 200) }
    return { delivered: true, status: res.status }
  } catch (e) {
    return { delivered: false, error: e.message }
  } finally {
    clearTimeout(timer)
  }
}

async function emit (cols, type, data, params, deps) {
  if (!EVENT_TYPES.includes(type)) throw new Error(`unknown event type ${type}`)
  const entry = { _id: randomUUID(), at: new Date().toISOString(), direction: 'out', type, data, delivered: false, failed: false, attempts: 0 }
  await cols.events.replaceOne({ _id: entry._id }, entry, { upsert: true })
  if (params) await attempt(cols, entry, params, deps)
  return entry
}

async function attempt (cols, entry, params, deps) {
  const result = await deliver(params, entry, deps)
  const attempts = (entry.attempts || 0) + 1
  const next = {
    ...entry,
    attempts,
    lastAttemptAt: new Date().toISOString(),
    delivered: result.delivered,
    deliveredAt: result.delivered ? new Date().toISOString() : (entry.deliveredAt || null),
    failed: !result.delivered && attempts >= MAX_ATTEMPTS,
    lastError: result.delivered ? null : (result.error || `HTTP ${result.status}`)
  }
  await cols.events.replaceOne({ _id: entry._id }, next, { upsert: true })
  return next
}

async function receive (cols, origin, summary, value = {}) {
  const { eventId, ...from } = origin
  const entry = { _id: randomUUID(), at: new Date().toISOString(), direction: 'in', origin: from, summary, value, ...(eventId ? { eventId } : {}) }
  await cols.events.replaceOne({ _id: entry._id }, entry, { upsert: true })
  return entry
}

function upgradeEntry (stored) {
  const entry = withCurrent(stored, ['kind'])
  const value = stored.value
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const words = withCurrent(value, ['status', 'reason'])
    entry.value = Object.prototype.hasOwnProperty.call(words, 'reason') ? { ...words, reason: reasonNow(words.reason) } : words
  }
  return entry
}

const deliverable = (entry) => typeof entry.type === 'string' && EVENT_TYPES.includes(entry.type)

async function readEntries (cols, filter, options) {
  return (await findAll(cols.events, filter, options)).map(upgradeEntry)
}

async function pending (cols, limit = 200) {
  const undelivered = await readEntries(cols, { delivered: false }, { limit, sort: { at: 1 } })
  return undelivered.filter((e) => !e.failed && deliverable(e))
}

async function failed (cols, limit = 200) {
  const undelivered = await readEntries(cols, { delivered: false }, { limit, sort: { at: 1 } })
  return undelivered.filter((e) => e.failed && deliverable(e))
}

async function requeueFailed (cols) {
  let count = 0
  for (const entry of await failed(cols)) {
    await cols.events.replaceOne({ _id: entry._id }, { ...entry, failed: false, attempts: 0, lastError: null }, { upsert: true })
    count += 1
  }
  return { requeued: count }
}

function recent (cols, limit = 100) {
  return readEntries(cols, {}, { limit, sort: { at: -1 } })
}

async function retryPending (cols, params, deps) {
  let delivered = 0
  let stillPending = 0
  for (const entry of await pending(cols)) {
    const next = await attempt(cols, entry, params, deps)
    if (next.delivered) delivered += 1
    else stillPending += 1
  }
  return { delivered, pending: stillPending }
}

module.exports = { EVENT_TYPES, MAX_ATTEMPTS, webhookUrl, authHeaders, sourceOf, envelope, deliver, emit, receive, pending, failed, recent, retryPending, requeueFailed }
