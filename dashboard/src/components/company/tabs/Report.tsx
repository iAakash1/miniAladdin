'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { newsItem } from '../Activity'
import { SeriesUnavailable } from '../ChartPanel'
import { DepthControl, DepthStatus } from '../Depth'
import { FilingDoc, groupOf } from '../Filings'
import PriceChart from '../PriceChart'
import { Cites, Lead, SynthesisMeta, citationIndex, sourceLabel, synthesisStatus } from '../Synthesis'
import { DeterministicConclusion, FactorTable, Table } from '../Conclusion'
import { Diverging } from '../Panels'
import { FAMILY_LABEL, FAMILY_ORDER, familyScore, providerSet } from '../derive'
import { usePriceSeries } from '../useCompany'
import { Panel } from '@/components/system'
import { evidenceUnit, evidenceValue, plainWords } from '@/components/system/state-meaning'
import { useEntitlement } from '@/components/system/Entitlement'
import Timeline from '@/components/visual/Timeline'
import { READING_GAP, currentSectionId, pinnedSection, scrollToSection, stickyInset, workspaceRoot } from '@/lib/section-nav'
import { ordinal, fmtSigned } from '@/lib/format'
import type { Analysis } from '@/lib/types'
import { sourceName } from '@/lib/sources'
import { companyNews, spokenList } from '@/lib/news/listings'
import { engineVersion } from '@/lib/text'

/** Height of the sticky tab bar the report scrolls beneath. */
/** Where a section's heading settles: below the measured sticky bar. The
 *  fallback matches the bar's single-row height for the first paint. */
const anchorOffset = () => (stickyInset() || 36) + READING_GAP

interface SectionDef { id: string; label: string }

const KIND_LABEL = {
  deterministic: 'computed by the engine',
  synthesis: 'written by a language model from the cited evidence',
  source: 'filed by the company',
} as const

/** One section of the report: a Panel the outline can scroll to. */
function Section({ id, title, kind, subtitle, actions, children }: {
  id: string
  title: string
  /** Whether the section is deterministic output, generated explanation or a primary source. */
  kind?: keyof typeof KIND_LABEL
  /** Overrides the kind's line. */
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div id={id} className="rp-section">
      <Panel title={title} subtitle={subtitle ?? (kind ? KIND_LABEL[kind] : undefined)} actions={actions}>
        {children}
      </Panel>
    </div>
  )
}

/** A passage a language model wrote, inside a section the engine computed. */
function Written({ children }: { children: ReactNode }) {
  return (
    <div className="rp-written">
      <p className="sys-meta">Written by a language model from the cited evidence</p>
      {children}
    </div>
  )
}

/** The reading line: just below where a picked heading arrives. */
const readingLine = () => anchorOffset() + 24

type Pin = { id: string; target: number; until: number } | null

