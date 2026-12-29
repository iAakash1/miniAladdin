'use client'

import { safeDecode } from '@/lib/page-title'
import { use, useState } from 'react'

import { companyTitle, useIdentity } from '@/components/company/useCompany'
import IntermediateAnalysis from '@/components/intermediate/IntermediateAnalysis'
import IntermediateShell from '@/components/intermediate/IntermediateShell'
import CompanyMark from '@/components/ui/CompanyMark'
import type { Analysis } from '@/lib/types'

export default function IntermediateCompanyPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = use(params)
  const symbol = safeDecode(ticker).toUpperCase()
  // The company's name and logo head the page, named as the full company page
  // names it; until the name is known the ticker stands in for it.
  const identity = useIdentity(symbol)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const name = companyTitle(symbol, identity, analysis)
  return (
    <IntermediateShell
      title={name ?? symbol}
      mark={<CompanyMark ticker={symbol} name={name} size={52} />}
      subtitle={`${name ? `${symbol} · ` : ''}The signal, its factors and the evidence behind it`}
    >
      <IntermediateAnalysis ticker={symbol} named={Boolean(name)} onAnalysis={setAnalysis} />
    </IntermediateShell>
  )
}
