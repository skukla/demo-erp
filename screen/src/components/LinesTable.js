import React, { useMemo } from 'react'
import { TableView, TableHeader, Column, TableBody, Row, Cell } from '@adobe/react-spectrum'
import { useColumnWidths } from './columnWidths'

export default function LinesTable ({ tableId, label, columns, lines, cell }) {
  const widths = useColumnWidths(tableId, columns)
  const header = useMemo(() => columns.map((c) => ({ ...c })), [columns, widths.columnProps])
  const rowHeader = (columns.find((c) => c.holds !== 'action') || columns[0]).key
  return (
    <TableView
      key={columns.map((c) => c.key).join(',')}
      {...widths.tableProps}
      aria-label={label}
      density='compact'
      overflowMode='wrap'
    >
      <TableHeader columns={header}>
        {(c) => <Column key={c.key} {...widths.columnProps(c.key)} align={c.align} isRowHeader={c.key === rowHeader}>{c.label}</Column>}
      </TableHeader>
      <TableBody items={lines.map((l) => ({ ...l, id: l.item }))}>
        {(line) => (
          <Row key={line.item}>
            {(key) => <Cell>{cell(line, key)}</Cell>}
          </Row>
        )}
      </TableBody>
    </TableView>
  )
}
