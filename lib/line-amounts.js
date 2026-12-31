const cents = (value) => Math.round(value * 100) / 100

const discountOf = (line) => Number(line && line.discount) || 0

const lineNet = (line) => cents((Number(line.qty) || 0) * (Number(line.price) || 0) - discountOf(line))

const netOfLines = (lines) => cents((lines || []).reduce((sum, l) => sum + lineNet(l), 0))

function discountShare (line, before, qty) {
  const whole = Number(line.qty) || 0
  if (!whole) return 0
  const upTo = (units) => cents((discountOf(line) * units) / whole)
  return cents(upTo(before + qty) - upTo(before))
}

module.exports = { cents, discountOf, lineNet, netOfLines, discountShare }
