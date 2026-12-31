import { money } from '../money.js'
import { validityText } from './pricingRuleFormat.js'

export function contractStatus (contract, today) {
  if (contract.status === 'draft') return { text: 'Draft', variant: 'neutral' }
  if (contract.status === 'inactive') return { text: 'Inactive', variant: 'notice' }
  if (contract.startingDate && today < contract.startingDate) return { text: 'Active · not yet started', variant: 'info' }
  if (contract.endingDate && today > contract.endingDate) return { text: 'Active · ended', variant: 'neutral' }
  return { text: 'Active', variant: 'positive' }
}

const LINE_KINDS = { price: 'Agreed price', discount: 'Line discount' }

export const lineKindText = (kind) => LINE_KINDS[kind] || kind

export const lineAmountText = (line) => (line.kind === 'price' ? money(line.price) : `${line.percent}%`)

export const termText = (contract) => validityText({ validFrom: contract.startingDate, validTo: contract.endingDate })

export function lineDatesText (line) {
  if (!line.startingDate && !line.endingDate) return 'As the list'
  return validityText({ validFrom: line.startingDate, validTo: line.endingDate })
}

export function appliesToText (contract, customerNames, groupNames) {
  if (contract.appliesTo === 'priceGroup') {
    const name = groupNames && groupNames.get(contract.priceGroup)
    return name ? `Price group ${contract.priceGroup} · ${name}` : `Price group ${contract.priceGroup}`
  }
  const name = customerNames && customerNames.get(contract.partnerId)
  return name ? `Customer ${contract.partnerId} · ${name}` : `Customer ${contract.partnerId}`
}