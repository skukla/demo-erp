import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Flex, SearchField, Text } from '@adobe/react-spectrum'
import { applyView } from '../gridView'

export function useGridView (rows, grid) {
  const [text, setText] = useState('')
  const [sort, setSort] = useState(grid.sort || {})
  const items = useMemo(
    () => applyView(rows, { fields: grid.fields, values: grid.values, text, sort }),
    [rows, grid, text, sort]
  )
  return {
    items,
    shown: items.length,
    total: (rows || []).length,
    searchProps: { value: text, onChange: setText },
    tableProps: { sortDescriptor: sort.column ? sort : undefined, onSortChange: setSort }
  }
}

function usePlaceholderFit (placeholder) {
  const ref = useRef(null)
  const [width, setWidth] = useState()
  useLayoutEffect(() => {
    const input = ref.current?.querySelector('input')
    if (!input) return
    const css = getComputedStyle(input)
    const context = document.createElement('canvas').getContext('2d')
    if (!context) return
    context.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`
    const text = context.measureText(placeholder).width
    const room = input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    const around = ref.current.offsetWidth - room
    setWidth(Math.ceil(text + around + 4))
  }, [placeholder])
  return { ref, style: width ? { minWidth: width } : undefined }
}

export function GridSearch ({ placeholder, view, children }) {
  const fit = usePlaceholderFit(placeholder)
  return (
    <Flex alignItems='end' gap='size-200' marginTop='size-200' wrap>
      <div className='erp-search' ref={fit.ref} style={fit.style}>
        <SearchField label='Search' placeholder={placeholder} width='100%' {...view.searchProps} />
      </div>
      {children}
      {view.shown !== view.total && (
        <Text marginBottom='size-100'>{view.shown} of {view.total}</Text>
      )}
    </Flex>
  )
}
