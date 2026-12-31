/*
 * Runtime web-action request and response helpers.
 *
 * Adapted from a colleague's ERP mock app (Apache-2.0), see NOTICE: the body parser with its
 * base64 fallback and the scrubbing of Runtime's own keys are from there.
 */

const PLUMBING = new Set(['LOG_LEVEL', 'ERP_ID', 'ERP_DISPLAY_NAME', 'ERP_SCREEN_KEY', 'EVENTS_WEBHOOK_URL',
  'EVENTS_AUTH_CLIENT_ID', 'EVENTS_AUTH_CLIENT_SECRET', 'EVENTS_AUTH_ORG_ID', 'EVENTS_AUTH_SCOPES', '__ims_oauth_s2s', '__ims_env'])

function body (params) {
  if (params && typeof params.__ow_body === 'string' && params.__ow_body.length) {
    try {
      return JSON.parse(params.__ow_body)
    } catch (e) {
      try {
        return JSON.parse(Buffer.from(params.__ow_body, 'base64').toString('utf-8'))
      } catch (e2) {
        return {}
      }
    }
  }
  const out = {}
  for (const key of Object.keys(params || {})) {
    if (key.startsWith('__ow_') || key.startsWith('__ims_') || PLUMBING.has(key)) continue
    out[key] = params[key]
  }
  return out
}

function segments (params) {
  const path = (params && params.__ow_path) || ''
  return path.split('/').filter(Boolean)
}

function method (params) {
  return String((params && params.__ow_method) || 'get').toUpperCase()
}

function query (params) {
  if (params && typeof params.__ow_query === 'string' && params.__ow_query.length) {
    return Object.fromEntries(new URLSearchParams(params.__ow_query))
  }
  return body(params)
}

function ok (data, statusCode = 200) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: data }
}

function fail (statusCode, code, message, extra = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: { status: 'ERROR', errorCode: code, errorMessage: message, ...extra }
  }
}

function missing (obj, required) {
  return required.filter((f) => {
    const v = obj ? obj[f] : undefined
    return v === undefined || v === null || v === ''
  })
}

module.exports = { body, segments, method, query, ok, fail, missing }
