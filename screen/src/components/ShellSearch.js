import React, { useEffect, useRef, useState } from 'react'
import { ComboBox, Item, Text } from '@adobe/react-spectrum'
import { LIST_OF } from './Home'

const ASK_AFTER_MS = 250
const SEARCHING = { id: 'searching', title: 'Searching…', placeholder: true }
const NOTHING = { id: 'nothing', title: 'Nothing matches', placeholder: true }
const PLACEHOLDERS = [SEARCHING.id, NOTHING.id]

export default function ShellSearch ({ api, onOpen }) {
  const [text, setText] = useState('')
  const [items, setItems] = useState([])
  const timer = useRef(null)
  const asked = useRef('')

  useEffect(() => {
    clearTimeout(timer.current)
    const q = text.trim()
    if (q.length < 2) { setItems([]); return undefined }
    setItems([SEARCHING])
    timer.current = setTimeout(async () => {
      asked.current = q
      try {
        const answer = await api.search(q)
        if (asked.current !== q) return
        const found = (answer.items || []).map((r) => ({ ...r, id: `${r.kind}:${r.number}` }))
        setItems(found.length > 0 ? found : [NOTHING])
      } catch (e) {
        if (asked.current === q) setItems([NOTHING])
      }
    }, ASK_AFTER_MS)
    return () => clearTimeout(timer.current)
  }, [text, api])

  return (
    <div className='erp-shell-search'>
      <ComboBox
        aria-label='Search the ERP'
        placeholder='Search orders, products, customers'
        items={items}
        disabledKeys={PLACEHOLDERS}
        inputValue={text}
        onInputChange={setText}
        selectedKey={null}
        onSelectionChange={(key) => {
          const hit = items.find((i) => i.id === key)
          if (!hit || hit.placeholder) return
          setText('')
          setItems([])
          onOpen(LIST_OF[hit.kind], { open: hit.number })
        }}
        allowsCustomValue
        menuTrigger='input'
        loadingState='idle'
        width='100%'
      >
        {(item) => (
          <Item key={item.id} textValue={item.title}>
            <Text>{item.title}</Text>
            {item.subtitle && <Text slot='description'>{item.subtitle}</Text>}
          </Item>
        )}
      </ComboBox>
    </div>
  )
}
