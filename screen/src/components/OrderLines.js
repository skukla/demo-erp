import React, { useMemo, useState } from 'react'
import {
  Text, ActionButton, Button, ButtonGroup, Content, Dialog, DialogTrigger, Divider, Heading, Item, Picker
} from '@adobe/react-spectrum'
import { money } from '../money'
import Card from './Card'
import Totals from './Totals'
import LinesTable from './LinesTable'
import { GRID_COLUMNS, ORDER_LINE_CLOSE } from './gridColumns'
import { discountTotal, withDiscountColumn } from './lineDiscount'

function CloseRemaining ({ line, reasons, onClose, isDisabled }) {
  const [reason, setReason] = useState(reasons[0])
  return (
    <DialogTrigger>
      <ActionButton isQuiet isDisabled={isDisabled} aria-label={`Close remaining quantity on line ${line.item}`}>Close</ActionButton>
      {(close) => (
        <Dialog>
          <Heading>Close {line.uncoveredQty} {line.unit} on Item {line.item}?</Heading>
          <Divider />
          <Content>
            <Text>
              The {line.uncoveredQty} {line.unit} of {line.name} on no shipment will not ship. The order can then be
              invoiced once every other line has shipped.
            </Text>
            {line.openQty > line.uncoveredQty && <Text UNSAFE_className='erp-subtle'> The other {line.openQty - line.uncoveredQty} {line.unit} wait on a shipment to post.</Text>}
            <Picker
              label='Reason'
              items={reasons.map((r) => ({ id: r }))}
              selectedKey={reason}
              onSelectionChange={(key) => setReason(String(key))}
              marginTop='size-200'
              width='100%'
            >
              {(item) => <Item key={item.id}>{item.id}</Item>}
            </Picker>
          </Content>
          <ButtonGroup>
            <Button variant='secondary' onPress={close}>Keep it open</Button>
            <Button variant='negative' onPress={() => { close(); onClose(reason) }}>Close remaining</Button>
          </ButtonGroup>
        </Dialog>
      )}
    </DialogTrigger>
  )
}

function openText (line) {
  if (line.openQty > 0) return String(line.openQty)
  if (line.closedQty > 0) return `0 · ${line.closedQty} closed`
  return '0'
}

export default function OrderLines ({ order, onCloseLine, busy, onOpen }) {
  const lines = order.lines || []
  const canClose = Boolean(order.can && order.can.close && onCloseLine)
  const discount = discountTotal(lines)
  const columns = useMemo(() => {
    const priced = withDiscountColumn(GRID_COLUMNS.orderLines, order.lines || [])
    return canClose ? [ORDER_LINE_CLOSE, ...priced] : priced
  }, [order.lines, canClose])

  function cell (line, key) {
    if (key === 'open') return openText(line)
    if (key === 'price') return money(line.price, order.currency)
    if (key === 'discount') return money(line.discount || 0, order.currency)
    if (key === 'amount') return money(line.amount, order.currency)
    if (key === 'shipped') return line.shippedQty
    if (key === 'sku' && onOpen) return <button type='button' className='erp-link' onClick={() => onOpen('product', line.sku)}>{line.sku}</button>
    if (key === 'close') {
      return line.uncoveredQty > 0
        ? <CloseRemaining line={line} reasons={order.closeReasons || []} isDisabled={busy} onClose={(reason) => onCloseLine(line.item, reason)} />
        : null
    }
    return line[key]
  }

  return (
    <Card>
      <LinesTable tableId='orderLines' label='Order lines' columns={columns} lines={lines} cell={cell} />
      {lines.length === 0 && (
        <Text marginTop='size-200'>This order has no lines.</Text>
      )}
      <Totals discount={discount} net={order.net} shipping={order.shipping} tax={order.tax} total={order.total} currency={order.currency} />
    </Card>
  )
}
