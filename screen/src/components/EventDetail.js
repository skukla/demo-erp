import React from 'react'
import { ActionButton, Heading, Text, View, Flex, StatusLight } from '@adobe/react-spectrum'
import ChevronLeft from '@spectrum-icons/workflow/ChevronLeft'
import { formatStamp } from '../formatStamp'

function Field ({ label, children }) {
  return (
    <Flex direction='column' marginBottom='size-200'>
      <Text UNSAFE_className='erp-field-label'>{label}</Text>
      <Text>{children}</Text>
    </Flex>
  )
}

export default function EventDetail ({ entry, state, onBack }) {
  const incoming = entry.direction === 'in'
  return (
    <>
      <ActionButton isQuiet onPress={onBack} marginBottom='size-150'>
        <ChevronLeft />
        <Text>Events</Text>
      </ActionButton>
      <Heading level={2} marginTop={0}>{(entry.describe && entry.describe.name) || entry.type || entry.event}</Heading>
      {entry.describe && entry.describe.text && <Field label='What happened'>{entry.describe.text}</Field>}
      {incoming && entry.origin
        ? <Field label='From'>{[entry.origin.system, entry.origin.document].filter(Boolean).join(': ')}</Field>
        : <Field label='Event'>{entry.type || entry.event}</Field>}
      <Field label='Direction'>{incoming ? '← Inbound, from the web shop integration' : '→ Outbound, to the web shop integration'}</Field>
      <Field label='When'>{formatStamp(entry.at)} ({entry.at})</Field>
      <Field label='Status'><StatusLight variant={state.variant}>{state.text}</StatusLight></Field>
      {incoming && <Field label='What the ERP did'>{entry.summary}</Field>}
      {!incoming && entry.lastError && <Field label='Last error'>{entry.lastError}</Field>}
      <Field label={incoming ? 'Sender\'s message id' : 'Message id'}>
        {incoming ? (entry.eventId || 'not given by the sender') : entry._id}
      </Field>
      <Field label='Journal entry'>{entry._id}</Field>
      <Text UNSAFE_className='erp-field-label'>Payload</Text>
      <View backgroundColor='gray-100' borderRadius='regular' padding='size-150' marginTop='size-50' overflow='auto'>
        <pre style={{ margin: 0, fontSize: '12px', whiteSpace: 'pre-wrap' }}>{JSON.stringify(entry.data ?? entry.value, null, 2)}</pre>
      </View>
    </>
  )
}
