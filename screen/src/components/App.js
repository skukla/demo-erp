import React, { useEffect, useState, useCallback } from 'react'
import {
  Provider, defaultTheme, ActionButton, InlineAlert, Heading, Content, ToastContainer,
  MenuTrigger, Menu, Item, Text
} from '@adobe/react-spectrum'
import { makeApi } from '../api'
import { routeFromHash, hashFor } from '../pageRoute'
import { setDefaultCurrency } from '../money'
import { RAIL_COUNTS } from '../../../lib/cues'
import { applyPalette, DEFAULT_APPEARANCE } from '../design/palette'
import Logo from './Logo'
import Home from './Home'
import ShellSearch from './ShellSearch'
import UserMenu from './UserMenu'
import Products from './Products'
import Warehouses from './Warehouses'
import Partners from './Partners'
import Orders from './Orders'
import Shipments from './Shipments'
import Invoices from './Invoices'
import Returns from './Returns'
import CreditMemos from './CreditMemos'
import Payments from './Payments'
import Pricing from './Pricing'
import Contracts from './Contracts'
import PriceGroups from './PriceGroups'
import Settings from './Settings'
import Events from './Events'

const AREAS = [
  { group: null, items: [{ key: 'home', label: 'Home', Component: Home }] },
  {
    group: 'Sales',
    items: [
      { key: 'orders', label: 'Sales Orders', Component: Orders },
      { key: 'shipments', label: 'Shipments', Component: Shipments },
      { key: 'invoices', label: 'Invoices', Component: Invoices },
      { key: 'returns', label: 'Returns', Component: Returns },
      { key: 'creditMemos', label: 'Credit Memos', Component: CreditMemos },
      { key: 'payments', label: 'Payments', Component: Payments }
    ]
  },
  {
    group: 'Master Data',
    items: [
      { key: 'products', label: 'Products', Component: Products },
      { key: 'warehouses', label: 'Warehouses', Component: Warehouses },
      { key: 'partners', label: 'Customers', Component: Partners },
      { key: 'contracts', label: 'Price Lists', Component: Contracts },
      { key: 'priceGroups', label: 'Price Groups', Component: PriceGroups },
      { key: 'pricing', label: 'Pricing', Component: Pricing }
    ]
  },
  { group: 'Monitoring', items: [{ key: 'events', label: 'Event Journal', Component: Events }] },
  { group: null, footer: true, items: [{ key: 'settings', label: 'Settings', Component: Settings }] }
]

const PAGES = AREAS.flatMap((area) => area.items)

const FALLBACK_NAME = 'ERP'

const AFTER_WINDOW_MS = 1000

const PAGE_KEYS = PAGES.map((p) => p.key)
const DEFAULT_PAGE = 'home'
const routeOf = (hash) => {
  const { page, query } = routeFromHash(hash, PAGE_KEYS)
  return { page: page || DEFAULT_PAGE, query }
}

function railCount (key, work) {
  const cues = RAIL_COUNTS[key]
  if (!cues || !work || !work.counts) return 0
  return cues.reduce((sum, cue) => sum + (work.counts[cue] || 0), 0)
}

