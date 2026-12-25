'use client'

import { safeDecode } from '@/lib/page-title'
import { use } from 'react'

import BeginnerAnalysis from '@/components/beginner/BeginnerAnalysis'
import SimpleShell from '@/components/beginner/SimpleShell'
import { useIdentity } from '@/components/company/useCompany'
import CompanyMark from '@/components/ui/CompanyMark'
import { titleCase } from '@/lib/text'

export default function BeginnerCompanyPage(
  { params }: { params: Promise<{ ticker: string }> },
) {
  const { ticker } = use(params)
  const symbol = safeDecode(ticker).toUpperCase()
  // The company's name and logo head the page, as on the full company page;
  // until the name is known the ticker stands in for it.
  const identity = useIdentity(symbol)
  const name = identity?.name ? titleCase(identity.name, symbol) : null

  return (
    <SimpleShell
      title={name ?? symbol}
      mark={<CompanyMark ticker={symbol} name={name} size={52} />}
      subtitle={`${name ? `${symbol} · ` : ''}What the model thinks, in plain words`}
    >
      <BeginnerAnalysis ticker={symbol} named={Boolean(name)} />
    </SimpleShell>
  )
}
