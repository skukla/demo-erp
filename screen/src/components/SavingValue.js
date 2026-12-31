import React from 'react'
import { ProgressCircle } from '@adobe/react-spectrum'

const ROW = { display: 'inline-flex', alignItems: 'center', gap: 8 }

export default function SavingValue ({ isSaving, children }) {
  if (!isSaving) return children
  return (
    <span style={ROW}>
      {children}
      <ProgressCircle size='S' isIndeterminate aria-label='Saving' />
    </span>
  )
}
