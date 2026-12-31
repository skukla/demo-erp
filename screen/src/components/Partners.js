import React, { useMemo, useState } from 'react'
import { TableView, TableHeader, Column, TableBody, Row, Cell, StatusLight, Picker, Item } from '@adobe/react-spectrum'
import Frame from './Frame'
import { useTrail, OpenDocument, useOpenFromQuery } from './Documents'
import { blockingText, salesOrgsText } from './CustomerDetail'
import EditableNumber from './EditableNumber'
import { saveInPlace } from './saveInPlace'
import { useLoad } from './useLoad'
import { useColumnWidths } from './columnWidths'
import { GRID_COLUMNS } from './gridColumns'
import { useGridView, GridSearch } from './GridView'
import { money, moneyOptions } from '../money'

const MONEY = moneyOptions()

const PARTNER_GRID = {
  fields: [(p) => p.id, (p) => p.name],
  values: {
    id: (p) => p.id,
    name: (p) => p.name,
    salesOrgs: (p) => (p.salesOrgs || []).join(','),
    terms: (p) => p.paymentTerms || '',
    creditLimit: (p) => p.creditLimit || 0,
    exposure: (p) => p.exposure ?? -1,
    available: (p) => p.available ?? Number.NEGATIVE_INFINITY,
    blocking: (p) => blockingText(p.blocking)
  },
  sort: { column: 'id', direction: 'ascending' }
}

const SHOW = [
  { key: 'all', label: 'All customers' },
  { key: 'blocked', label: 'Blocked' }
]

export default function Partners ({ api, query = {}, onChanged, onNavigate }) {
  const widths = useColumnWidths('partners', GRID_COLUMNS.partners)
  const { rows, error, reload, updateRow } = useLoad(() => api.partners(), [api])
  const [show, setShow] = useState(() => (query.work === 'blocked' ? 'blocked' : 'all'))
  const shown = useMemo(() => (rows && show === 'blocked' ? rows.filter((p) => (p.blocking && p.blocking !== 'open') || p.websiteAccount === 'closed') : rows), [rows, show])
  const view = useGridView(shown, PARTNER_GRID)
  const trail = useTrail('Customers')
  useOpenFromQuery(trail, query, 'customer')
  function save (id, patch) {
    const isRow = (row) => row.id === id
    const before = rows.find(isRow)
    return saveInPlace({
      show: () => updateRow(isRow, (row) => ({ ...row, ...patch, saving: Object.keys(patch)[0] })),
      send: () => api.patchPartner(id, patch),
      settle: (answer) => { updateRow(isRow, () => answer); onChanged() },
      undo: () => updateRow(isRow, () => before),
      saved: 'Customer saved'
    })
  }
  if (trail.top) {
    return <OpenDocument trail={trail} api={api} onChanged={onChanged} onNavigate={onNavigate} onClose={reload} />
  }

  return (
    <Frame title='Customers' error={error} loading={!rows}>
      <GridSearch placeholder='Customer, name or company' view={view}>
        <Picker aria-label='Blocking' label='Show' selectedKey={show} onSelectionChange={(k) => setShow(String(k))} items={SHOW}>
          {(x) => <Item key={x.key}>{x.label}</Item>}
        </Picker>
      </GridSearch>
      <TableView {...widths.tableProps} {...view.tableProps}
        aria-label='Customers' density='compact' overflowMode='wrap' marginTop='size-200'
        UNSAFE_className='erp-rows-open'
        selectionMode='none' onAction={(key) => { const row = (rows || []).find((p) => p.id === String(key)); trail.open('customer', String(key), row && row.name) }}>
        <TableHeader>
          <Column key='id' {...widths.columnProps('id')} allowsSorting>Customer</Column>
          <Column key='name' {...widths.columnProps('name')} allowsSorting>Name</Column>
          <Column key='salesOrgs' {...widths.columnProps('salesOrgs')} allowsSorting>Sales orgs</Column>
          <Column key='terms' {...widths.columnProps('terms')} allowsSorting>Terms</Column>
          <Column key='creditLimit' {...widths.columnProps('creditLimit')} align='end' allowsSorting>Credit limit</Column>
          <Column key='exposure' {...widths.columnProps('exposure')} align='end' allowsSorting>Exposure</Column>
          <Column key='available' {...widths.columnProps('available')} align='end' allowsSorting>Available</Column>
          <Column key='blocking' {...widths.columnProps('blocking')} allowsSorting>Block</Column>
        </TableHeader>
        <TableBody items={view.items}>
          {(p) => (
            <Row key={p.id}>
              <Cell><span className='erp-key'>{p.id}</span></Cell>
              <Cell>{p.name}</Cell>
              <Cell>{salesOrgsText(p)}</Cell>
              <Cell>{p.paymentTerms}</Cell>
              <Cell><EditableNumber label='Credit limit' value={p.creditLimit} isSaving={p.saving === 'creditLimit'} step={100} formatOptions={MONEY} onSave={(v) => save(p.id, { creditLimit: v })} /></Cell>
              <Cell>{p.exposure === null || p.exposure === undefined ? '—' : money(p.exposure)}</Cell>
              <Cell>{p.available === null || p.available === undefined ? '—' : money(p.available)}</Cell>
              <Cell><StatusLight variant={p.blocking === 'open' ? 'neutral' : 'negative'}>{blockingText(p.blocking)}</StatusLight></Cell>
            </Row>
          )}
        </TableBody>
      </TableView>
    </Frame>
  )
}
