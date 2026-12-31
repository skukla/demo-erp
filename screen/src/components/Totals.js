import React from 'react'
import { Flex, Text, View } from '@adobe/react-spectrum'
import { money } from '../money'

function Total ({ label, amount, currency, strong }) {
  return (
    <Flex justifyContent='space-between' gap='size-400'>
      <Text UNSAFE_className={strong ? undefined : 'erp-subtle'}>
        {strong ? <strong>{label}</strong> : label}
      </Text>
      <Text>{strong ? <strong>{money(amount, currency)}</strong> : money(amount, currency)}</Text>
    </Flex>
  )
}

export default function Totals ({ net, tax, total, currency, discount = 0, shipping = 0 }) {
  return (
    <View marginTop='size-300' marginStart='auto' width='size-3600'>
      <Flex direction='column' gap='size-100'>
        {discount > 0 && <Total label='Discount' amount={-discount} currency={currency} />}
        <Total label='Net amount' amount={net} currency={currency} />
        {shipping > 0 && <Total label='Shipping' amount={shipping} currency={currency} />}
        {tax !== 0 && <Total label='Tax' amount={tax} currency={currency} />}
        <Total label='Total' amount={total} currency={currency} strong />
      </Flex>
    </View>
  )
}
