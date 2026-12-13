'use client'

import Link from 'next/link'

import ChartPanel from '../ChartPanel'
import Filings from '../Filings'
import MacroVisual from '../MacroVisual'
import News from '../News'
import OfficialRecord from '../OfficialRecord'
import Ownership from '../Ownership'
import CompanyEcosystem from '@/components/terminal/CompanyEcosystem'
import StreetIntelligence from '@/components/terminal/StreetIntelligence'
import TechnicalIntelligence from '@/components/terminal/TechnicalIntelligence'
import Financials from '@/components/terminal/security/Financials'
import Fundamentals2 from '@/components/terminal/security/Fundamentals2'
import MarketStats from '@/components/terminal/security/MarketStats'
import Options from '@/components/terminal/security/Options'
import Reported from '@/components/terminal/security/Reported'
import Street from '@/components/terminal/security/Street'
import { EmptyLine, Grid } from '@/components/system'
import { Toolbar } from '@/components/system/composition'
import type { Analysis } from '@/lib/types'

export function FinancialsTab({ symbol, analysis }: { symbol: string; analysis: Analysis | null }) {
  const street = analysis?.streetIntelligence ?? null
  const ownership = analysis?.ownership ?? null
  return (
    <>
      {/* Filed facts come first and stay separate from vendor-computed
          figures: one is what the company reported to the SEC, the other is
          each vendor's own arithmetic. */}
      <Financials symbol={symbol} />
      <Grid>
        <Fundamentals2 symbol={symbol} />
        <Street symbol={symbol} />
      </Grid>
      {street && ownership ? (
        <Grid>
          <StreetIntelligence block={street} />
          <Ownership ownership={ownership} />
        </Grid>
      ) : (
        <>
          {street ? <StreetIntelligence block={street} /> : null}
          {ownership ? <Ownership ownership={ownership} /> : null}
        </>
      )}
      <Reported symbol={symbol} />
    </>
  )
}

export function TechnicalsTab({ symbol, analysis, isPro, requestUpgrade }: {
  symbol: string
  analysis: Analysis | null
  isPro: boolean
  requestUpgrade: (reason?: 'limit' | 'feature') => void
}) {
  return (
    <>
      <ChartPanel symbol={symbol} isPro={isPro} requestUpgrade={requestUpgrade} height={380} title="Price and volume" />
      {analysis ? <TechnicalIntelligence block={analysis.technicalIntelligence} /> : null}
      <MarketStats symbol={symbol} />
    </>
  )
}

export function MacroTab({ analysis: a }: { analysis: Analysis }) {
  return <MacroVisual a={a} />
}

export function NewsTab({ analysis: a, isPro, requestUpgrade }: {
  analysis: Analysis
  isPro: boolean
  requestUpgrade: (reason?: 'limit' | 'feature') => void
}) {
  return (
    <News headlines={a.headlines} stream={a.newsStream} status={a.newsStatus} failed={a.newsSourcesFailed} isPro={isPro} onUpgrade={() => requestUpgrade('feature')} />
  )
}

export function FilingsTab({ analysis: a }: { analysis: Analysis }) {
  return (
    <>
      {a.filings && a.filings.filings.length ? (
        <Filings block={a.filings} />
      ) : (
        <EmptyLine label="Regulatory filings">
          EDGAR returned no recent filings for {a.ticker}. Foreign private issuers and funds often file under
          different forms or not at all. Nothing is substituted.
        </EmptyLine>
      )}
      <OfficialRecord symbol={a.ticker} />
    </>
  )
}

export function RelationshipsTab({ symbol }: { symbol: string }) {
  return (
    <>
      <Toolbar>
        <Link className="sys-btn" href={`/terminal/graph?symbols=${encodeURIComponent(symbol)}`}>Open in the knowledge graph</Link>
        <Link className="sys-btn sys-btn--ghost" href={`/terminal/graph/explore?node=${encodeURIComponent(`company:${symbol}`)}`}>Explore outward from {symbol}</Link>
      </Toolbar>
      <CompanyEcosystem ticker={symbol} />
    </>
  )
}

export function OptionsTab({ symbol, price }: { symbol: string; price: number | null }) {
  return <Options symbol={symbol} underlyingPrice={price} />
}
