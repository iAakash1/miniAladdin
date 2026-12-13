'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import PerformanceLeaders from '@/components/beginner/PerformanceLeaders'
import TopIdeas from '@/components/beginner/TopIdeas'
import TrendingNow from '@/components/beginner/TrendingNow'
import IntermediateShell from '@/components/intermediate/IntermediateShell'
import MarketBand from '@/components/terminal/home/MarketBand'
import SectorLeaders from '@/components/terminal/home/SectorLeaders'
import { Panel, Prose } from '@/components/system'

export default function IntermediateHome() {
  const router = useRouter()
  const [symbol, setSymbol] = useState('')

  function search(event: React.FormEvent) {
    event.preventDefault()
    const clean = symbol.trim().toUpperCase()
    if (clean) router.push(`/intermediate/company/${encodeURIComponent(clean)}`)
  }

  return (
    <IntermediateShell title="Home" subtitle="Signals, factors and evidence, one company at a time">
      <Panel title="Look up a company">
        <form onSubmit={search} className="bg__search" role="search" aria-label="Look up a company">
          <label htmlFor="int-symbol" className="visually-hidden">Ticker symbol</label>
          <input
            id="int-symbol"
            className="sys-input"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
            placeholder="Ticker, e.g. MSFT"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="sys-btn sys-btn--primary">Analyze</button>
        </form>
        <Prose>One scorecard, with factor contributions, validation and traceable evidence.</Prose>
      </Panel>
      <MarketBand />
      <SectorLeaders companyHref={(s) => `/intermediate/company/${encodeURIComponent(s)}`} />
      <TopIdeas limit={6} mode="intermediate" />
      <PerformanceLeaders limit={6} mode="intermediate" />
      <TrendingNow limit={6} mode="intermediate" />
    </IntermediateShell>
  )
}
