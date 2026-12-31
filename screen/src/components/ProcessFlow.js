import React from 'react'
import { formatDate } from '../formatStamp'

const STATE_WORDS = { done: 'Done', current: 'In progress', upcoming: 'Not started', attention: 'Needs attention', stopped: 'Stopped' }

const DOC_WORDS = { shipment: 'shipment', invoice: 'invoice', payment: 'payment', return: 'return order', creditMemo: 'credit memo' }

const MARKS = {
  done: <path d='M4 8.5l2.75 2.75L12 5.5' />,
  current: <circle cx='8' cy='8' r='3' fill='currentColor' stroke='none' />,
  attention: <path d='M8 3.75v5M8 11.75v.5' />,
  stopped: <path d='M5 5l6 6M11 5l-6 6' />
}

function Marker ({ state }) {
  return (
    <span className='erp-flow-marker' role='img' aria-label={STATE_WORDS[state]}>
      {MARKS[state] && (
        <svg viewBox='0 0 16 16' width='16' height='16' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
          {MARKS[state]}
        </svg>
      )}
    </span>
  )
}

function StageName ({ stage, onOpen }) {
  if (!stage.doc || !onOpen) return <span className='erp-flow-label'>{stage.label}</span>
  const offer = `open ${DOC_WORDS[stage.doc.kind] || 'document'} ${stage.doc.number}`
  return (
    <button
      type='button'
      className='erp-link erp-flow-label'
      title={`${offer[0].toUpperCase()}${offer.slice(1)}`}
      aria-label={`${stage.label}: ${offer}`}
      onClick={() => onOpen(stage.doc.kind, stage.doc.number)}
    >
      {stage.label}
    </button>
  )
}

function NextMove ({ hint, onOpen }) {
  if (!hint || !onOpen) return null
  const offer = `open ${DOC_WORDS[hint.doc.kind] || 'document'} ${hint.doc.number}`
  return (
    <p className='erp-flow-next'>
      <button type='button' className='erp-link' title={`${offer[0].toUpperCase()}${offer.slice(1)}`} onClick={() => onOpen(hint.doc.kind, hint.doc.number)}>
        {hint.text}
      </button>
    </p>
  )
}

export default function ProcessFlow ({ flow, onOpen }) {
  return (
    <div className='erp-flow'>
      <ol className='erp-flow-stages' aria-label='Process flow'>
        {flow.stages.map((stage) => {
          const standing = stage.state === 'current' || stage.state === 'attention'
          const facts = [stage.date && formatDate(stage.date), ...(stage.detail ? stage.detail.split(' · ') : [])].filter(Boolean)
          return (
            <li key={stage.key} className={`erp-flow-stage erp-flow-${stage.state}`} aria-current={standing ? 'step' : undefined}>
              <Marker state={stage.state} />
              <StageName stage={stage} onOpen={onOpen} />
              {facts.length > 0 && (
                <span className='erp-flow-detail'>
                  {facts.map((fact, i) => <span key={fact} className='erp-flow-fact'>{i < facts.length - 1 ? `${fact} · ` : fact}</span>)}
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <NextMove hint={flow.nextHint} onOpen={onOpen} />
    </div>
  )
}
