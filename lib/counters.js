const { badRequest } = require('./errors')

const STARTS = Object.freeze({ salesOrder: 1000, shipment: 8000000001, invoice: 9000000001, contract: 4000000001, creditMemo: 9500000001, returnOrder: 6000000001, payment: 7000000001 })

function stored (counter) {
  const { value } = counter
  if (typeof value === 'string' && value.length > 10) {
    return Number(value.slice(0, 10)) + (value.length - 10)
  }
  return Number(value)
}

async function next (cols, name, start = 1000) {
  const current = await cols.counters.findOne({ _id: name })
  const value = current ? stored(current) + 1 : start
  await cols.counters.replaceOne({ _id: name }, { _id: name, value }, { upsert: true })
  return value
}

const SERIES_NAMES = Object.freeze({ salesOrder: 'sales order', shipment: 'shipment', invoice: 'invoice', contract: 'price list', creditMemo: 'credit memo', returnOrder: 'return order', payment: 'payment' })

const LAST = 9999999999

const ENDS = Object.freeze(Object.fromEntries(Object.entries(STARTS).map(([name, start]) => {
  const above = Object.values(STARTS).filter((s) => s > start)
  return [name, above.length ? Math.min(...above) - 1 : LAST]
})))

async function nextOf (cols, name) {
  const current = await cols.counters.findOne({ _id: name })
  return current ? stored(current) + 1 : STARTS[name]
}

function formatDocumentNumber (value) {
  return String(value).padStart(10, '0')
}

async function peek (cols) {
  const out = {}
  for (const name of Object.keys(STARTS)) {
    // eslint-disable-next-line no-await-in-loop -- one read per range, in order
    out[name] = formatDocumentNumber(await nextOf(cols, name))
  }
  return out
}

async function numberSeries (cols) {
  const next = await peek(cols)
  return Object.keys(STARTS).map((type) => ({ type, starting: formatDocumentNumber(STARTS[type]), next: next[type], ending: formatDocumentNumber(ENDS[type]) }))
}

async function checkNext (cols, type, value) {
  if (!SERIES_NAMES[type]) throw badRequest(`${type} is not a number series of this ERP.`)
  const wanted = Number(typeof value === 'string' ? value.trim() : value)
  const name = SERIES_NAMES[type]
  if (!Number.isInteger(wanted) || wanted < 1) throw badRequest(`The next ${name} number must be a whole number.`)
  const now = await nextOf(cols, type)
  if (wanted < now) {
    throw badRequest(`A number series never goes back: the next ${name} number is ${formatDocumentNumber(now)}. Enter ${formatDocumentNumber(now)} or higher.`)
  }
  if (wanted > ENDS[type]) throw badRequest(`${name[0].toUpperCase()}${name.slice(1)} numbers end at ${formatDocumentNumber(ENDS[type])}.`)
  return wanted
}

async function setNext (cols, type, wanted) {
  if (wanted === await nextOf(cols, type)) return
  await cols.counters.replaceOne({ _id: type }, { _id: type, value: wanted - 1 }, { upsert: true })
}

module.exports = { STARTS, ENDS, SERIES_NAMES, next, peek, numberSeries, checkNext, setNext, formatDocumentNumber }
