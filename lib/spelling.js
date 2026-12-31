const RENAMED = {
  cancelled: 'canceled',
  'order.cancelled': 'order.canceled'
}

function current (value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(RENAMED, value) ? RENAMED[value] : value
}

function withCurrent (record, keys) {
  const next = { ...record }
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(next, key)) next[key] = current(next[key])
  }
  return next
}

module.exports = { current, withCurrent }
