import React, { useState } from 'react'
import {
  Button, ButtonGroup, ComboBox, Content, Dialog, DialogTrigger, Divider, Form, Heading, Item,
  NumberField, Picker, Text, TextField
} from '@adobe/react-spectrum'

const KINDS = [
  { key: 'contractPrice', label: 'Agreed price — one customer pays a set price for one product (CP01)' },
  { key: 'contractDiscount', label: 'Customer discount — one customer gets a percentage off (CD01)' },
  { key: 'maxDiscount', label: 'Discount limit — nothing may be sold below this (MD01)' }
]

const EMPTY = { kind: 'contractDiscount', partnerId: '', sku: '', price: 0, percent: 10, validFrom: '', validTo: '', minQty: null, salesOrg: '' }

export function SalesOrgPicker ({ salesOrgs = [], selectedKey, onChange, label = 'Sales organization', description }) {
  const items = [{ id: '', name: 'Every sales organization' }, ...salesOrgs.map((o) => ({ id: o.code, name: o.name && o.name !== o.code ? `${o.code} · ${o.name}` : o.code }))]
  return (
    <Picker label={label} description={description} items={items} selectedKey={selectedKey || ''} onSelectionChange={(key) => onChange(String(key))} width='100%'>
      {(item) => <Item key={item.id}>{item.name}</Item>}
    </Picker>
  )
}

export function RecordPicker ({ label, description, items, selectedKey, onChange, isRequired }) {
  return (
    <ComboBox
      label={label}
      description={description}
      defaultItems={items}
      selectedKey={selectedKey || null}
      onSelectionChange={(key) => onChange(key ? String(key) : '')}
      isRequired={isRequired}
      width='100%'
    >
      {(item) => <Item key={item.id} textValue={`${item.id} ${item.name}`}><Text>{item.id}</Text><Text slot='description'>{item.name}</Text></Item>}
    </ComboBox>
  )
}

export const customerItems = (customers) => customers.map((c) => ({ id: c.id, name: c.name }))
export const productItems = (products) => products.map((p) => ({ id: p.sku, name: p.name }))

export default function AddPricingRule ({ onAdd, customers = [], products = [], salesOrgs = [] }) {
  const [form, setForm] = useState(EMPTY)
  const isPrice = form.kind === 'contractPrice'
  const set = (patch) => setForm((current) => ({ ...current, ...patch }))
  const ready = isPrice
    ? Boolean(form.partnerId && form.sku)
    : form.kind !== 'contractDiscount' || Boolean(form.partnerId)
  const datesInOrder = !form.validFrom || !form.validTo || form.validTo >= form.validFrom

  return (
    <DialogTrigger onOpenChange={(open) => { if (open) setForm(EMPTY) }}>
      <Button variant='accent'>Add rule</Button>
      {(close) => (
        <Dialog>
          <Heading>Add a Pricing Rule</Heading>
          <Divider />
          <Content>
            <Form>
              <Picker label='What the rule does' selectedKey={form.kind} onSelectionChange={(k) => set({ kind: String(k) })}>
                {KINDS.map((k) => <Item key={k.key}>{k.label}</Item>)}
              </Picker>
              <RecordPicker
                label='Customer'
                description={form.kind === 'maxDiscount' ? 'Leave blank to limit discounts for every customer.' : 'This rule is for one customer.'}
                items={customerItems(customers)}
                selectedKey={form.partnerId}
                onChange={(partnerId) => set({ partnerId })}
                isRequired={form.kind !== 'maxDiscount'}
              />
              <RecordPicker
                label='Product'
                description={isPrice ? 'An agreed price is for one product.' : 'Leave blank to cover every product.'}
                items={productItems(products)}
                selectedKey={form.sku}
                onChange={(sku) => set({ sku })}
                isRequired={isPrice}
              />
              {salesOrgs.length > 0 && (
                <SalesOrgPicker salesOrgs={salesOrgs} selectedKey={form.salesOrg} onChange={(salesOrg) => set({ salesOrg })} description='Where this rule applies.' />
              )}
              {isPrice
                ? <NumberField label='Price' value={form.price} onChange={(price) => set({ price })} minValue={0} step={0.01} />
                : <NumberField label='Percent off' value={form.percent} onChange={(percent) => set({ percent })} minValue={0} maxValue={100} />}
              <TextField type='date' label='Valid from' description='Blank: from now.' value={form.validFrom} onChange={(validFrom) => set({ validFrom })} />
              <TextField
                type='date'
                label='Valid to'
                description='Blank: no end.'
                value={form.validTo}
                onChange={(validTo) => set({ validTo })}
                validationState={datesInOrder ? undefined : 'invalid'}
                errorMessage='Valid to cannot be before Valid from.'
              />
              <NumberField
                label='Minimum quantity'
                description='The rule applies from this line quantity. Blank: any quantity.'
                value={form.minQty ?? undefined}
                onChange={(minQty) => set({ minQty: Number.isFinite(minQty) ? Math.max(1, Math.round(minQty)) : null })}
                minValue={1}
                step={1}
              />
            </Form>
          </Content>
          <ButtonGroup>
            <Button variant='secondary' onPress={close}>Cancel</Button>
            <Button
              variant='accent'
              isDisabled={!ready || !datesInOrder}
              onPress={() => {
                close()
                onAdd({
                  kind: form.kind,
                  partnerId: form.partnerId || null,
                  sku: form.sku || null,
                  price: form.price,
                  percent: form.percent,
                  validFrom: form.validFrom || null,
                  validTo: form.validTo || null,
                  minQty: form.minQty,
                  salesOrg: form.salesOrg || null
                })
              }}
            >
              Add rule
            </Button>
          </ButtonGroup>
        </Dialog>
      )}
    </DialogTrigger>
  )
}
