'use client'

import { safeDecode } from '@/lib/page-title'
import { use, useState } from 'react'

import BeginnerAnalysis from '@/components/beginner/BeginnerAnalysis'
import SimpleShell from '@/components/beginner/SimpleShell'
import { companyTitle, useIdentity } from '@/components/company/useCompany'
import CompanyMark from '@/components/ui/CompanyMark'
import type { Analysis } from '@/lib/types'

export default function BeginnerCompanyPage(
  { params }: { params: Promise<{ ticker: string }> },
) {
  const { ticker } = use(params)
  const symbol = safeDecode(ticker).toUpperCase()
  // The company's name and logo head the page, named as the full company page
  // names it; until the name is known the ticker stands in for it.
  const identity = useIdentity(symbol)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const name = companyTitle(symbol, identity, analysis)

  return (
    <SimpleShell
      title={name ?? symbol}
      mark={<CompanyMark ticker={symbol} name={name} size={52} />}
      subtitle={`${name ? `${symbol} · ` : ''}What the model thinks, in plain words`}
    >
      <BeginnerAnalysis ticker={symbol} named={Boolean(name)} onAnalysis={setAnalysis} />
    </SimpleShell>
  )
}
