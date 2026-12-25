'use client'

import { safeDecode } from '@/lib/page-title'
import { use } from 'react'

import { useIdentity } from '@/components/company/useCompany'
import IntermediateAnalysis from '@/components/intermediate/IntermediateAnalysis'
import IntermediateShell from '@/components/intermediate/IntermediateShell'
import CompanyMark from '@/components/ui/CompanyMark'
import { titleCase } from '@/lib/text'

export default function IntermediateCompanyPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = use(params)
  const symbol = safeDecode(ticker).toUpperCase()
  // The company's name and logo head the page, as on the full company page;
  // until the name is known the ticker stands in for it.
  const identity = useIdentity(symbol)
  const name = identity?.name ? titleCase(identity.name, symbol) : null
  return (
    <IntermediateShell
      title={name ?? symbol}
      mark={<CompanyMark ticker={symbol} name={name} size={52} />}
      subtitle={`${name ? `${symbol} · ` : ''}The signal, its factors and the evidence behind it`}
    >
      <IntermediateAnalysis ticker={symbol} named={Boolean(name)} />
    </IntermediateShell>
  )
}
