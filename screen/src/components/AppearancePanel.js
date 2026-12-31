import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, ButtonGroup, Content, Dialog, Divider, Flex, Heading, InlineAlert, Radio, RadioGroup, Text } from '@adobe/react-spectrum'
import { LOGOS, PALETTES, THEMES } from '../design/palette'
import { NOTHING_PICKED, lookOf, withPart, withTheme } from './appearanceChoice'
import Logo from './Logo'
import { toastSaved } from './toast'

const NAV_LABELS = { rail: 'Side rail', top: 'Top band' }

const sameLook = (a, b) => a.palette === b.palette && a.logo === b.logo && a.nav === b.nav

function ThemeCard ({ id, theme, chosen, onChoose }) {
  const { tokens } = PALETTES[theme.palette]
  return (
    <button
      type='button'
      className='erp-theme-card'
      aria-pressed={chosen}
      onClick={() => onChoose(id)}
    >
      <span className='erp-theme-band' style={{ background: tokens['--shell'], color: tokens['--shell-ink'] }}>
        <Logo logo={theme.logo} name={theme.label} size={20} />
      </span>
      <span className='erp-theme-swatches'>
        <i style={{ background: tokens['--accent'] }} />
        <i style={{ background: tokens['--accent-edge'] }} />
        <i style={{ background: tokens['--accent-tint'] }} />
      </span>
      <span className='erp-theme-name'>{theme.label}</span>
      <span className='erp-theme-detail'>{PALETTES[theme.palette].label} · {NAV_LABELS[theme.nav]}</span>
    </button>
  )
}

export default function AppearancePanel ({ api, name, saved, onPreview, onChanged, close }) {
  const [choice, setChoice] = useState(NOTHING_PICKED)
  const [refusal, setRefusal] = useState(null)
  const [saving, setSaving] = useState(false)
  const look = useMemo(() => lookOf(choice, saved), [choice, saved])

  useEffect(() => { onPreview(look) }, [look, onPreview])
  useEffect(() => () => onPreview(null), [onPreview])

  const pick = useCallback((next) => { setRefusal(null); setChoice(next) }, [])

  async function save () {
    setSaving(true)
    try {
      await api.saveAppearance(choice)
      await onChanged()
      toastSaved('Appearance saved')
      close()
    } catch (e) {
      setRefusal(e.message)
      setSaving(false)
    }
  }

  return (
    <Dialog width={840}>
      <Heading>Appearance</Heading>
      <Divider />
      <Content>
        {refusal && (
          <InlineAlert variant='negative' marginBottom='size-200'>
            <Heading>Not saved</Heading>
            <Content>{refusal}</Content>
          </InlineAlert>
        )}
        <Flex direction='column' gap='size-300'>
          <Text>How this screen looks. Nothing here changes its records.</Text>
          <div className='erp-setting'>
            <p className='erp-field-label'>Themes</p>
            <div className='erp-theme-cards'>
              {Object.entries(THEMES).map(([id, theme]) => (
                <ThemeCard key={id} id={id} theme={theme} chosen={sameLook(look, theme)} onChoose={(t) => pick(withTheme(t))} />
              ))}
            </div>
          </div>
          <div className='erp-setting'>
            <p className='erp-field-label'>Color</p>
            <div className='erp-swatch-row'>
              {Object.entries(PALETTES).map(([id, { label, tokens }]) => (
                <button
                  key={id}
                  type='button'
                  className='erp-swatch'
                  aria-pressed={look.palette === id}
                  aria-label={label}
                  title={label}
                  onClick={() => pick(withPart(choice, 'palette', id))}
                  style={{ background: tokens['--accent'] }}
                />
              ))}
            </div>
          </div>
          <div className='erp-setting'>
            <p className='erp-field-label'>Logo</p>
            <div className='erp-mark-row'>
              {LOGOS.map((id) => (
                <button
                  key={id}
                  type='button'
                  className='erp-mark'
                  aria-pressed={look.logo === id}
                  aria-label={id}
                  title={id}
                  onClick={() => pick(withPart(choice, 'logo', id))}
                >
                  <Logo logo={id} name={name} size={24} />
                </button>
              ))}
            </div>
          </div>
          <RadioGroup
            label='Navigation'
            orientation='horizontal'
            value={look.nav}
            onChange={(nav) => pick(withPart(choice, 'nav', nav))}
          >
            {Object.entries(NAV_LABELS).map(([id, label]) => <Radio key={id} value={id}>{label}</Radio>)}
          </RadioGroup>
        </Flex>
      </Content>
      <ButtonGroup>
        <Button variant='secondary' onPress={close} isDisabled={saving}>Cancel</Button>
        <Button variant='accent' onPress={save} isPending={saving} isDisabled={sameLook(look, saved)}>Save</Button>
      </ButtonGroup>
    </Dialog>
  )
}
