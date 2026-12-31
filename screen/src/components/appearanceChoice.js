import { normalizeAppearance, THEMES } from '../design/palette.js'

export const NOTHING_PICKED = Object.freeze({})

export function withTheme (theme) {
  return { theme, palette: THEMES[theme].palette }
}

export function withPart (choice, field, value) {
  return { ...choice, [field]: value }
}

export function lookOf (choice, saved) {
  return normalizeAppearance(choice, saved)
}
