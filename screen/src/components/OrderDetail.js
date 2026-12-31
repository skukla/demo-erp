import React, { useState } from 'react'
import { Button, ButtonGroup, Content, DialogTrigger, Dialog, Divider, Heading, Item, Picker, Text } from '@adobe/react-spectrum'
import DocumentPage from './DocumentPage'
import OrderHeader from './OrderHeader'
import OrderLines from './OrderLines'
import RelatedDocuments from './RelatedDocuments'
import CreateShipment from './CreateShipment'
import PostPayment from './PostPayment'
import Timeline from './Timeline'
import ProcessFlow from './ProcessFlow'
import { flowOf } from './orderFlow'
import { useLoad } from './useLoad'
import { useDocumentAction } from './useDocumentAction'

function CancelOrder ({ reasons, onCancel, isDisabled, paidByCard, waiting }) {
  const [reason, setReason] = useState(reasons[0])
  return (
    <DialogTrigger>
      <Button variant='negative' isDisabled={isDisabled}>Cancel order</Button>
      {(close) => (
        <Dialog>
          <Heading>Cancel This Order?</Heading>
          <Divider />
          <Content>
            <Text>
              The order stays on record, canceled. It cannot be
              reopened — an order that should run again is placed again.
            </Text>
            {paidByCard && <Text UNSAFE_className='erp-subtle'> It was paid by card in the web shop: the card payment is refunded there, not by the ERP.</Text>}
            {waiting.length > 0 && <Text UNSAFE_className='erp-subtle'> {waitingText(waiting)}</Text>}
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
            <Button variant='secondary' onPress={close}>Keep the order</Button>
            <Button variant='negative' onPress={() => { close(); onCancel(reason) }}>
              Cancel order
            </Button>
          </ButtonGroup>
        </Dialog>
      )}
    </DialogTrigger>
  )
}

function waitingText (numbers) {
  return numbers.length > 1
    ? `Shipments ${numbers.join(', ')} are waiting to be posted; they are removed too, since nothing has left.`
    : `Shipment ${numbers[0]} is waiting to be posted; it is removed too, since nothing has left.`
}

function canceledText (numbers) {
  if (numbers.length === 0) return 'Order canceled'
  return `Order canceled — ${numbers.length > 1 ? 'shipments' : 'shipment'} ${numbers.join(', ')} removed`
}

export default function OrderDetail ({ api, number, backLabel = 'Sales Orders', onBack, onOpen, onChanged }) {
  const { rows, error, reload } = useLoad(async () => [await api.order(number)], [api, number])
  const order = rows && rows[0]
  const { act, busy, error: actionError } = useDocumentAction(reload, onChanged)

  const can = (order && order.can) || {}
  const waiting = order ? (order.shipments || []).filter((s) => s.status !== 'posted').map((s) => s.number) : []
  return (
    <DocumentPage
      backLabel={backLabel}
      onBack={onBack}
      title={order ? `Sales Order ${order.number}` : ''}
      subtitle={order && order.partner ? `${order.partner.id} · ${order.partner.name}` : undefined}
      error={actionError || error}
      loading={!order}
      actions={order && (
        <>
          {can.release && <Button variant='accent' isDisabled={busy} onPress={() => act(() => api.releaseCredit(number), 'Credit hold released')}>Release</Button>}
          {can.reject && <Button variant='negative' isDisabled={busy} onPress={() => act(() => api.rejectCredit(number), 'Order rejected — Credit rejected')}>Reject</Button>}
          {can.confirm && <Button variant='accent' isDisabled={busy} onPress={() => act(() => api.confirmOrder(number), 'Order confirmed')}>Confirm</Button>}
          {can.post && <Button variant='accent' isDisabled={busy} onPress={() => act(() => api.postShipment(number, can.post), `Shipment ${can.post} posted`)}>{`Post shipment ${can.post}`}</Button>}
          {can.ship && !can.post && <CreateShipment key={order.shipments.length} order={order} isDisabled={busy} onCreate={(body) => act(() => api.createShipment(number, body), 'Shipment created — post it to ship the goods')} />}
          {can.invoice && <Button variant='accent' isDisabled={busy} onPress={() => act(() => api.createInvoice(number), 'Invoice created')}>Create invoice</Button>}
          {can.pay && (
            <PostPayment openAmount={order.invoice.openAmount} currency={order.currency} isDisabled={busy} onPost={(body) => act(() => api.postPayment(order.invoice.number, body), 'Payment posted')} />
          )}
          {can.cancel && (
            <CancelOrder reasons={order.cancelReasons} paidByCard={Boolean(order.payment)} waiting={waiting} isDisabled={busy} onCancel={(reason) => act(() => api.cancelOrder(number, reason), canceledText(waiting))} />
          )}
          {can.repeat && <Button variant='accent' isDisabled={busy} onPress={() => act(async () => { const made = await api.repeatOrder(number); if (onOpen) onOpen('order', made.number) }, 'Order repeated')}>Repeat order</Button>}
        </>
      )}
    >
      {order && (
        <>
          <ProcessFlow flow={flowOf(order)} onOpen={onOpen} />
          <OrderHeader order={order} onOpen={onOpen} />
          <OrderLines order={order} busy={busy} onOpen={onOpen} onCloseLine={(item, reason) => act(() => api.closeLine(number, item, reason), `Item ${item} closed`)} />
          <RelatedDocuments order={order} onOpen={onOpen} />
          <Timeline order={order} onOpen={onOpen} />
        </>
      )}
    </DocumentPage>
  )
}
