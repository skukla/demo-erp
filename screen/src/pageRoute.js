export function pageFromHash (hash, keys) {
  return routeFromHash(hash, keys).page
}

export function routeFromHash (hash, keys) {
  const asked = String(hash || '').replace(/^#/, '')
  const at = asked.indexOf('?')
  const page = at >= 0 ? asked.slice(0, at) : asked
  if (!keys.includes(page)) return { page: null, query: {} }
  const query = at >= 0 ? Object.fromEntries(new URLSearchParams(asked.slice(at + 1))) : {}
  return { page, query }
}

export function hashFor (page, query = {}) {
  const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''))
  const text = params.toString()
  return text ? `${page}?${text}` : page
}
