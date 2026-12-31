import React, { useMemo, useState } from 'react'
import { TableView, TableHeader, Column, TableBody, Row, Cell, ActionButton, StatusLight, Switch } from '@adobe/react-spectrum'
import Frame from './Frame'
import AddPricingRule from './AddPricingRule'
import PriceTest from './PriceTest'
import { useLoad } from './useLoad'
import { toastSaved } from './toast'
import { useColumnWidths } from './columnWidths'
import { GRID_COLUMNS } from './gridColumns'
import { amountText, customerText, productText, ruleText, statusOf, todayIso, validityText } from './pricingRuleFormat'

export default function Pricing ({ api, health, onChanged }) {
  const salesOrgs = (health && health.structure && health.structure.salesOrgs) || []
  const widths = useColumnWidths('pricing', GRID_COLUMNS.pricing)
  const { rows, error, reload } = useLoad(() => api.conditions(), [api])
  const { rows: customers } = useLoad(() => api.partners(), [api])
  const { rows: products } = useLoad(() => api.products(), [api])
  const customerNames = useMemo(
    () => new Map((customers || []).map((c) => [c.id, c.name])),
    [customers]
  )
  const [actionError, setActionError] = useState(null)
  const [activeOnly, setActiveOnly] = useState(false)
  const today = todayIso()
  const shown = useMemo(
    () => (rows || []).filter((c) => !activeOnly || statusOf(c, today).text === 'Active'),
    [rows, activeOnly, today]
  )

  async function add (rule) {
    try {
      await api.saveCondition(rule)
      setActionError(null)
      toastSaved('Pricing rule added')
      await reload()
      onChanged()
    } catch (e) { setActionError(e) }
  }

  async function remove (id) {
    try {
      await api.deleteCondition(id)
      setActionError(null)
      toastSaved('Pricing rule deleted')
      await reload()
      onChanged()
    } catch (e) { setActionError(e) }
  }

  return (
    <Frame
      title='Pricing'
      error={actionError || error}
      loading={!rows}
      actions={(
        <>
          <Switch isSelected={activeOnly} onChange={setActiveOnly}>Active only</Switch>
          <AddPricingRule onAdd={add} customers={customers || []} products={products || []} salesOrgs={salesOrgs} />
        </>
      )}
    >
      <TableView {...widths.tableProps} aria-label='Pricing rules' density='compact' overflowMode='wrap'>
        <TableHeader>
          <Column key='remove' {...widths.columnProps('remove')}> </Column>
          <Column key='rule' {...widths.columnProps('rule')} isRowHeader>Rule</Column>
          <Column key='customer' {...widths.columnProps('customer')}>Customer</Column>
          <Column key='product' {...widths.columnProps('product')}>Product</Column>
          <Column key='scope' {...widths.columnProps('scope')}>Sales org</Column>
          <Column key='amount' {...widths.columnProps('amount')} align='end'>Amount</Column>
          <Column key='minQty' {...widths.columnProps('minQty')} align='end'>Min. qty</Column>
          <Column key='validity' {...widths.columnProps('validity')}>Valid</Column>
          <Column key='status' {...widths.columnProps('status')}>Status</Column>
        </TableHeader>
        <TableBody items={shown}>
          {(c) => (
            <Row key={c._id}>
              <Cell><ActionButton isQuiet onPress={() => remove(c._id)}>Remove</ActionButton></Cell>
              <Cell>{ruleText(c.kind)}</Cell>
              <Cell>{customerText(c, customerNames)}</Cell>
              <Cell>{productText(c)}</Cell>
              <Cell>{c.salesOrg || 'All'}</Cell>
              <Cell>{amountText(c)}</Cell>
              <Cell>{c.minQty || '—'}</Cell>
              <Cell>{validityText(c)}</Cell>
              <Cell><StatusLight variant={statusOf(c, today).variant}>{statusOf(c, today).text}</StatusLight></Cell>
            </Row>
          )}
        </TableBody>
      </TableView>
      <PriceTest api={api} customers={customers || []} products={products || []} salesOrgs={salesOrgs} onError={setActionError} />
    </Frame>
  )
}
