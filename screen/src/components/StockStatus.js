import React from 'react'
import { StatusLight } from '@adobe/react-spectrum'
import { stockStatus } from '../../../lib/stock-status'

const TINTS = {
  in: ['positive', 'In stock'],
  low: ['notice', 'Low stock'],
  out: ['negative', 'Out of stock']
}

export default function StockStatus ({ available, quantity, salesStatus, prominent }) {
  const className = prominent ? 'erp-status-title' : undefined
  if (salesStatus === 'blocked') {
    return <StatusLight variant='negative' UNSAFE_className={className}>Blocked for sales</StatusLight>
  }
  if (salesStatus === 'discontinued') {
    return <StatusLight variant='neutral' UNSAFE_className={className}>Discontinued</StatusLight>
  }
  const [variant, text] = TINTS[stockStatus(available !== undefined ? available : quantity)]
  return <StatusLight variant={variant} UNSAFE_className={className}>{text}</StatusLight>
}
