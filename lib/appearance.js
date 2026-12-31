const TOKENS = [
  '--accent', '--accent-hover', '--accent-down', '--accent-tint',
  '--accent-edge', '--accent-ink', '--shell', '--shell-ink'
]

const palette = (label, [accent, hover, down, tint, edge, ink, shell, shellInk]) => ({
  label,
  tokens: {
    '--accent': accent,
    '--accent-hover': hover,
    '--accent-down': down,
    '--accent-tint': tint,
    '--accent-edge': edge,
    '--accent-ink': ink,
    '--shell': shell,
    '--shell-ink': shellInk
  }
})

const PALETTES = {
  teal: palette('Teal', ['#0f6b68', '#0c5754', '#094543', '#e4f1f0', '#9ecdca', '#0a4b49', '#0b4341', '#eaf3f2']),
  indigo: palette('Indigo', ['#3a4da8', '#2f3f8c', '#263372', '#eaecf8', '#b3bce6', '#2a3878', '#232f66', '#eceff9']),
  slate: palette('Slate', ['#47535f', '#3a444e', '#2e363e', '#eceef0', '#b9c1c8', '#39434d', '#2b3238', '#eef0f2']),
  bronze: palette('Bronze', ['#8a5a1f', '#6f4818', '#5a3a13', '#f7efe3', '#ddc19a', '#6b4517', '#4a3113', '#f4ece1']),
  plum: palette('Plum', ['#7a3a6b', '#632f57', '#4f2646', '#f5eaf2', '#d6b3cc', '#5e2c53', '#452038', '#f3e8f0'])
}

const LOGOS = ['monogram', 'cube', 'orbit', 'layers']

const NAV_POSITIONS = ['rail', 'top']

const THEMES = {
  harbour: { label: 'Harbour', palette: 'teal', logo: 'cube', nav: 'rail' },
  meridian: { label: 'Meridian', palette: 'indigo', logo: 'orbit', nav: 'top' },
  granite: { label: 'Granite', palette: 'slate', logo: 'layers', nav: 'rail' },
  foundry: { label: 'Foundry', palette: 'bronze', logo: 'monogram', nav: 'top' }
}

const DEFAULT_APPEARANCE = { palette: 'teal', logo: 'cube', nav: 'rail' }

const FIELDS = {
  palette: (v) => Object.prototype.hasOwnProperty.call(PALETTES, v),
  logo: (v) => LOGOS.includes(v),
  nav: (v) => NAV_POSITIONS.includes(v)
}

function themeForErpId (erpId) {
  const id = String(erpId ?? '')
  if (!id) return undefined
  const ids = Object.keys(THEMES)
  const number = /-(\d+)$/u.exec(id)
  if (number) return ids[(Number(number[1]) - 1) % ids.length]
  const hash = [...id].reduce((h, char) => ((h * 33) ^ char.charCodeAt(0)) >>> 0, 5381)
  return ids[hash % ids.length]
}

function normalizeAppearance (patch, current) {
  const asked = patch || {}
  const preset = THEMES[asked.theme]
  const next = {}
  for (const [field, isKnown] of Object.entries(FIELDS)) {
    const candidates = [asked[field], preset && preset[field], current && current[field], DEFAULT_APPEARANCE[field]]
    next[field] = candidates.find(isKnown)
  }
  return next
}

module.exports = { TOKENS, PALETTES, LOGOS, NAV_POSITIONS, THEMES, DEFAULT_APPEARANCE, normalizeAppearance, themeForErpId }
