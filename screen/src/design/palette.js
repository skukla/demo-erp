import { PALETTES, TOKENS, LOGOS, NAV_POSITIONS, THEMES, DEFAULT_APPEARANCE, normalizeAppearance } from '../../../lib/appearance.js'

export function paletteTokens (id) {
  const found = PALETTES[id] || PALETTES[DEFAULT_APPEARANCE.palette]
  return found.tokens
}

export function applyPalette (id) {
  const tokens = paletteTokens(id)
  for (const name of TOKENS) {
    document.documentElement.style.setProperty(name, tokens[name])
  }
}

export { PALETTES, TOKENS, LOGOS, NAV_POSITIONS, THEMES, DEFAULT_APPEARANCE, normalizeAppearance }
