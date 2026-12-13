'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'

import { CompanyActions, CompanySubtitle } from './CompanyHeader'
import { NarrativeProvider, useNarrative } from './Depth'
import SignalState, { SignalSource } from './SignalState'
import { useIdentity, useResearch, type ResearchRun } from './useCompany'
import Evidence from './tabs/Evidence'
import Overview from './tabs/Overview'
import Report from './tabs/Report'
import {
  FilingsTab, FinancialsTab, MacroTab, NewsTab, OptionsTab, RelationshipsTab, TechnicalsTab,
} from './tabs/Detail'
import Drawer from '@/components/shell/Drawer'
import { EmptyLine, StateBlock } from '@/components/system'
import { useEntitlement } from '@/components/system/Entitlement'
import Workbench from '@/components/system/Workbench'
import OrderTicket from '@/components/terminal/paper/OrderTicket'
import { companyHref } from '@/lib/context-commands'
import { fetchPaperStatus } from '@/lib/paper'
import { readResource } from '@/lib/resource'
import { publishStickyInset, workspaceRoot } from '@/lib/section-nav'
import { titleCase } from '@/lib/text'
import { useQuotes } from '@/lib/use-quotes'

export const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'report', label: 'Report' },
  { key: 'evidence', label: 'Evidence' },
  { key: 'financials', label: 'Financials' },
  { key: 'technicals', label: 'Technicals' },
  { key: 'macro', label: 'Macro' },
  { key: 'news', label: 'News' },
  { key: 'filings', label: 'Filings' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'options', label: 'Options' },
] as const

export type TabKey = (typeof TABS)[number]['key']

export function tabFrom(value: string | null): TabKey {
  return TABS.some((t) => t.key === value) ? (value as TabKey) : 'overview'
}

/** Shown in a tab that needs the research run before it can render. */
function Awaiting({ run, tab, what }: { run: ResearchRun; tab: TabKey; what: string }) {
  const label = TABS.find((t) => t.key === tab)?.label ?? 'This section'
  if (run.status === 'limited') {
    return (
      <EmptyLine label={label}>
        The {what} needs a research run, and today&apos;s free runs are used. Price and history remain available on Overview and Technicals.
      </EmptyLine>
    )
  }
  if (run.status === 'error') {
    return <EmptyLine label={label}>The {what} is unavailable because the research run did not complete. Retry from the status above.</EmptyLine>
  }
  return <StateBlock state="waking" title={`Building the ${what} from the research run`} />
}

