import React, { useEffect, useState } from 'react'
import OrderDetail from './OrderDetail'
import ShipmentDetail from './ShipmentDetail'
import InvoiceDetail from './InvoiceDetail'
import CustomerDetail from './CustomerDetail'
import ProductDetail from './ProductDetail'
import ContractDetail from './ContractDetail'
import ReturnDetail from './ReturnDetail'
import CreditMemoDetail from './CreditMemoDetail'
import PaymentDetail from './PaymentDetail'

const VIEWS = { order: OrderDetail, shipment: ShipmentDetail, invoice: InvoiceDetail, return: ReturnDetail, creditMemo: CreditMemoDetail, payment: PaymentDetail, customer: CustomerDetail, product: ProductDetail, contract: ContractDetail }

export function labelOf (entry) {
  if (entry.kind === 'order') return `Sales Order ${entry.number}`
  if (entry.kind === 'shipment') return `Shipment ${entry.number}`
  if (entry.kind === 'invoice') return `Invoice ${entry.number}`
  if (entry.kind === 'return') return `Return Order ${entry.number}`
  if (entry.kind === 'creditMemo') return `Credit Memo ${entry.number}`
  if (entry.kind === 'payment') return `Payment ${entry.number}`
  if (entry.kind === 'product') return `Product ${entry.number}`
  if (entry.kind === 'contract') return `Price List ${entry.number}`
  return entry.title || `Customer ${entry.number}`
}

export function useTrail (listLabel) {
  const [trail, setTrail] = useState([])
  const top = trail.length > 0 ? trail[trail.length - 1] : null
  return {
    top,
    depth: trail.length,
    open: (kind, number, title) => setTrail((t) => [...t, { kind, number, title }]),
    back: () => setTrail((t) => t.slice(0, -1)),
    backLabel: trail.length > 1 ? labelOf(trail[trail.length - 2]) : listLabel
  }
}

export function useOpenFromQuery (trail, query, kind) {
  const number = query && query.open
  useEffect(() => {
    if (number) trail.open(kind, String(number))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

export function OpenDocument ({ trail, api, onChanged, onNavigate, onClose }) {
  const entry = trail.top
  const View = VIEWS[entry.kind]
  const onBack = () => { trail.back(); if (trail.depth === 1 && onClose) onClose() }
  if (entry.kind === 'product') {
    return (
      <View
        key={`product:${entry.number}`}
        api={api}
        sku={entry.number}
        backLabel={trail.backLabel}
        onBack={onBack}
        onOpen={(sku) => trail.open('product', sku)}
        onChanged={onChanged}
        onNavigate={onNavigate}
      />
    )
  }
  return (
    <View
      key={`${entry.kind}:${entry.number}`}
      api={api}
      number={entry.number}
      id={entry.number}
      backLabel={trail.backLabel}
      onBack={onBack}
      onOpen={trail.open}
      onChanged={onChanged}
      onNavigate={onNavigate}
    />
  )
}
