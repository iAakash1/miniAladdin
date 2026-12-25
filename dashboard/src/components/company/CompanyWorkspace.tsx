'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { CompanyActions, CompanySubtitle } from './CompanyHeader'
import { NarrativeProvider, useNarrative } from './Depth'
import SignalState, { SignalSource } from './SignalState'
import { verdictWord } from './derive'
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
import CompanyMark from '@/components/ui/CompanyMark'
import { SignalWord } from '@/components/ui/DataMarks'
import { companyHref } from '@/lib/context-commands'
import { companyNews } from '@/lib/news/listings'
import { fetchPaperStatus } from '@/lib/paper'
import { readResource } from '@/lib/resource'
import { publishStickyInset, workspaceRoot } from '@/lib/section-nav'
import { format } from '@/lib/quantity'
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

/** Shown in place of what a research run would fill in, when there is none. */
function Awaiting({ run, tab, label: own, what }: { run: ResearchRun; tab: TabKey; label?: string; what: string }) {
  const label = own ?? TABS.find((t) => t.key === tab)?.label ?? 'This section'
  if (run.status === 'limited') {
    return (
      // The limit itself is explained once, in the status above every tab.
      <EmptyLine label={label}>
        The {what} {what.endsWith('s') ? 'appear' : 'appears'} after a research run.
        {tab === 'overview' ? null : ' The price and its history are on Overview.'}
      </EmptyLine>
    )
  }
  if (run.status === 'error') {
    return <EmptyLine label={label}>The research run did not complete, so there is nothing to show for the {what}. Retry from the status above.</EmptyLine>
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
  // The bar takes over the company's name, price and signal once the page's
  // head has scrolled out of view.
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const root = workspaceRoot()
    const head = root?.querySelector('.ws-head')
    if (!root || !head) return undefined
    const io = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), { root, threshold: 0 })
    io.observe(head)
    return () => io.disconnect()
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
  // Where the bar scrolls sideways (a narrow screen), the current tab is kept
  // in it, including one opened from a link.
  useEffect(() => {
    const bar = tabsRef.current
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!bar || !current) return
    const start = current.offsetLeft
    const end = start + current.offsetWidth
    if (start < bar.scrollLeft) bar.scrollLeft = Math.max(0, start - 16)
    else if (end > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = end - bar.clientWidth + 16
  }, [tab])

  const profile = analysis?.profile
  // The symbol search answers first, in capitals ("APPLE INC"); the title must
  // not shout and then change when the analysis arrives.
  const named = profile?.name ?? identity?.name ?? (analysis?.companyName !== ticker ? analysis?.companyName : null) ?? null
  const name = named ? titleCase(named, ticker) : null
  // With no run coming, its panels are one sentence rather than loading for good.
  const noRun: ReactNode = run.status === 'limited' || run.status === 'error'
    ? <Awaiting run={run} tab="overview" label="Analysis" what="signal, its reasons and the company figures" />
    : null
  const counts: Partial<Record<TabKey, number>> = analysis ? {
    news: companyNews(analysis.headlines).stories.length || undefined,
    filings: analysis.filings?.filings.length || undefined,
  } : {}

  return (
    <NarrativeProvider value={narrative.control}>
    <Workbench
      title={name ?? ticker}
      mark={<CompanyMark ticker={ticker} name={name} size={52} />}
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
          <div className="cw-tabs__id" data-visible={compact ? '' : undefined} aria-hidden={!compact}>
            <CompanyMark ticker={ticker} size={20} />
            <b>{ticker}</b>
            {quote?.price !== null && quote?.price !== undefined ? <span className="sys-num">${format(quote.price, 'currency').text}</span> : null}
            {analysis ? <SignalWord signal={verdictWord(analysis.riskAdjusted)} /> : null}
          </div>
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
          <Overview symbol={ticker} analysis={analysis} noRun={noRun} isPro={isPro} requestUpgrade={requestUpgrade} />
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
