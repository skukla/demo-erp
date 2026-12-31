import { useState } from 'react'
import { toastSaved } from './toast'

export function useDocumentAction (reload, onChanged) {
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  async function act (call, saved) {
    setBusy(true)
    try {
      await call()
      setError(null)
      await reload()
      if (saved) toastSaved(saved)
      if (onChanged) onChanged()
    } catch (e) {
      setError(e)
    }
    setBusy(false)
  }
  return { act, busy, error }
}
