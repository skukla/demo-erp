import React from 'react'
import { Flex, Text } from '@adobe/react-spectrum'

export default function Field ({ label, help, children }) {
  return (
    <Flex direction='column' gap='size-25' alignItems='start'>
      <Text UNSAFE_className='erp-field-label'>{label}</Text>
      {typeof children === 'string' || typeof children === 'number'
        ? <Text>{children}</Text>
        : (children || <Text>—</Text>)}
      {help && <Text UNSAFE_className='erp-subtle'>{help}</Text>}
    </Flex>
  )
}
