const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function ago (ms) {
  if (ms < MINUTE) return 'just now'
  if (ms < HOUR) {
    const minutes = Math.floor(ms / MINUTE)
    return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  }
  const hours = Math.floor(ms / HOUR)
  return `${hours} hour${hours === 1 ? '' : 's'} ago`
}

export function formatStamp (iso, options = {}) {
  if (!iso) return 'never'
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return 'never'
  const { now = Date.now(), locale = undefined, timeZone = undefined } = options
  const age = now - at
  if (age >= 0 && age < DAY) return ago(age)
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone
  }).format(new Date(at))
}

export function formatDate (iso, options = {}) {
  if (!iso) return '—'
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return '—'
  const { locale = undefined, timeZone = undefined } = options
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone
  }).format(new Date(at))
}
