import React from 'react'
import { Flex, Heading, Text } from '@adobe/react-spectrum'
import Frame from './Frame'
import Card from './Card'
import { CUES } from '../../../lib/cues'
import { formatStamp } from '../formatStamp'
import { money } from '../money'

function Cue ({ cue, count, onOpen }) {
  return (
    <button type='button' className='erp-cue' onClick={() => onOpen(cue.list, { work: cue.filter })} aria-label={`${cue.label}: ${count}`}>
      <span className='erp-cue-count'>{count}</span>
      <span className='erp-cue-label'>{cue.label}</span>
    </button>
  )
}

const NEEDS_ACCOUNTS = new Set(['onHold', 'blockedCustomers'])

export default function Home ({ health, reloading, onNavigate }) {
  const work = (health && health.work) || null
  const counts = (work && work.counts) || {}
  const hasAccounts = Boolean(health && health.counts && health.counts.businessPartners > 1)
  const cues = CUES.filter((cue) => hasAccounts || !NEEDS_ACCOUNTS.has(cue.key))
  const open = (list, query) => onNavigate(list, query)

  return (
    <Frame title='Home' loading={!health || reloading}>
      {work && (
        <>
          <div className='erp-cues'>
            {cues.map((cue) => <Cue key={cue.key} cue={cue} count={counts[cue.key] ?? 0} onOpen={open} />)}
          </div>
          <Flex gap='size-300' wrap alignItems='start'>
            <div className='erp-home-column'>
              <Card title='Recent documents'>
                {work.recent.length === 0 && <Text UNSAFE_className='erp-subtle'>No documents yet. The first sales order will appear here.</Text>}
                {work.recent.length > 0 && (
                  <ul className='erp-recent'>
                    {work.recent.map((doc) => (
                      <li key={`${doc.kind}:${doc.number}`}>
                        <button type='button' className='erp-link' onClick={() => open(LIST_OF[doc.kind], { open: doc.number })}>
                          <span className='erp-key'>{doc.title}</span>
                        </button>
                        <span className='erp-subtle'> · {formatStamp(doc.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
            <div className='erp-home-column'>
              <Card title='Open order value'>
                <Heading level={2} marginY='size-50'>{work.openValue.currency ? money(work.openValue.amount, work.openValue.currency) : `${work.openValue.amount} (mixed currencies)`}</Heading>
                <Text UNSAFE_className='erp-subtle'>Net amount of every sales order not yet invoiced or canceled.</Text>
              </Card>
            </div>
          </Flex>
        </>
      )}
    </Frame>
  )
}

export const LIST_OF = { order: 'orders', shipment: 'shipments', invoice: 'invoices', return: 'returns', creditMemo: 'creditMemos', payment: 'payments', product: 'products', customer: 'partners' }
