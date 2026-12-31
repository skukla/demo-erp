import React, { useState } from 'react'
import { ActionButton, DialogContainer, Item, Menu, MenuTrigger } from '@adobe/react-spectrum'
import User from '@spectrum-icons/workflow/User'
import AppearancePanel from './AppearancePanel'

export default function UserMenu ({ api, name, saved, onPreview, onChanged }) {
  const [open, setOpen] = useState(null)
  return (
    <>
      <MenuTrigger align='end'>
        <ActionButton isQuiet staticColor='white' aria-label='User menu' UNSAFE_className='erp-user-menu'>
          <User />
        </ActionButton>
        <Menu onAction={(key) => setOpen(String(key))}>
          <Item key='appearance'>Appearance</Item>
        </Menu>
      </MenuTrigger>
      <DialogContainer onDismiss={() => setOpen(null)}>
        {open === 'appearance' && (
          <AppearancePanel api={api} name={name} saved={saved} onPreview={onPreview} onChanged={onChanged} close={() => setOpen(null)} />
        )}
      </DialogContainer>
    </>
  )
}
