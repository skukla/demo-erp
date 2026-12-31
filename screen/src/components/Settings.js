import React, { useEffect, useState } from 'react'
import Frame from './Frame'
import SetupCompany from './SetupCompany'
import SetupSales from './SetupSales'
import SetupNumberSeries from './SetupNumberSeries'
import SetupSalesOrganizations from './SetupSalesOrganizations'

export default function Settings ({ api, onChanged }) {
  const [setup, setSetup] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { api.setup().then(setSetup).catch(setError) }, [api])

  async function keep (call) {
    const next = await call()
    setSetup(next)
    await onChanged()
    return next
  }

  return (
    <Frame title='Settings' error={error} loading={!setup}>
      {setup && (
        <div className='erp-settings-columns'>
          <div className='erp-settings-column'>
            <SetupCompany company={setup.company} onSave={(patch) => keep(() => api.saveSetup(patch))} />
            <SetupSales sales={setup.sales} onSave={(patch) => keep(() => api.saveSetup(patch))} />
          </div>
          <div className='erp-settings-column'>
            <SetupNumberSeries series={setup.numberSeries} onSave={(patch) => keep(() => api.saveSetup(patch))} />
            <SetupSalesOrganizations
              salesOrganizations={setup.salesOrganizations}
              onAdd={(org) => keep(() => api.addSalesOrganization(org))}
              onEdit={(code, patch) => keep(() => api.updateSalesOrganization(code, patch))}
            />
          </div>
        </div>
      )}
    </Frame>
  )
}
