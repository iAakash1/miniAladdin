'use client'

import { safeDecode } from '@/lib/page-title'
import { use } from 'react'

import IntermediateAnalysis from '@/components/intermediate/IntermediateAnalysis'
import IntermediateShell from '@/components/intermediate/IntermediateShell'

export default function IntermediateCompanyPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = use(params)
  const symbol = safeDecode(ticker).toUpperCase()
  return (
    <IntermediateShell title={symbol} subtitle="The signal, its factors and the evidence behind it">
      <IntermediateAnalysis ticker={symbol} />
    </IntermediateShell>
  )
}
