const { badRequest } = require('./errors')

function textOf (value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' && typeof value !== 'number') throw badRequest('A setup field takes text.')
  const text = String(value).trim()
  return text || null
}

function requiredText (value, refusal) {
  const text = textOf(value)
  if (!text) throw badRequest(refusal)
  return text
}

function currencyOf (value) {
  const code = (textOf(value) || '').toUpperCase()
  if (!/^[A-Z]{3}$/.test(code)) throw badRequest('A currency is a three-letter code, such as USD.')
  return code
}

function shortCodeOf (value, refusal) {
  const code = (textOf(value) || '').toUpperCase()
  if (!/^[A-Z0-9]{1,4}$/.test(code)) throw badRequest(refusal)
  return code
}

module.exports = { textOf, requiredText, currencyOf, shortCodeOf }