export default function CompanyWorkspace({ ticker }: { ticker: string }) {
  const params = useSearchParams()
  const tab = tabFrom(params.get('tab'))
  const fast = params.get('fast') === '1'
  const { resolved, isPro, requestUpgrade } = useEntitlement()
  const { quotes, error: quoteError } = useQuotes([ticker])
  const quote = quotes[ticker] ?? null
  const identity = useIdentity(ticker)
  const { run, retry } = useResearch(ticker, { fast, resolved, isPro, onLimit: () => requestUpgrade('limit') })
  const researched = run.status === 'ready' ? run.analysis : null
  // The narrative at the reader's chosen depth. Only `ai` is swapped; every
  // deterministic field is the research run's own.
  const narrative = useNarrative(researched)
  const analysis = useMemo(
    () => (researched && narrative.ai !== researched.ai ? { ...researched, ai: narrative.ai } : researched),
    [researched, narrative.ai],
  )
  // Panels that read research themselves may mount only once the shared,
  // authenticated run is registered — never on a limited or failed run.
  const researchLive = run.status === 'running' || run.status === 'ready'

  const [paperConfigured, setPaperConfigured] = useState(false)
  const [paperOpen, setPaperOpen] = useState(params.get('paper') === '1')
  const [programme, setProgramme] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    fetchPaperStatus().then((s) => { if (alive) setPaperConfigured(Boolean(s.configured)) }).catch(() => {})
    return () => { alive = false }
  }, [])
  // The ticket snapshots the research programme's recorded verdict onto the
  // thesis, read from the selection artifact's own boolean: no verdict read
  // means no verdict recorded. Absent stays absent.
  useEffect(() => {
    if (!paperOpen) return undefined
    let alive = true
    readResource<{ verdict?: { passed?: boolean } }>('/api/quant/selection/EXP-007', 'artifact')
      .then((d) => {
        if (!alive || typeof d.verdict?.passed !== 'boolean') return
        setProgramme(d.verdict.passed ? 'EXP-007 · production candidate' : 'EXP-007 · no production candidate')
      })
      .catch(() => {})
    return () => { alive = false }
  }, [paperOpen])

  // Switching tabs keeps the tab bar in view rather than leaving the reader
  // halfway down the previous tab's content.
  const tabsRef = useRef<HTMLElement>(null)
  // The bar's measured height is what every anchor offset and sticky rail
  // below it is computed from.
  useEffect(() => {
    const bar = tabsRef.current
    return bar ? publishStickyInset(bar) : undefined
  }, [])
  const firstTab = useRef(true)
  useEffect(() => {
    if (firstTab.current) { firstTab.current = false; return }
    const root = workspaceRoot()
    const bar = tabsRef.current
    if (!root || !bar) return
    const offset = bar.offsetTop
    if (root.scrollTop > offset) root.scrollTo({ top: offset })
  }, [tab])

  const profile = analysis?.profile
  // The symbol search answers first, in capitals ("APPLE INC"); the title must
  // not shout and then change when the analysis arrives.
  const named = profile?.name ?? identity?.name ?? (analysis?.companyName !== ticker ? analysis?.companyName : null) ?? null
  const name = named ? titleCase(named) : null
  const counts: Partial<Record<TabKey, number>> = analysis ? {
    news: analysis.headlines.length || undefined,
    filings: analysis.filings?.filings.length || undefined,
  } : {}

  return (
    <NarrativeProvider value={narrative.control}>
    <Workbench
      title={name ?? ticker}
      subtitle={(
        <CompanySubtitle
          symbol={ticker}
          named={Boolean(name)}
          exchange={profile?.exchange ?? null}
          sector={profile?.sector ?? analysis?.sector ?? null}
          profile={profile}
        />
      )}
      actions={(
        <CompanyActions
          symbol={ticker}
          quote={quote}
          quoteError={quoteError}
          historyId={analysis?.historyId ?? null}
          onPaper={() => setPaperOpen(true)}
          paperAvailable={paperConfigured}
        />
      )}
    >
        <SignalState run={run} onRetry={retry} onUpgrade={() => requestUpgrade('limit')} />
        {run.status === 'ready' ? <SignalSource run={run} /> : null}

        {/* The sections are addresses (?tab=), so they are the Workbench's
            view tabs: links, the current one marked, pinned while scrolling. */}
        <nav ref={tabsRef} className="ws-tabs cw-tabs" aria-label={`${ticker} research sections`}>
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={companyHref(ticker, t.key)}
              scroll={false}
              replace
              className="ws-tab"
              aria-current={tab === t.key ? 'page' : undefined}
            >
              {t.label}
              {counts[t.key] ? <span className="sys-tab__count">{counts[t.key]}</span> : null}
              {tab === t.key ? <span className="ws-tab__mark" aria-hidden /> : null}
            </Link>
          ))}
        </nav>

        {tab === 'overview' ? (
          <Overview symbol={ticker} analysis={analysis} isPro={isPro} requestUpgrade={requestUpgrade} />
        ) : null}
        {tab === 'report' ? (analysis ? <Report analysis={analysis} /> : <Awaiting run={run} tab="report" what="report" />) : null}
        {tab === 'evidence' ? (analysis ? <Evidence analysis={analysis} /> : <Awaiting run={run} tab="evidence" what="evidence record" />) : null}
        {tab === 'financials' ? (researchLive ? <FinancialsTab symbol={ticker} analysis={analysis} /> : <Awaiting run={run} tab="financials" what="financials" />) : null}
        {tab === 'technicals' ? (
          researchLive
            ? <TechnicalsTab symbol={ticker} analysis={analysis} isPro={isPro} requestUpgrade={requestUpgrade} />
            : <Awaiting run={run} tab="technicals" what="technical read" />
        ) : null}
        {tab === 'macro' ? (analysis ? <MacroTab analysis={analysis} /> : <Awaiting run={run} tab="macro" what="macro context" />) : null}
        {tab === 'news' ? (analysis ? <NewsTab analysis={analysis} isPro={isPro} requestUpgrade={requestUpgrade} /> : <Awaiting run={run} tab="news" what="news record" />) : null}
        {tab === 'filings' ? (analysis ? <FilingsTab analysis={analysis} /> : <Awaiting run={run} tab="filings" what="filings record" />) : null}
        {tab === 'relationships' ? <RelationshipsTab symbol={ticker} /> : null}
        {tab === 'options' ? <OptionsTab symbol={ticker} price={quote?.price ?? null} /> : null}

        <p className="cw-disclaimer">{analysis?.disclaimer ?? 'Research and education only — not investment advice.'}</p>

      {paperConfigured ? (
        <Drawer open={paperOpen} onClose={() => setPaperOpen(false)} title={`Paper trade ${ticker}`} meta="Simulated account — no real money">
          <OrderTicket symbol={ticker} researchState={programme} onClose={() => setPaperOpen(false)} />
        </Drawer>
      ) : null}
    </Workbench>
    </NarrativeProvider>
  )
}
