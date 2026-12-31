import { ToastQueue } from '@adobe/react-spectrum'

const TOAST_TIMEOUT_MS = 5000

export function toastSaved (message) {
  ToastQueue.positive(message, { timeout: TOAST_TIMEOUT_MS })
}

export function toastFailed (message) {
  ToastQueue.negative(message)
}
