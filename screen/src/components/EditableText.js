import React, { useState } from 'react'
import { ActionButton, Text, TextField } from '@adobe/react-spectrum'
import SavingValue from './SavingValue'

const WRAPPING_BUTTON = { height: 'auto', minHeight: 32, paddingBlock: 4 }
const WRAPPING_LABEL = { whiteSpace: 'normal', overflow: 'visible', textAlign: 'start' }

export default function EditableText ({ value, onSave, label = 'Value', isSaving = false }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  if (!editing) {
    return (
      <SavingValue isSaving={isSaving}>
        <ActionButton isQuiet UNSAFE_style={WRAPPING_BUTTON} onPress={() => { setDraft(value); setEditing(true) }} aria-label={`Edit ${label.toLowerCase()}`}>
          <Text UNSAFE_style={WRAPPING_LABEL}>{value}</Text>
        </ActionButton>
      </SavingValue>
    )
  }
  function commit () {
    setEditing(false)
    const next = draft.trim()
    if (next && next !== value) onSave(next)
  }
  return (
    <TextField aria-label={label} value={draft} onChange={setDraft} width='100%'
      autoFocus onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }} />
  )
}
