import { toastFailed, toastSaved } from './toast'

export async function saveInPlace ({ show, send, settle, undo, saved }) {
  show()
  try {
    settle(await send())
    toastSaved(saved)
  } catch (e) {
    undo()
    toastFailed(`Not saved: ${e.message}`)
  }
}

export function savingField (patch) {
  const [field] = Object.keys(patch)
  return field === 'warehouses' ? 'stock' : field
}
