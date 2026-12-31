import React from 'react'
import { ActionButton, Content, Heading, InlineAlert, Text } from '@adobe/react-spectrum'
import ChevronLeft from '@spectrum-icons/workflow/ChevronLeft'
import PageLoading from './PageLoading'

export function BackButton ({ label, onBack, marginBottom = 'size-150' }) {
  return (
    <ActionButton isQuiet onPress={onBack} marginBottom={marginBottom}>
      <ChevronLeft />
      <Text>{label}</Text>
    </ActionButton>
  )
}

export default function DocumentPage ({ backLabel, onBack, title, subtitle, actions, error, loading, children }) {
  return (
    <>
      {loading && !error && (
        <>
          <BackButton label={backLabel} onBack={onBack} />
          <PageLoading />
        </>
      )}
      {!loading && (
        <div className='erp-page-header'>
          <div className='erp-page-back'>
            <BackButton label={backLabel} onBack={onBack} marginBottom={0} />
          </div>
          <div>
            <Heading level={1} marginY={0}>{title}</Heading>
            {subtitle && <Text UNSAFE_className='erp-subtle'>{subtitle}</Text>}
          </div>
          {actions && <div className='erp-page-actions'>{actions}</div>}
        </div>
      )}
      {error && (
        <InlineAlert variant='negative' marginBottom='size-200'>
          <Heading>Something went wrong</Heading>
          <Content>{error.message}</Content>
        </InlineAlert>
      )}
      {!loading && children}
    </>
  )
}
