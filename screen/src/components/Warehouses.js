import React, { useState } from 'react'
import { TableView, TableHeader, Column, TableBody, Row, Cell, Text } from '@adobe/react-spectrum'
import Frame from './Frame'
import { useLoad } from './useLoad'
import EditableText from './EditableText'
import { toastSaved, toastFailed } from './toast'
import { useColumnWidths } from './columnWidths'
import { GRID_COLUMNS } from './gridColumns'

export default function Warehouses ({ api, onChanged }) {
  const widths = useColumnWidths('warehouseList', GRID_COLUMNS.warehouseList)
  const { rows, error, reload } = useLoad(async () => {
    const health = await api.health()
    return (health.structure && health.structure.warehouses) || []
  }, [api])
  const [renaming, setRenaming] = useState(null)
  const [actionError, setActionError] = useState(null)

  async function rename (code, name) {
    setRenaming(code)
    try {
      await api.renameWarehouse(code, name)
      setActionError(null)
      toastSaved('Warehouse renamed')
      await reload()
      onChanged()
    } catch (e) {
      setActionError(e)
      toastFailed(`Not saved: ${e.message}`)
    }
    setRenaming(null)
  }

  return (
    <Frame title='Warehouses' error={actionError || error} loading={!rows}>
      {rows && rows.length === 0
        ? <Text>None yet — loading demo data brings the web shop's stock locations in as warehouses.</Text>
        : (
          <TableView {...widths.tableProps} aria-label='Warehouses' density='compact' overflowMode='wrap'>
            <TableHeader>
              <Column key='code' {...widths.columnProps('code')}>Plant</Column>
              <Column key='name' {...widths.columnProps('name')}>Name</Column>
              <Column key='products' {...widths.columnProps('products')} align='end'>Products</Column>
              <Column key='stock' {...widths.columnProps('stock')} align='end'>In stock</Column>
            </TableHeader>
            <TableBody items={(rows || []).map((w) => ({ ...w, id: w.code }))}>
              {(w) => (
                <Row key={w.code}>
                  <Cell><span className='erp-key'>{w.code}</span></Cell>
                  <Cell><EditableText label={`Name of ${w.code}`} value={w.name} isSaving={renaming === w.code} onSave={(name) => rename(w.code, name)} /></Cell>
                  <Cell>{w.products}</Cell>
                  <Cell>{w.stock ?? 0}</Cell>
                </Row>
              )}
            </TableBody>
          </TableView>
          )}
    </Frame>
  )
}
