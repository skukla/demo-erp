import React from 'react'
import { ActionButton, Text } from '@adobe/react-spectrum'
import Edit from '@spectrum-icons/workflow/Edit'
import Checkmark from '@spectrum-icons/workflow/Checkmark'

export default function EditToggle ({ editing, onChange }) {
  return (
    <ActionButton onPress={() => onChange(!editing)}>
      {editing ? <Checkmark /> : <Edit />}
      <Text>{editing ? 'Done' : 'Edit'}</Text>
    </ActionButton>
  )
}
