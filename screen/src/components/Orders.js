import React, { useMemo, useState } from 'react'
import { TableView, TableHeader, Column, TableBody, Row, Cell, StatusLight, Picker, Item } from '@adobe/react-spectrum'
import Frame from './Frame'
import { useTrail, OpenDocument, useOpenFromQuery } from './Documents'
import { useLoad } from './useLoad'
import { useColumnWidths } from './columnWidths'
import { GRID_COLUMNS } from './gridColumns'
import { useGridView, GridSearch } from './GridView'
import { formatDate } from '../formatStamp'
import { money } from '../money'
import { statusLight, statusText, shippingBadge, billingBadge } from './OrderHeader'
import { ORDER_CUE_ABILITIES } from '../../../lib/cues'

const reference = (o) => o.purchaseOrderByCustomer || '—'

const ORDER_GRID = {
  fields: [(o) => o.number, (o) => reference(o), (o) => o.partnerId, (o) => o.partnerName, (o) => statusText(o.status)],
  values: {
    number: (o) => o.number,
    date: (o) => Date.parse(o.createdAt) || 0,
    reference: (o) => reference(o),
    partner: (o) => o.partnerId || '',
    shipping: (o) => shippingBadge(o.shippingStatus)[0],
    billing: (o) => billingBadge(o.billingStatus)[0],
    total: (o) => o.total || 0,
    status: (o) => statusText(o.status)
  },
  sort: { column: 'number', direction: 'descending' }
}

const WORK = [
  { key: 'all', label: 'All orders' },
  { key: 'toConfirm', label: 'To confirm' },
  { key: 'onHold', label: 'On credit hold' },
  { key: 'toShip', label: 'To ship' },
  { key: 'toInvoice', label: 'To invoice' }
]
const isWork = (order, key) => Boolean(order.can) && ORDER_CUE_ABILITIES[key].some((move) => Boolean(order.can[move]))
const workKey = (asked) => (WORK.some((w) => w.key === asked) ? asked : 'all')

const STAGES = [
  { key: 'all', label: 'Every stage' },
  { key: 'Open', label: 'Open' },
  { key: 'In process', label: 'In process' },
  { key: 'Completed', label: 'Completed' },
  { key: 'Canceled', label: 'Canceled' }
]

export default function Orders ({ api, query = {}, onChanged, onNavigate }) {
  const widths = useColumnWidths('orders', GRID_COLUMNS.orders)
  const { rows, error, reload } = useLoad(() => api.orders(), [api])
  const [work, setWork] = useState(() => workKey(query.work))
  const [stage, setStage] = useState('all')
  const shown = useMemo(() => {
    const byWork = !rows || !ORDER_CUE_ABILITIES[work] ? rows : rows.filter((o) => isWork(o, work))
    if (!byWork || stage === 'all') return byWork
    return byWork.filter((o) => o.overall === stage)
  }, [rows, work, stage])
  const view = useGridView(shown, ORDER_GRID)
  const trail = useTrail('Sales Orders')
  useOpenFromQuery(trail, query, 'order')

  if (trail.top) {
    return <OpenDocument trail={trail} api={api} onChanged={onChanged} onNavigate={onNavigate} onClose={reload} />
  }

  return (
    <Frame title='Sales Orders' error={error} loading={!rows}>
      <GridSearch placeholder='Order, reference or customer' view={view}>
        <Picker aria-label='Work' label='Show' selectedKey={work} onSelectionChange={(k) => setWork(String(k))} items={WORK}>
          {(w) => <Item key={w.key}>{w.label}</Item>}
        </Picker>
        <Picker aria-label='Stage' label='Stage' selectedKey={stage} onSelectionChange={(k) => setStage(String(k))} items={STAGES}>
          {(s) => <Item key={s.key}>{s.label}</Item>}
        </Picker>
      </GridSearch>
      <TableView {...widths.tableProps} {...view.tableProps}
        aria-label='Sales Orders' density='compact' overflowMode='wrap' marginTop='size-200'
        UNSAFE_className='erp-rows-open'
        selectionMode='none' onAction={(key) => trail.open('order', String(key))}>
        <TableHeader>
          <Column key='number' {...widths.columnProps('number')} allowsSorting>Sales order</Column>
          <Column key='date' {...widths.columnProps('date')} allowsSorting>Order date</Column>
          <Column key='reference' {...widths.columnProps('reference')} allowsSorting>Reference</Column>
          <Column key='partner' {...widths.columnProps('partner')} allowsSorting>Sold-to</Column>
          <Column key='shipping' {...widths.columnProps('shipping')} allowsSorting>Shipping</Column>
          <Column key='billing' {...widths.columnProps('billing')} allowsSorting>Billing</Column>
          <Column key='total' {...widths.columnProps('total')} align='end' allowsSorting>Net amount</Column>
          <Column key='status' {...widths.columnProps('status')} allowsSorting>Status</Column>
        </TableHeader>
        <TableBody items={view.items}>
          {(o) => (
            <Row key={o.number}>
              <Cell><span className='erp-key'>{o.number}</span></Cell>
              <Cell>{formatDate(o.createdAt)}</Cell>
              <Cell>{reference(o)}</Cell>
              <Cell>{o.partnerName ? `${o.partnerId} · ${o.partnerName}` : (o.partnerId || '—')}</Cell>
              <Cell><StatusLight variant={shippingBadge(o.shippingStatus)[1]}>{shippingBadge(o.shippingStatus)[0]}</StatusLight></Cell>
              <Cell><StatusLight variant={billingBadge(o.billingStatus)[1]}>{billingBadge(o.billingStatus)[0]}</StatusLight></Cell>
              <Cell>{money(o.total, o.currency)}</Cell>
              <Cell><StatusLight variant={statusLight(o.status)}>{statusText(o.status)}</StatusLight></Cell>
            </Row>
          )}
        </TableBody>
      </TableView>
    </Frame>
  )
}