export default function App ({ screenKey, api: given }) {
  const [route, setRoute] = useState(() => routeOf(window.location.hash))
  const { page, query } = route
  const [preview, setPreview] = useState(null)
  const [visit, setVisit] = useState(0)
  const [reloading, setReloading] = useState(false)
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)
  const api = React.useMemo(() => given || makeApi(screenKey), [given, screenKey])
  const ready = Boolean(screenKey || given)

  const refreshHealth = useCallback(async () => {
    try {
      const next = await api.health()
      setDefaultCurrency(next.currency)
      setHealth(next)
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [api])

  useEffect(() => { if (ready) refreshHealth() }, [ready, refreshHealth])

  const until = health && health.maintenance && health.maintenance.until
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(refreshHealth, Math.max(0, Date.parse(until) - Date.now()) + AFTER_WINDOW_MS)
    return () => clearTimeout(timer)
  }, [until, refreshHealth])

  useEffect(() => {
    const follow = () => setRoute(routeOf(window.location.hash))
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])

  const openPage = useCallback((key, next = {}) => {
    setRoute({ page: key, query: next })
    const wanted = hashFor(key, next)
    if (window.location.hash.replace(/^#/, '') !== wanted) {
      window.location.hash = wanted
    }
  }, [])

  const revisit = useCallback(async () => {
    setVisit((n) => n + 1)
    setReloading(true)
    await refreshHealth()
    setReloading(false)
  }, [refreshHealth])

  const active = PAGES.find((p) => p.key === page) || PAGES[0]
  const saved = (health && health.appearance) || DEFAULT_APPEARANCE
  const look = preview || saved
  const shape = look.nav
  const name = health ? health.displayName : FALLBACK_NAME
  useEffect(() => { applyPalette(look.palette) }, [look.palette])
  return (
    <Provider theme={defaultTheme} colorScheme='light' height='100vh'>
      <div className='erp-shell'>
        <header className='erp-shellbar'>
          <Logo logo={look.logo} name={name} />
          <span className='erp-shellbar-name'>{name}</span>
          {ready && <ShellSearch api={api} onOpen={openPage} />}
          {ready && <UserMenu api={api} name={name} saved={saved} onPreview={setPreview} onChanged={refreshHealth} />}
        </header>
        {shape === 'top' && (
          <nav className='erp-topnav' aria-label='Areas'>
            {AREAS.map((area) => (area.group === null
              ? area.items.map((p) => (
                <button
                  className='erp-topnav-item'
                  type='button'
                  key={p.key}
                  aria-current={p.key === page ? 'page' : undefined}
                  onClick={() => { openPage(p.key); revisit() }}
                >
                  {p.label}
                </button>
                ))
              : (
                <MenuTrigger key={area.group}>
                  <ActionButton
                    isQuiet
                    UNSAFE_className='erp-topnav-item'
                    aria-current={area.items.some((p) => p.key === page) ? 'page' : undefined}
                  >
                    {area.group}
                  </ActionButton>
                  <Menu onAction={(key) => { openPage(String(key)); revisit() }}>
                    {area.items.map((p) => <Item key={p.key}>{p.label}</Item>)}
                  </Menu>
                </MenuTrigger>
                )
            ))}
          </nav>
        )}
        <div className='erp-app'>
        {shape === 'rail' && (
        <nav className='erp-rail' aria-label='Areas'>
          {AREAS.map((area) => (
            <div
              className={area.footer ? 'erp-rail-group erp-rail-footer' : 'erp-rail-group'}
              key={area.group || (area.footer ? 'footer' : 'home')}
            >
              {area.group && <p className='erp-rail-group-name'>{area.group}</p>}
              <div className='erp-rail-items'>
                {area.items.map((p) => (
                  <ActionButton
                    key={p.key}
                    isQuiet
                    aria-current={p.key === page ? 'page' : undefined}
                    onPress={() => { openPage(p.key); revisit() }}
                  >
                    <Text>
                      {p.label}
                      {railCount(p.key, health && health.work) > 0 && (
                        <span className='erp-rail-count' aria-label={`${railCount(p.key, health && health.work)} waiting`}>{railCount(p.key, health && health.work)}</span>
                      )}
                    </Text>
                  </ActionButton>
                ))}
              </div>
            </div>
          ))}
        </nav>
        )}
        <div className='erp-content'>
          {!ready && (
            <InlineAlert variant='info'>
              <Heading>Open the ERP from Demo Builder</Heading>
              <Content>This address needs the key in the link Demo Builder opens. On the project's Integrations page, choose Open ERP.</Content>
            </InlineAlert>
          )}
          {ready && error && (
            <InlineAlert variant='negative' marginBottom='size-300'>
              <Heading>The ERP did not answer</Heading>
              <Content>{error.message}</Content>
            </InlineAlert>
          )}
          {ready && health && health.maintenance && (
            <InlineAlert variant='notice' marginBottom='size-300' UNSAFE_className='erp-maintenance-banner'>
              <Heading>In maintenance</Heading>
              <Content>{health.maintenance.message} Until then its interfaces answer that it is unavailable.</Content>
            </InlineAlert>
          )}
          {ready && (
            <active.Component
              key={`${active.key}:${visit}:${hashFor(active.key, query)}`}
              api={api}
              query={query}
              health={health}
              reloading={reloading}
              onChanged={refreshHealth}
              onNavigate={openPage}
            />
          )}
          </div>
        </div>
      </div>
      <ToastContainer placement='top' />
    </Provider>
  )
}
