import React from 'react'
import { Grid, StatusLight, Text } from '@adobe/react-spectrum'
import Card from './Card'
import Field from './Field'
import { formatDate } from '../formatStamp'
import { paidAtCheckoutText } from './paymentFormat'

const STATUS_TEXT = { created: 'Open', confirmed: 'Confirmed', shipped: 'Shipped', invoiced: 'Invoiced', canceled: 'Canceled' }
const LIGHT = { created: 'neutral', confirmed: 'info', shipped: 'notice', invoiced: 'positive', canceled: 'negative' }

export function statusText (status) {
  return STATUS_TEXT[status] || status
}

export function statusLight (status) {
  return LIGHT[status] || 'neutral'
}

const SHIPPING = { none: ['Not shipped', 'neutral'], partial: ['Partly shipped', 'notice'], full: ['Fully shipped', 'positive'] }
const BILLING = { none: ['Not invoiced', 'neutral'], invoiced: ['Invoiced', 'positive'], credited: ['Credited', 'notice'] }

export function shippingBadge (state) {
  return SHIPPING[state] || SHIPPING.none
}

export function billingBadge (state) {
  return BILLING[state] || BILLING.none
}
const OVERALL = { Open: 'neutral', 'In process': 'info', Completed: 'positive', Canceled: 'negative' }
const CREDIT = { approved: ['Approved', 'positive'], held: ['On credit hold', 'negative'], released: ['Released', 'info'] }

function orderLink (number, onOpen) {
  return onOpen ? <button type='button' className='erp-link' onClick={() => onOpen('order', number)}>{number}</button> : number
}

function Status ({ variant, children }) {
  return <StatusLight variant={variant} marginStart='size-0'>{children}</StatusLight>
}

export default function OrderHeader ({ order, onOpen }) {
  const partner = order.partner
  const [shippingText, shippingLight] = SHIPPING[order.shippingStatus] || SHIPPING.none
  const [billingText, billingLight] = BILLING[order.billingStatus] || BILLING.none
  return (
    <Card>
      <Grid
        columns={{ base: ['1fr'], M: ['1fr', '1fr', '1fr'] }}
        gap='size-250'
      >
        <Field label='Document type'>Sales order</Field>
        <Field label='Order date'>{formatDate(order.createdAt)}</Field>
        <Field label='Customer reference'>{order.purchaseOrderByCustomer || '—'}</Field>

        <Field label='Sold-to'>
          {partner
            ? (onOpen
                ? <button type='button' className='erp-link' onClick={() => onOpen('customer', partner.id, partner.name)}>{`${partner.id} · ${partner.name}`}</button>
                : `${partner.id} · ${partner.name}`)
            : '—'}
        </Field>
        <Field label='Ship-to'>Same as sold-to</Field>
        <Field label='Sales organization'>{order.salesOrg ? `${order.salesOrg}${order.salesOrgName ? ` · ${order.salesOrgName}` : ''}` : '—'}</Field>

        <Field label='Payment terms'>{partner ? partner.paymentTerms : '—'}</Field>
        <Field label='Currency'>{order.currency || 'USD'}</Field>
        <Field label='Overall status'><Status variant={OVERALL[order.overall] || 'neutral'}>{order.overall || statusText(order.status)}</Status></Field>

        <Field label='Shipping status'><Status variant={shippingLight}>{shippingText}</Status></Field>
        <Field label='Billing status'><Status variant={billingLight}>{billingText}</Status></Field>
        {order.credit && (
          <Field label='Credit status'>
            <Status variant={(CREDIT[order.credit.status] || CREDIT.approved)[1]}>{(CREDIT[order.credit.status] || CREDIT.approved)[0]}</Status>
            {order.credit.reason && <Text UNSAFE_className='erp-subtle'>{order.credit.reason}</Text>}
          </Field>
        )}
        {order.payment && <Field label='Payment'>{paidAtCheckoutText(order.payment)}</Field>}
        {order.cancelReason && <Field label='Cancellation reason'>{order.cancelReason}</Field>}
        {order.repeatOf && <Field label='Repeat of'>{orderLink(order.repeatOf, onOpen)}</Field>}
        {order.status === 'canceled' && (
          <Field label='Repeated as'>
            {order.repeatedAs ? orderLink(order.repeatedAs, onOpen) : <Text UNSAFE_className='erp-subtle'>A canceled order cannot be reinstated. Repeat order places it again.</Text>}
          </Field>
        )}
      </Grid>
    </Card>
  )
}