function useSpy(ids: string[]): { current: string | null; pin: (id: string, target: number | null) => void } {
  const [current, setCurrent] = useState<string | null>(ids[0] ?? null)
  const pinRef = useRef<Pin>(null)
  useEffect(() => {
    const root = workspaceRoot()
    if (!root || !ids.length) return undefined
    let frame = 0
    const measure = () => {
      frame = 0
      const pinned = pinnedSection(pinRef.current, root.scrollTop, Date.now())
      if (pinned) { setCurrent(pinned); return }
      pinRef.current = null
      const rootTop = root.getBoundingClientRect().top
      const tops = ids
        .map((id) => {
          const el = document.getElementById(id)
          return el ? { id, top: el.getBoundingClientRect().top - rootTop } : null
        })
        .filter((x): x is { id: string; top: number } => x !== null)
      // At the very bottom the last section is current even if short.
      const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 4
      setCurrent(atEnd ? ids[ids.length - 1] : currentSectionId(tops, readingLine()))
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(measure) }
    measure()
    root.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      root.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [ids])
  const pin = (id: string, target: number | null) => {
    if (target === null) return
    pinRef.current = { id, target, until: Date.now() + 900 }
    setCurrent(id)
  }
  return { current, pin }
}

function Outline({ sections, current, onPick }: {
  sections: SectionDef[]
  current: string | null
  onPick: (id: string, target: number | null) => void
}) {
  return (
    <nav className="rp-outline" aria-label="Report sections">
      <p className="sys-label">Contents</p>
      <ol>
        {sections.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={current === s.id ? 'location' : undefined}
              onClick={(e) => {
                e.preventDefault()
                onPick(s.id, scrollToSection(s.id, anchorOffset()))
                window.history.replaceState(null, '', `#${s.id}`)
              }}
            >
              <span className="rp-outline__n">{String(i + 1).padStart(2, '0')}</span>
              {s.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

const signed = (v: number, d = 3) => fmtSigned(v, d)
const pct = (v: number | undefined, d = 1) => (v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`)
const mult = (v: number | undefined, d = 1) => (v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}×`)
function money(v: number): string {
  const a = Math.abs(v)
  if (a >= 1e12) return `${(v / 1e12).toFixed(2)}T`
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  return v.toLocaleString('en-US')
}

/** Figure 1: the price the report is written against. */
function PriceFigure({ a }: { a: Analysis }) {
  const { series, loading } = usePriceSeries(a.ticker, '3mo')
  const points = series?.points ?? []
  if (loading) return <div className="sys-skeleton rp-figure__skeleton" role="status" aria-label="Loading price history" />
  if (points.length < 2) return <div className="rp-figure"><SeriesUnavailable series={series} /></div>
  const first = points[0].close
  const last = points[points.length - 1].close
  const change = first ? ((last - first) / first) * 100 : null
  const closes = points.map((p) => p.close)
  return (
    <figure className="rp-figure">
      <PriceChart points={points} height={240} label={`${a.ticker} daily close and volume, three months`} />
      <figcaption>
        <b>Figure 1.</b> {a.ticker} daily close and volume over three months ({points.length} sessions
        {series?.source ? `, ${sourceName(series.source)}` : ''}). Range {Math.min(...closes).toFixed(2)}–{Math.max(...closes).toFixed(2)}
        {change !== null ? `, ${fmtSigned(change, 1)}% over the window` : ''}.
      </figcaption>
    </figure>
  )
}

/** When and how the run was made: the report's provenance in one line. */
function runLine(a: Analysis): string {
  return [
    a.provenance?.generated_at ? `run ${new Date(a.provenance.generated_at).toUTCString().replace(' GMT', ' UTC')}` : null,
    a.quant?.modelVersion ? `engine ${engineVersion(a.quant.modelVersion)}` : null,
    `${providerSet(a).length} providers`,
    a.elapsedSeconds !== null ? `${a.elapsedSeconds.toFixed(1)}s` : null,
  ].filter(Boolean).join(' · ')
}

/**
 * What the report's own figures mean, for a reader new to them. These are
 * fixed definitions of the engine's outputs — not generated text — so they are
 * the same for every company and every run.
 */
function ReadingGuide({ a }: { a: Analysis }) {
  const q = a.quant
  return (
    <Panel title="How to read this report" subtitle="Fixed definitions, the same for every company">
      <dl className="rp-guide">
        <div>
          <dt>Signal <b>{a.riskAdjusted}</b></dt>
          <dd>The engine&apos;s conclusion, on a scale from Strong Sell to Strong Buy, from five weighted families of evidence. Market stress can only soften the momentum part.</dd>
        </div>
        <div>
          <dt>Confidence <b>{a.engineConfidence ?? '—'}/100</b></dt>
          <dd>Starts at 100 and loses points when the evidence families disagree, when data is missing or old, and while the model&apos;s track record on this company is unmeasured. Each deduction is listed below.</dd>
        </div>
        <div>
          <dt>Risk {q ? <b>{q.riskScore}/100</b> : null}</dt>
          <dd>How the stock has behaved — how far and how often it has fallen, how volatile it is, how much it moves with the market. Higher means riskier; it is not a forecast.</dd>
        </div>
        <div>
          <dt>Evidence quality {a.decisionQuality ? <b>{a.decisionQuality.grade.toLowerCase()}</b> : null}</dt>
          <dd>Whether the inputs behind the signal were complete, recent and consistent with each other.</dd>
        </div>
      </dl>
      <p className="rp-note">The narrative sections are an explanation of these results, written afterwards. They never change them.</p>
    </Panel>
  )
}

const ITEM_NAME: Record<string, string> = { key_catalysts: 'catalyst', key_risks: 'risk', things_to_watch: 'watch item' }

/** "key_catalysts.2" reads as "catalyst 3"; "bear_case" as "bear case". */
function sectionName(key: string): string {
  const [root, index] = key.split('.')
  return index !== undefined && ITEM_NAME[root] ? `${ITEM_NAME[root]} ${Number(index) + 1}` : root.replace(/_/g, ' ')
}

/** The narrative's own provenance, for a reader auditing it. */
function NarrativeMeta({ ai, cited }: { ai: NonNullable<Analysis['ai']>; cited: number }) {
  const withheld = (ai.validation?.droppedSections ?? []).filter((d) => d !== 'executive_summary.replaced_by_engine')
  const rows: Array<[string, string]> = [
    ['Narrative provider', sourceName(ai.provider) ?? '—'],
    ['Model', ai.model ?? '—'],
    ['Pipeline', ai.pipelineMode ?? '—'],
    ['Depth', ai.depth ?? 'intermediate'],
    ['Evidence items', `${ai.evidence.length} supplied · ${cited} cited`],
    ['Validation', ai.validation?.status?.toLowerCase() ?? 'not reported'],
    ['Withheld sections', withheld.length ? withheld.map(sectionName).join(', ') : 'none'],
    ['Snapshot', ai.snapshotId ? `${ai.snapshotId.slice(0, 12)}…${ai.cached ? ' · served from cache' : ''}` : 'not held'],
  ]
  return (
    <dl className="cw-kv">
      {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  )
}

export default function Report({ analysis: a }: { analysis: Analysis }) {
  const { isPro } = useEntitlement()
  const ai = a.ai
  const status = synthesisStatus(ai)
  const index = useMemo(() => citationIndex(ai), [ai])
  const links = ai?.evidenceLinks ?? {}
  const one = (k: string) => (Array.isArray(links[k]) && !Array.isArray((links[k] as unknown[])[0]) ? links[k] as string[] : undefined)
  const many = (k: string) => (Array.isArray(links[k]) && Array.isArray((links[k] as unknown[])[0]) ? links[k] as string[][] : undefined)
  const q = a.quant
  const gen = status.generated && ai !== null
  const { stories, listings } = companyNews(a.headlines)
  const depth = ai?.depth ?? 'intermediate'
  const primaryDocs = (a.filings?.filings ?? []).filter((f) => groupOf(f.form) !== 'ownership')
  const ownershipCount = (a.filings?.filings.length ?? 0) - primaryDocs.length

  const conflicts: Array<{ what: string; detail: string }> = []
  if (a.consensusPrice?.conflict) {
    conflicts.push({ what: 'Last price', detail: `${a.consensusPrice.agreement} vendors agree · ${a.consensusPrice.dispersion_pct.toFixed(3)}% spread` })
  }
  for (const c of a.seriesIntegrity?.conflicts ?? []) {
    conflicts.push({ what: `Close on ${c.date}`, detail: `${c.divergence_pct.toFixed(2)}% divergence · ${Object.entries(c.readings).map(([p, v]) => `${p} ${v}`).join(', ')}` })
  }
  for (const m of a.seriesIntegrity?.adjustment_mismatch ?? []) {
    conflicts.push({ what: `${sourceName(m.provider)} history`, detail: `closes at ${m.ratio.toFixed(3)}× the others${m.likely_split ? ` — likely ${m.likely_split} split adjustment` : ''}` })
  }
  for (const c of a.statements?.conflicts ?? []) {
    conflicts.push({ what: c.field.replace(/_/g, ' '), detail: `${c.observations.map((o) => `${sourceName(o.provider)} ${o.value}`).join(' vs ')} · ${c.spread_pct.toFixed(1)}% spread` })
  }
  for (const c of a.profile?.conflicts ?? []) {
    conflicts.push({ what: `Profile: ${c.field.replace(/_/g, ' ')}`, detail: `${c.observations.map((o) => `${sourceName(o.provider)} ${o.value}`).join(' vs ')}` })
  }

  const sections: SectionDef[] = [
    { id: 'summary', label: 'Executive overview' },
    ...(q ? [{ id: 'conclusion', label: 'Deterministic conclusion' }, { id: 'drivers', label: 'Factor drivers' }] : []),
    ...(a.ratios || a.filings?.xbrl_trend?.length ? [{ id: 'fundamentals', label: 'Fundamentals' }] : []),
    ...(a.technicalIntelligence ? [{ id: 'technical', label: 'Technical state' }] : []),
    { id: 'macro', label: 'Macro context' },
    ...(stories.length ? [{ id: 'news', label: 'News and events' }] : []),
    ...(a.filings?.filings.length ? [{ id: 'primary', label: 'Primary sources' }] : []),
    { id: 'risks', label: 'Risks' },
    { id: 'conflicts', label: 'Evidence conflicts' },
    ...(gen ? [{ id: 'synthesis', label: 'Grounded synthesis' }] : []),
    { id: 'sources', label: 'Sources' },
  ]
  const idKey = sections.map((s) => s.id).join('|')
  const ids = useMemo(() => idKey.split('|'), [idKey])
  const { current, pin } = useSpy(ids)

  const riskRows = [...(q?.riskComponents ?? [])].sort((x, y) => y.contribution - x.contribution)
  const r = a.ratios

  return (
    <div className="rp">
      <Outline sections={sections} current={current} onPick={pin} />

      <article className="rp-doc" aria-label={`${a.ticker} research report`}>
        {depth === 'beginner' ? <ReadingGuide a={a} /> : null}

        <Section id="summary"
          title="Executive overview"
          subtitle={runLine(a)}
          actions={gen || ai?.snapshotId ? <DepthControl compact /> : undefined}
        >
          {gen || ai?.snapshotId ? <DepthStatus /> : null}
          <p className="rp-lede rp-lede--deterministic">
            The deterministic engine returns <strong>{a.riskAdjusted}</strong>
            {a.engineConfidence !== null ? <> at <strong>{a.engineConfidence}/100</strong> confidence</> : null}
            {a.riskLevel ? <> with <strong>{a.riskLevel.toLowerCase()}</strong> risk</> : null}
            {q ? <> (composite score <span className="sys-num">{signed(q.rawScore, 2)}</span>)</> : null}
            {a.price !== null ? <>, analyzing the {a.technicalIntelligence?.as_of ? `${a.technicalIntelligence.as_of} ` : ''}close of <span className="sys-num">{a.price.toFixed(2)}</span></> : null}.
            {a.verdict !== a.riskAdjusted ? <> The raw signal was {a.verdict}; the macro regime dampened it.</> : null}
            {' '}The signal, confidence and risk are the engine&apos;s; every passage a language model wrote says so above it.
          </p>
          {gen && ai ? (
            <div className="rp-generated">
              <p className="rp-generated__label"><span className="syn-meta">Written by a language model · </span><SynthesisMeta status={status} /></p>
              <Lead ai={ai} status={status} index={index} symbol={a.ticker} cites={one} className="rp-prose" />
              {ai.investmentThesis ? <p className="rp-prose">{ai.investmentThesis}<Cites ids={one('investment_thesis')} index={index} symbol={a.ticker} /></p> : null}
            </div>
          ) : (
            <p className="rp-note">No generated narrative for this run ({status.reason}). The sections below are the engine&apos;s output and the evidence it read.</p>
          )}
          <PriceFigure a={a} />
        </Section>

        {q ? (
          <Section id="conclusion" title="Deterministic conclusion" kind="deterministic">
            <DeterministicConclusion a={a} />
          </Section>
        ) : null}

        {q ? (
          <Section id="drivers" title="Factor drivers" kind="deterministic">
            <Table
              head={['Family', 'Weight', 'Score', '']}
              numeric={[1, 2]}
              rows={FAMILY_ORDER.map((f) => {
                const s = familyScore(a, f)
                return [FAMILY_LABEL[f], q.weightsUsed[f] !== undefined ? `${Math.round(q.weightsUsed[f] * 100)}%` : '—', s === null ? '—' : signed(s, 2), <Diverging key="b" value={s} />]
              })}
            />
            {depth === 'beginner' ? (
              <p className="rp-note">The families above are built from {q.factors.length} individual factors. Choose Intermediate or Advanced depth to see each one.</p>
            ) : (
              <>
                <p className="sys-label rp-h3">Every factor, by absolute contribution</p>
                <FactorTable a={a} compact={false} />
              </>
            )}
            <p className="rp-note">
              Momentum is gated by macro stress (×{q.macroGate.toFixed(2)}); value, quality and news are not.
              Data completeness {Math.round(q.dataCompleteness * 100)}%.
              {q.regimes.length ? ` Active regimes: ${q.regimes.join(', ')}.` : ''}
            </p>
          </Section>
        ) : null}

        {a.ratios || a.filings?.xbrl_trend?.length ? (
          <Section id="fundamentals" title="Fundamentals">
            {r ? (
              <Table
                head={['Measure', 'Value', 'Measure', 'Value']}
                numeric={[1, 3]}
                rows={[
                  ['P/E (TTM)', mult(r.pe_ratio), 'Gross margin (TTM)', pct(r.gross_margin_ttm)],
                  ['Price / sales', mult(r.price_to_sales), 'Operating margin (TTM)', pct(r.operating_margin_ttm)],
                  ['Price / book', mult(r.price_to_book), 'Net margin (TTM)', pct(r.net_margin_ttm)],
                  ['EV / EBITDA', mult(r.ev_to_ebitda), 'Return on equity (TTM)', pct(r.roe_ttm)],
                  ['Revenue growth (YoY)', pct(r.revenue_growth_ttm_yoy), 'Debt / equity', mult(r.debt_to_equity, 2)],
                  ['EPS growth (YoY)', pct(r.eps_growth_ttm_yoy), 'Current ratio', mult(r.current_ratio, 2)],
                ]}
              />
            ) : null}
            {r?.source ? <p className="rp-src">Ratios as computed by {sourceName(r.source)}; not reconciled across vendors.</p> : null}
            {a.filings?.xbrl_trend?.length ? (
              <>
                <p className="sys-label rp-h3">Filed with the SEC — year over year</p>
                <Table
                  head={['Concept', 'Latest', 'Prior', 'Change', 'Form · filed']}
                  numeric={[1, 2, 3]}
                  rows={a.filings.xbrl_trend.map((t) => [
                    t.concept, `${money(t.latest_value)} FY${t.latest_year}`, `${money(t.prior_value)} FY${t.prior_year}`,
                    <span key="c" className={t.change_pct >= 0 ? 'sys-pos' : 'sys-neg'}>{fmtSigned(t.change_pct, 1)}%</span>,
                    `${t.form} · ${t.filed}`,
                  ])}
                />
              </>
            ) : null}
          </Section>
        ) : null}

        {a.technicalIntelligence ? (
          <Section id="technical" title="Technical state" kind="deterministic">
            <ul className="rp-findings">
              {a.technicalIntelligence.findings.map((f) => <li key={f.text} data-tone={f.tone}>{f.text}</li>)}
            </ul>
            <Table
              head={['Indicator', 'Reading', 'Detail', 'State']}
              rows={a.technicalIntelligence.indicators.map((i) => [i.label, <span key="v" className="sys-num">{i.value}</span>, i.detail, plainWords(i.state)])}
            />
            {gen && ai?.technicalReasoning ? <Written><p className="rp-prose">{ai.technicalReasoning}<Cites ids={one('technical_reasoning')} index={index} symbol={a.ticker} /></p></Written> : null}
          </Section>
        ) : null}

        <Section id="macro" title="Macro context">
          <p className="rp-text">
            Regime <strong>{a.macro.status.toLowerCase()}</strong>
            {a.macro.srm !== null ? <>, risk multiplier <span className="sys-num">{a.macro.srm.toFixed(2)}</span></> : null}
            {a.macro.yieldSpread !== null ? <>, 10y–2y spread <span className="sys-num">{a.macro.yieldSpread.toFixed(2)}%</span></> : null}
            {a.macro.source ? <> — {sourceName(a.macro.source)}{a.macro.stale ? ', stale' : ''}</> : null}.
          </p>
          {a.macroContext?.rates.length ? (
            <Table
              head={['Series', 'Value', 'Change', 'As of', 'Why it matters']}
              numeric={[1, 2]}
              rows={a.macroContext.rates.map((m) => [m.label, `${m.value.toFixed(2)}${m.unit}`, m.change === null ? '—' : `${fmtSigned(m.change, 2)}`, m.as_of, m.why])}
            />
          ) : null}
          {gen && ai?.macroReasoning ? <Written><p className="rp-prose">{ai.macroReasoning}<Cites ids={one('macro_reasoning')} index={index} symbol={a.ticker} /></p></Written> : null}
        </Section>

        {stories.length ? (
          <Section id="news" title="News and events">
            {gen && ai?.newsReasoning ? <Written><p className="rp-prose">{ai.newsReasoning}<Cites ids={one('news_reasoning')} index={index} symbol={a.ticker} /></p></Written> : null}
            <Timeline items={stories.map((h) => newsItem(h, { linked: isPro }))} limit={8} />
            {a.newsStream?.providers.length ? (
              <p className="rp-src">
                {stories.length} {stories.length === 1 ? 'story' : 'stories'} from {spokenList(a.newsStream.providers.map((p) => sourceName(p)))}
                {a.newsStream.corroborated ? `, ${a.newsStream.corroborated} carried by more than one` : ''}.
                {listings.length ? ` The vendors also returned ${listings.length} package-registry ${listings.length === 1 ? 'listing' : 'listings'}, not shown here.` : ''}
              </p>
            ) : null}
          </Section>
        ) : null}

        {a.filings?.filings.length ? (
          <Section id="primary" title="Primary sources" kind="source">
            {/* Statements and material events first. A week of Form 4s is
                eight insider-transaction rows that pushed the 10-Q and the
                last 8-K out of a section meant to show what the company said. */}
            <div className="fl-docs rp-docs">
              {(primaryDocs.length ? primaryDocs : a.filings.filings).slice(0, 6).map((f) => <FilingDoc key={f.accession} f={f} />)}
            </div>
            <p className="rp-src">
              Each document opens on SEC EDGAR. These are what the company filed; every vendor figure in this report is a reading of one.
              {primaryDocs.length && ownershipCount ? ` ${ownershipCount} recent ownership filings (insider Forms 3/4/5, 13D/G, 144) are listed on the Filings tab.` : ''}
            </p>
            {a.filings.restatements?.length ? (
              <>
                <p className="sys-label rp-h3">Restatements</p>
                <Table
                  head={['Concept', 'Period end', 'Original', 'Revised', 'Change']}
                  numeric={[2, 3, 4]}
                  rows={a.filings.restatements.map((x) => [x.label, x.period_end, `${money(x.original_value)} (${x.original_filed})`, `${money(x.revised_value)} (${x.revised_filed})`, `${fmtSigned(x.change_pct, 2)}%`])}
                />
              </>
            ) : null}
          </Section>
        ) : null}

        <Section id="risks" title="Risks">
          {riskRows.length ? (
            <p className="rp-text">
              The engine&apos;s risk score is <strong>{q?.riskScore}/100</strong>; its largest components are {riskRows.slice(0, 3).map((c) => `${c.name.replace(/_/g, ' ')} (${ordinal(c.percentile)} percentile)`).join(', ')}.
            </p>
          ) : null}
          {gen && ai?.riskReasoning ? <Written><p className="rp-prose">{ai.riskReasoning}<Cites ids={one('risk_reasoning')} index={index} symbol={a.ticker} /></p></Written> : null}
          {gen && ai?.keyRisks.length ? (
            /* Model-written, under the engine's own risk sentence: marked as
               generated like every narrative paragraph outside the synthesis. */
            <Written>
              <ul className="rp-list">
                {ai.keyRisks.map((k, i) => <li key={k}>{k}<Cites ids={many('key_risks')?.[i]} index={index} symbol={a.ticker} /></li>)}
              </ul>
            </Written>
          ) : null}
        </Section>

        <Section id="conflicts" title="Evidence conflicts">
          {conflicts.length ? (
            <Table head={['Where', 'What disagrees']} rows={conflicts.map((c) => [c.what, c.detail])} />
          ) : (
            <p className="rp-text">
              No material disagreement between providers on price, history, reported statements or identity
              {a.consensusPrice ? ` (${a.consensusPrice.agreement} price sources)` : ''}. Agreement is evidence that
              a figure was recorded consistently, not that it is right.
            </p>
          )}
        </Section>

        {gen && ai ? (
          <Section id="synthesis" title="Grounded synthesis" kind="synthesis">
            <p className="rp-generated__label"><SynthesisMeta status={status} /></p>
            {depth === 'advanced' && ai ? <NarrativeMeta ai={ai} cited={index.items.length} /> : null}
            <div className="rp-cols">
              {ai.bullCase ? <div className="rp-case" data-tone="pos"><p className="sys-label rp-h3">Bull case</p><p className="rp-prose">{ai.bullCase}<Cites ids={one('bull_case')} index={index} symbol={a.ticker} /></p></div> : null}
              {ai.bearCase ? <div className="rp-case" data-tone="neg"><p className="sys-label rp-h3">Bear case</p><p className="rp-prose">{ai.bearCase}<Cites ids={one('bear_case')} index={index} symbol={a.ticker} /></p></div> : null}
            </div>
            {ai.keyCatalysts.length ? (
              <>
                <p className="sys-label rp-h3">Catalysts</p>
                <ul className="rp-list">{ai.keyCatalysts.map((k, i) => <li key={k}>{k}<Cites ids={many('key_catalysts')?.[i]} index={index} symbol={a.ticker} /></li>)}</ul>
              </>
            ) : null}
            {ai.thingsToWatch.length ? (
              <>
                <p className="sys-label rp-h3">Things to watch</p>
                <ul className="rp-list">{ai.thingsToWatch.map((k, i) => <li key={k}>{k}<Cites ids={many('things_to_watch')?.[i]} index={index} symbol={a.ticker} /></li>)}</ul>
              </>
            ) : null}
            {ai.conclusion ? <p className="rp-prose">{ai.conclusion}<Cites ids={one('conclusion')} index={index} symbol={a.ticker} /></p> : null}
            {status.dropped.length ? <p className="rp-note">{status.dropped.length} generated section{status.dropped.length === 1 ? ' was' : 's were'} withheld because {status.dropped.length === 1 ? 'it' : 'they'} failed evidence validation.</p> : null}
          </Section>
        ) : null}

        <Section id="sources" title="Sources">
          {index.items.length ? (
            <>
              <p className="sys-label rp-h3">Cited evidence</p>
              <ol className="rp-refs">
                {index.items.map(({ n, id, item }) => (
                  <li key={id} value={n}>
                    {depth !== 'beginner' ? <code>{id}</code> : null}
                    {item ? <>{depth !== 'beginner' ? ' — ' : ''}{sourceLabel(item.source)} · <span className="sys-num">{evidenceValue(item.value)}</span>{item.unit ? ` ${evidenceUnit(item.value, item.unit)}` : ''}{item.validation ? ` · ${item.validation.toLowerCase()}` : ''}</> : ' — not in the evidence envelope'}
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {a.provenance?.inputs.length && depth !== 'beginner' ? (
            <>
              <p className="sys-label rp-h3">Inputs</p>
              <Table
                head={['Input', 'Answered by', 'Health', 'Used for']}
                rows={a.provenance.inputs.map((i) => [i.label, sourceName(i.source) ?? '—', i.health, i.used_for.join(', ')])}
              />
            </>
          ) : null}
          <p className="rp-note">{a.disclaimer ?? 'Research and education only — not investment advice.'}</p>
        </Section>
      </article>
    </div>
  )
}
