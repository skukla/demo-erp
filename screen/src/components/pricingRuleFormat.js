import { money } from '../money.js'

const RULES = {
  contractPrice: { code: 'CP01', label: 'Agreed price' },
  contractDiscount: { code: 'CD01', label: 'Customer discount' },
  maxDiscount: { code: 'MD01', label: 'Discount limit' }
}

export function ruleOf (kind) {
  return RULES[kind] || { code: '—', label: kind || 'Unknown' }
}

export function ruleText (kind) {
  const rule = ruleOf(kind)
  return rule.code === '—' ? rule.label : `${rule.label} · ${rule.code}`
}

export const customerText = (rule, names) => {
  if (!rule.partnerId) return 'All customers'
  const name = names && names.get(rule.partnerId)
  return name ? `${rule.partnerId} · ${name}` : rule.partnerId
}
export const productText = (rule) => rule.sku || 'All products'

export function amountText (rule) {
  if (rule.kind === 'contractPrice') return money(rule.price)
  return `${rule.percent}%`
}

const DAY = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }
const date = (iso) => new Date(`${iso}T00:00:00Z`)
const day = (iso) => new Intl.DateTimeFormat(undefined, DAY).format(date(iso))

export function validityText (rule) {
  if (rule.validFrom && rule.validTo) {
    return new Intl.DateTimeFormat(undefined, DAY).formatRange(date(rule.validFrom), date(rule.validTo))
  }
  if (rule.validFrom) return `from ${day(rule.validFrom)}`
  if (rule.validTo) return `until ${day(rule.validTo)}`
  return 'always'
}

export function statusOf (rule, today) {
  if (rule.validFrom && today < rule.validFrom) return { text: 'Scheduled', variant: 'info' }
  if (rule.validTo && today > rule.validTo) return { text: 'Expired', variant: 'neutral' }
  return { text: 'Active', variant: 'positive' }
}

export const todayIso = () => new Date().toISOString().slice(0, 10)
