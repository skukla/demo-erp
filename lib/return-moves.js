function returnMoves (returnOrder) {
  const status = returnOrder && returnOrder.status
  return { receive: status === 'open', credit: status === 'received' }
}

function canCreditInvoice (invoice) {
  return Boolean(invoice && invoice.number && invoice.status !== 'credited')
}

function canPayInvoice (invoice) {
  return Boolean(invoice && invoice.number && Number(invoice.openAmount) > 0)
}

module.exports = { returnMoves, canCreditInvoice, canPayInvoice }
