let fallback = 'USD'

export function setDefaultCurrency (code) {
  if (typeof code === 'string' && code.trim()) fallback = code.trim().toUpperCase()
}

export function defaultCurrency () {
  return fallback
}

export function moneyOptions (currency) {
  return { style: 'currency', currency: currency || fallback, currencyDisplay: 'code' }
}

export function money (amount, currency) {
  const value = Number(amount)
  return new Intl.NumberFormat(undefined, moneyOptions(currency)).format(Number.isFinite(value) ? value : 0)
}
