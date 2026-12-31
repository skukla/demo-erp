export const LIST_WIDTH = 1004
export const CARD_TABLE_WIDTH = 956

export const GRID_COLUMNS = {
  orders: [
    { key: 'number', width: 150, holds: 'key' },
    { key: 'date', width: 124, holds: 'date' },
    { key: 'reference', width: '1fr', minWidth: 120, holds: 'text' },
    { key: 'partner', width: '2fr', minWidth: 110, holds: 'text' },
    { key: 'shipping', width: 134, holds: 'status' },
    { key: 'billing', width: 124, holds: 'status' },
    { key: 'total', width: 125, holds: 'amount' },
    { key: 'status', width: 116, holds: 'status' }
  ],
  shipments: [
    { key: 'number', width: 150, holds: 'key' },
    { key: 'date', width: 146, holds: 'date' },
    { key: 'order', width: 150, holds: 'key' },
    { key: 'partner', width: '2fr', minWidth: 120, holds: 'text' },
    { key: 'warehouse', width: '1fr', minWidth: 120, holds: 'text' },
    { key: 'qty', width: 100, holds: 'quantity' },
    { key: 'status', width: 120, holds: 'status' }
  ],
  invoices: [
    { key: 'number', width: 140, holds: 'key' },
    { key: 'date', width: 140, holds: 'date' },
    { key: 'order', width: 150, holds: 'key' },
    { key: 'partner', width: '2fr', minWidth: 110, holds: 'text' },
    { key: 'total', width: 135, holds: 'amount' },
    { key: 'open', width: 140, holds: 'amount' },
    { key: 'status', width: 157, holds: 'status' }
  ],
  returns: [
    { key: 'number', width: 160, holds: 'key' },
    { key: 'date', width: 130, holds: 'date' },
    { key: 'order', width: 150, holds: 'key' },
    { key: 'partner', width: '2fr', minWidth: 200, holds: 'text' },
    { key: 'lines', width: 100, holds: 'quantity' },
    { key: 'status', width: 130, holds: 'status' }
  ],
  creditMemos: [
    { key: 'number', width: 155, holds: 'key' },
    { key: 'date', width: 124, holds: 'date' },
    { key: 'order', width: 150, holds: 'key' },
    { key: 'invoice', width: 150, holds: 'key' },
    { key: 'return', width: 160, holds: 'key' },
    { key: 'partner', width: '2fr', minWidth: 110, holds: 'text' },
    { key: 'total', width: 135, holds: 'amount' }
  ],
  payments: [
    { key: 'number', width: 140, holds: 'key' },
    { key: 'date', width: 124, holds: 'date' },
    { key: 'invoice', width: 150, holds: 'key' },
    { key: 'order', width: 150, holds: 'key' },
    { key: 'partner', width: '2fr', minWidth: 110, holds: 'text' },
    { key: 'reference', width: '1fr', minWidth: 182, holds: 'text' },
    { key: 'amount', width: 130, holds: 'amount' }
  ],
  products: [
    { key: 'sku', width: 135, holds: 'key' },
    { key: 'name', width: '2fr', minWidth: 130, holds: 'text' },
    { key: 'kind', width: '1fr', minWidth: 130, holds: 'text' },
    { key: 'unit', width: 115, holds: 'text' },
    { key: 'listPrice', width: '1fr', minWidth: 150, holds: 'amount' },
    { key: 'stock', width: 99, holds: 'quantity' },
    { key: 'available', width: 105, holds: 'quantity' },
    { key: 'status', width: 140, holds: 'status' }
  ],
  variants: [
    { key: 'values', width: '1fr', minWidth: 120, holds: 'text' },
    { key: 'sku', width: 220, holds: 'key' },
    { key: 'price', width: 130, holds: 'amount' },
    { key: 'stock', width: 104, holds: 'quantity' },
    { key: 'status', width: 150, holds: 'status' }
  ],
  warehouses: [
    { key: 'name', width: '1fr', minWidth: 140, holds: 'text' },
    { key: 'code', width: 180, holds: 'key' },
    { key: 'quantity', width: 180, holds: 'quantity' },
    { key: 'status', width: 160, holds: 'status' }
  ],
  'product-open-orders': [
    { key: 'number', width: 140, holds: 'key' },
    { key: 'customer', width: '1fr', minWidth: 140, holds: 'text' },
    { key: 'qty', width: 100, holds: 'quantity' }
  ],
  warehouseList: [
    { key: 'code', width: 220, holds: 'key' },
    { key: 'name', width: '1fr', minWidth: 220, holds: 'text' },
    { key: 'products', width: 130, holds: 'quantity' },
    { key: 'stock', width: 130, holds: 'quantity' }
  ],
  partners: [
    { key: 'id', width: 136, holds: 'key' },
    { key: 'name', width: '2fr', minWidth: 100, holds: 'text' },
    { key: 'salesOrgs', width: '1fr', minWidth: 124, holds: 'text' },
    { key: 'terms', width: 94, holds: 'text' },
    { key: 'creditLimit', width: 166, holds: 'amount' },
    { key: 'exposure', width: 125, holds: 'amount' },
    { key: 'available', width: 145, holds: 'amount' },
    { key: 'blocking', width: 112, holds: 'status' }
  ],
  customerOrders: [
    { key: 'number', width: 165, holds: 'key' },
    { key: 'date', width: 140, holds: 'date' },
    { key: 'reference', width: '1fr', minWidth: 150, holds: 'text' },
    { key: 'net', width: 150, holds: 'amount' },
    { key: 'status', width: 140, holds: 'status' }
  ],
  customerPricing: [
    { key: 'rule', width: '1fr', minWidth: 230, holds: 'text' },
    { key: 'product', width: '1fr', minWidth: 190, holds: 'text' },
    { key: 'amount', width: 150, holds: 'amount' }
  ],
  customerPriceLists: [
    { key: 'number', width: 165, holds: 'key' },
    { key: 'appliesTo', width: '1fr', minWidth: 120, holds: 'text' },
    { key: 'description', width: '1fr', minWidth: 150, holds: 'text' },
    { key: 'term', width: 230, holds: 'text' },
    { key: 'status', width: 190, holds: 'status' }
  ],
  openItems: [
    { key: 'number', width: 125, holds: 'key' },
    { key: 'date', width: 132, holds: 'date' },
    { key: 'due', width: 112, holds: 'date' },
    { key: 'order', width: '1fr', minWidth: 133, holds: 'key' },
    { key: 'total', width: 125, holds: 'amount' },
    { key: 'open', width: 130, holds: 'amount' },
    { key: 'status', width: 157, holds: 'status' }
  ],
  contracts: [
    { key: 'number', width: 165, holds: 'key' },
    { key: 'appliesTo', width: '2fr', minWidth: 120, holds: 'text' },
    { key: 'description', width: '2fr', minWidth: 132, holds: 'text' },
    { key: 'term', width: 230, holds: 'text' },
    { key: 'lines', width: 90, holds: 'quantity' },
    { key: 'status', width: 190, holds: 'status' }
  ],
  contractLines: [
    { key: 'remove', width: 122, holds: 'action' },
    { key: 'sku', width: '1fr', minWidth: 150, holds: 'key' },
    { key: 'kind', width: 150, holds: 'text' },
    { key: 'amount', width: 130, holds: 'amount' },
    { key: 'minQty', width: 150, holds: 'quantity' },
    { key: 'dates', width: 230, holds: 'text' }
  ],
  priceGroups: [
    { key: 'remove', width: 122, holds: 'action' },
    { key: 'code', width: 200, holds: 'key' },
    { key: 'name', width: '1fr', minWidth: 200, holds: 'text' },
    { key: 'customers', width: 130, holds: 'quantity' }
  ],
  pricing: [
    { key: 'remove', width: 122, holds: 'action' },
    { key: 'rule', width: '1fr', minWidth: 100, holds: 'text' },
    { key: 'customer', width: '1fr', minWidth: 117, holds: 'text' },
    { key: 'product', width: '1fr', minWidth: 108, holds: 'text' },
    { key: 'scope', width: 118, minWidth: 118, holds: 'key' },
    { key: 'amount', width: 134, holds: 'amount' },
    { key: 'minQty', width: 94, minWidth: 94, holds: 'quantity' },
    { key: 'validity', width: '1fr', minWidth: 96, holds: 'text' },
    { key: 'status', width: 110, holds: 'status' }
  ],
  events: [
    { key: 'at', width: 200, holds: 'date' },
    { key: 'direction', width: 180, holds: 'text' },
    { key: 'event', width: '1fr', minWidth: 200, holds: 'text' },
    { key: 'state', width: 190, holds: 'status' },
    { key: 'detail', width: '1fr', minWidth: 150, holds: 'text' }
  ],
  linesToShip: [
    { key: 'item', width: 70, holds: 'line' },
    { key: 'name', width: '1fr', holds: 'text' },
    { key: 'open', width: 90, holds: 'quantity' },
    { key: 'ship', width: 170, holds: 'input' }
  ],
  orderLines: [
    { key: 'item', label: 'Item', width: 62, holds: 'line' },
    { key: 'sku', label: 'Product', width: 110, holds: 'key' },
    { key: 'name', label: 'Description', width: '1fr', minWidth: 130, holds: 'text' },
    { key: 'qty', label: 'Qty', width: 64, minWidth: 64, align: 'end', holds: 'quantity' },
    { key: 'shipped', label: 'Shipped', width: 92, minWidth: 92, align: 'end', holds: 'quantity' },
    { key: 'open', label: 'Open', width: 75, minWidth: 75, align: 'end', holds: 'quantity' },
    { key: 'unit', label: 'Unit', width: 79, minWidth: 79, holds: 'text' },
    { key: 'price', label: 'Price', width: 116, align: 'end', holds: 'amount' },
    { key: 'amount', label: 'Amount', width: 120, align: 'end', holds: 'amount' }
  ],
  invoiceLines: [
    { key: 'item', label: 'Item', width: 64, holds: 'line' },
    { key: 'sku', label: 'Product', width: 120, holds: 'key' },
    { key: 'name', label: 'Description', width: '1fr', minWidth: 130, holds: 'text' },
    { key: 'qty', label: 'Qty', width: 72, align: 'end', holds: 'quantity' },
    { key: 'unit', label: 'Base unit', width: 116, holds: 'text' },
    { key: 'price', label: 'Net price', width: 125, align: 'end', holds: 'amount' },
    { key: 'amount', label: 'Net amount', width: 135, align: 'end', holds: 'amount' }
  ],
  creditMemoLines: [
    { key: 'item', label: 'Item', width: 64, holds: 'line' },
    { key: 'sku', label: 'Product', width: 120, holds: 'key' },
    { key: 'name', label: 'Description', width: '1fr', minWidth: 130, holds: 'text' },
    { key: 'qty', label: 'Qty', width: 72, align: 'end', holds: 'quantity' },
    { key: 'price', label: 'Net price', width: 125, align: 'end', holds: 'amount' },
    { key: 'amount', label: 'Net amount', width: 135, align: 'end', holds: 'amount' }
  ],
  shipmentLines: [
    { key: 'item', width: 90, holds: 'line' },
    { key: 'sku', width: 170, holds: 'key' },
    { key: 'name', width: '1fr', minWidth: 220, holds: 'text' },
    { key: 'qty', width: 140, holds: 'quantity' },
    { key: 'unit', width: 120, holds: 'text' }
  ],
  returnLines: [
    { key: 'item', width: 90, holds: 'line' },
    { key: 'sku', width: 170, holds: 'key' },
    { key: 'name', width: '1fr', minWidth: 200, holds: 'text' },
    { key: 'qty', width: 135, holds: 'quantity' },
    { key: 'unit', width: 120, holds: 'text' },
    { key: 'reason', width: '1fr', minWidth: 160, holds: 'text' }
  ],
  numberSeries: [
    { key: 'type', width: '1fr', minWidth: 110, holds: 'text' },
    { key: 'starting', width: 120, holds: 'serial' },
    { key: 'next', width: 160, holds: 'key' },
    { key: 'ending', width: 120, holds: 'serial' }
  ],
  salesOrganizations: [
    { key: 'edit', width: 96, holds: 'action' },
    { key: 'code', width: 90, holds: 'key' },
    { key: 'name', width: '1fr', minWidth: 115, holds: 'text' },
    { key: 'currency', width: 114, holds: 'key' },
    { key: 'website', width: 101, holds: 'key' }
  ],
  returnReasons: [
    { key: 'code', width: 160, holds: 'key' },
    { key: 'description', width: '1fr', holds: 'text' }
  ]
}

export const ORDER_LINE_CLOSE = { key: 'close', label: ' ', width: 100, align: 'end', holds: 'action' }
