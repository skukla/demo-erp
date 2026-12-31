import React from 'react'
import { Heading, InlineAlert, Content } from '@adobe/react-spectrum'
import PageLoading from './PageLoading'

export default function Frame ({ title, error, loading, children, actions }) {
  return (
    <>
      <div className='erp-page-header'>
        <Heading level={1} marginY={0}>{title}</Heading>
        {actions && <div className='erp-page-actions'>{actions}</div>}
      </div>
      {error && (
        <InlineAlert variant='negative' marginBottom='size-200'>
          <Heading>Something went wrong</Heading>
          <Content>{error.message}</Content>
        </InlineAlert>
      )}
      {loading ? <PageLoading /> : children}
    </>
  )
}
