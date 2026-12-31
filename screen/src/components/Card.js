import React from 'react'
import { Divider, Heading } from '@adobe/react-spectrum'

export default function Card ({ title, actions, children }) {
  return (
    <div className='erp-card'>
      {title && (
        <>
          <div className='erp-card-header'>
            <Heading level={3} marginY={0}>{title}</Heading>
            {actions && <div className='erp-card-actions'>{actions}</div>}
          </div>
          <Divider size='S' marginBottom='size-200' />
        </>
      )}
      {children}
    </div>
  )
}
