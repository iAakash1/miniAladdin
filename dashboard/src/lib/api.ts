/* ============================================================
   Data access layer: fetchers + normalizers.
   The Railway backend nests fields differently per endpoint;
   everything is normalized here so components never touch
   raw shapes.
   ============================================================ */

import { parsePercentString } from './format'
import type {
  AiAnalysis,
  Analysis,
  ReportDepth,
  FactorImpact,
  FactorImpacts,
  Headline,
  Macro,
  PricePoint,
  QuantCard,
  RawAiAnalysis,
  ChartSeries,
  RawChartResponse,
  RawFactorImpact,
  RawMacroResponse,
  RawQuant,
  RawResearchMacro,
  RawResearchResponse,
  RiskLevel,
  Verdict,
} from './types'
import { stateWords } from './prose'

const EMPTY_IMPACT: FactorImpact = { contribution: 0, factors: [] }

function normalizeImpact(raw: RawFactorImpact | undefined): FactorImpact {
  if (!raw) return EMPTY_IMPACT
  return { contribution: raw.contribution ?? 0, factors: raw.factors ?? [] }
}

const VERDICTS: Verdict[] = ['Strong Buy', 'Buy', 'Hold', 'Sell', 'Strong Sell']

export const VERDICT_SCORE: Record<Verdict, number> = {
  'Strong Buy': 6,
  Buy: 3,
  Hold: 0,
  Sell: -3,
  'Strong Sell': -6,
}

function asVerdict(v: string | undefined | null): Verdict {
  return VERDICTS.includes(v as Verdict) ? (v as Verdict) : 'Hold'
}

function asHeadlineLabel(v: string | undefined): Headline['label'] {
  return v === 'Bullish' || v === 'Bearish' ? v : 'Neutral'
}

export function normalizeMacro(raw: RawMacroResponse | RawResearchMacro | null | undefined): Macro {
  if (!raw) {
    // Nothing was read. Previously this returned a complete-looking macro
    // block — SRM 1, spread 0, CPI 0, rate 0, "not inverted" — which is a
    // full set of economic claims made from no data at all.
    return {
      srm: null, yieldSpread: null, cpi: null, fedRate: null,
      inverted: null, status: 'UNAVAILABLE', recessionWarning: null,
    }
  }
  // /api/macro nests values under `stats`; research nests them flat.
  const stats = 'stats' in raw && raw.stats ? raw.stats : (raw as RawResearchMacro)
  return {
    // An unmeasured gate is null, not 1. The backend now sends null for
    // exactly this reason, and coalescing it back to a number here would
    // undo that on the last hop.
    srm: raw.risk_multiplier ?? null,
    yieldSpread: stats.yield_spread ?? null,
    cpi: parsePercentString(stats.inflation_rate),
    fedRate: parsePercentString(stats.fed_funds_rate),
    inverted: stats.yield_curve_inverted ?? null,
    status: stats.status ?? 'UNAVAILABLE',
    recessionWarning: stats.recession_warning ?? null,
    source: stats.source ?? null,
    stale: stats.stale ?? false,
    fetchedAt: stats.fetched_at ?? null,
    observationDates: stats.observation_dates ?? {},
  }
}

function asRiskLevel(v: string | undefined | null): RiskLevel | null {
  return v === 'LOW' || v === 'MEDIUM' || v === 'HIGH' ? v : null
}

export function normalizeAi(raw: RawAiAnalysis | null | undefined): AiAnalysis | null {
  if (!raw || typeof raw.executive_summary !== 'string' || !raw.executive_summary) return null
  const rec = raw.recommendation
  const impacts = raw.factor_impacts
  const factorImpacts: FactorImpacts = {
    momentum: normalizeImpact(impacts?.momentum),
    quality: normalizeImpact(impacts?.quality),
    value: normalizeImpact(impacts?.value),
    pead: normalizeImpact(impacts?.pead),
    news: normalizeImpact(impacts?.news),
  }
  return {
    recommendation: rec === 'BUY' || rec === 'SELL' ? rec : 'HOLD',
    confidence: typeof raw.confidence === 'number' ? Math.round(raw.confidence) : 50,
    risk: asRiskLevel(raw.risk) ?? 'MEDIUM',
    executiveSummary: stateWords(raw.executive_summary),
    investmentThesis: stateWords(raw.investment_thesis ?? ''),
    verdictRationale: stateWords(raw.verdict_rationale ?? ''),
    bullCase: stateWords(raw.bull_case ?? ''),
    bearCase: stateWords(raw.bear_case ?? ''),
    technicalReasoning: stateWords(raw.technical_reasoning ?? ''),
    momentumImpact: stateWords(raw.momentum_impact ?? ''),
    qualityImpact: stateWords(raw.quality_impact ?? ''),
    valueImpact: stateWords(raw.value_impact ?? ''),
    peadImpact: stateWords(raw.pead_impact ?? ''),
    macroReasoning: stateWords(raw.macro_reasoning ?? ''),
    newsReasoning: stateWords(raw.news_reasoning ?? ''),
    riskReasoning: stateWords(raw.risk_reasoning ?? ''),
    confidenceReason: stateWords(raw.confidence_reason ?? ''),
    topPositiveNarrative: stateWords(raw.top_positive_narrative ?? ''),
    topNegativeNarrative: stateWords(raw.top_negative_narrative ?? ''),
    keyCatalysts: (raw.key_catalysts ?? []).map(stateWords),
    keyRisks: (raw.key_risks ?? []).map(stateWords),
    thingsToWatch: (raw.things_to_watch ?? []).map(stateWords),
    investmentHorizon: stateWords(raw.investment_horizon ?? ''),
    marketOutlook: stateWords(raw.market_outlook ?? ''),
    conclusion: stateWords(raw.conclusion ?? ''),
    factorImpacts,
    generated: raw.generated ?? false,
    model: raw.model ?? null,
    provider: raw.provider ?? null,
    pipelineMode: raw.pipeline_mode ?? null,
    analystBriefUsed: raw.analyst_brief_used ?? false,
    evidenceLinks: raw.evidence_links ?? {},
    evidence: raw.evidence ?? [],
    cached: Boolean(raw.cached || raw.shared),
    validation: raw.validation
      ? { status: raw.validation.status ?? null, droppedSections: raw.validation.dropped_sections ?? [] }
      : null,
    snapshotId: raw.snapshot_id ?? null,
    depth: raw.depth === 'beginner' || raw.depth === 'intermediate' || raw.depth === 'advanced' ? raw.depth : null,
  }
}

const finiteOrNull = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

function normalizeQuant(raw: RawQuant | null | undefined): QuantCard | null {
  if (!raw || typeof raw.raw_score !== 'number') return null
  return {
    rawScore: raw.raw_score,
    ungatedScore: raw.ungated_score ?? raw.raw_score,
    verdict: raw.verdict ?? 'Hold',
    rawVerdict: raw.raw_verdict ?? raw.verdict ?? 'Hold',
    confidence: raw.confidence ?? 50,
    confidenceLosses: raw.confidence_losses ?? [],
    /* `?? null`: an analysis saved before these were recorded has no
       uncertainty, and "0% uncertain" is a claim of certainty it never made. */
    uncertainty: finiteOrNull(raw.uncertainty),
    uncertaintyComponents: raw.uncertainty_components ?? {},
    conflictIndex: finiteOrNull(raw.conflict_index),
    momentumScore: raw.momentum_score ?? null,
    fundamentalScore: raw.fundamental_score ?? null,
    qualityScore: raw.quality_score ?? null,
    newsScore: raw.news_score ?? null,
    reversalScore: raw.reversal_score ?? null,
    macroGate: raw.macro_gate ?? 1,
    stressProbability: raw.stress_probability ?? null,
    riskScore: raw.risk_score ?? 50,
    riskComponents: raw.risk_components ?? [],
    weightsUsed: raw.weights_used ?? {},
    regimes: raw.regimes ?? [],
    factors: (raw.factors ?? []).map((f) => ({
      name: f.name,
      family: f.family,
      value: f.value ?? null,
      z: f.z ?? null,
      score: f.score ?? null,
      contribution: f.contribution,
    })),
    dataCompleteness: raw.data_completeness ?? 1,
    modelVersion: raw.model_version ?? 'scoring-v2',
  }
}

export function normalizeAnalysis(raw: RawResearchResponse): Analysis {
  const t = raw.technicals ?? {}
  const s = raw.sentiment ?? null
  const verdict = asVerdict(t.raw_signal ?? raw.verdict)
  const riskAdjusted = asVerdict(t.risk_adjusted_signal ?? raw.verdict)

  return {
    ticker: raw.ticker ?? t.ticker ?? '—',
    historyId: raw.history_id ?? null,
    companyName: t.company_name ?? raw.ticker ?? '—',
    /* The price engine's own sector is often empty; the company profile that
       came in the same answer usually has it. */
    sector: t.sector || raw.profile?.sector ? titleCase((t.sector || raw.profile?.sector) as string) : null,
    marketCap: t.market_cap ?? null,

    verdict,
    riskAdjusted,
    signalScore: VERDICT_SCORE[riskAdjusted],

    engineConfidence: typeof raw.confidence === 'number' ? raw.confidence : null,
    confidenceBreakdown: raw.confidence_breakdown ?? [],
    elapsedSeconds: typeof raw.elapsed_seconds === 'number' ? raw.elapsed_seconds : null,
    disclaimer: raw.disclaimer ?? null,
    riskLevel: asRiskLevel(raw.risk_level),
    rationale: raw.rationale ? stateWords(raw.rationale) : null,
    quant: normalizeQuant(raw.quant),
    ai: normalizeAi(raw.ai),
    decisionQuality: raw.decision_quality ?? null,

    /* `?? null`, never `?? 0`. A real zero from the API survives as zero —
       nullish coalescing only fires on null and undefined — while a field the
       provider never returned stays absent all the way to the formatter,
       which renders it as an em dash. */
    price: t.current_price ?? null,
    return5d: t.return_5d ?? null,
    return21d: t.return_21d ?? null,
    volatility: t.volatility ?? null,
    sharpe: t.sharpe_ratio ?? null,
    sortino: t.sortino_ratio ?? null,
    rsi: t.rsi_14 ?? null,
    maxDrawdown: t.max_drawdown ?? null,
    macdCrossover: t.macd_crossover ?? null,

    peRatio: t.pe_ratio ?? null,
    forwardPe: t.forward_pe ?? null,
    eps: t.eps ?? null,
    beta: t.beta ?? null,
    analystTarget: t.analyst_target ?? null,
    week52High: t.week_52_high ?? null,
    week52Low: t.week_52_low ?? null,

    sentimentScore: s?.average_score ?? null,
    sentimentLabel: s?.dominant_label ?? null,
    headlineCount: s?.headline_count ?? 0,
    // Three different reasons for an empty list, which the count alone cannot
    // tell apart: never asked (no sentiment block at all), asked and nothing
    // there, asked and nobody could answer.
    newsStatus: s === null
      ? 'not_requested'
      : s.status ?? (s.error ? 'unavailable' : s.headline_count ? 'ok' : 'no_headlines'),
    newsSourcesFailed: s?.sources_failed ?? [],
    headlines: (s?.headlines ?? []).map((h) => ({
      title: h.title ?? '',
      score: h.score ?? 0,
      label: asHeadlineLabel(h.label),
      source: h.source ?? '',
      url: h.url ?? '',
      publishedAt: h.published_at ?? '',
      corroboratedBy: h.corroborated_by ?? [],
      imageUrl: h.image_url ?? '',
      // `?? null` and not `|| null`: a score of exactly 0 is a measurement
      // of neutral tone, and `||` would erase it into "unscored".
      sentimentScore: h.sentiment_score ?? null,
      sentimentLabel: h.sentiment_label ?? null,
      sentimentSource: h.sentiment_source ?? null,
      relevance: h.relevance ?? null,
      author: h.author ?? '',
    })),

    macro: normalizeMacro(raw.macro),
    mode: raw.mode ?? 'full',
    technicalIntelligence: raw.technical_intelligence ?? null,
    streetIntelligence: raw.street_intelligence ?? null,
    provenance: raw.provenance ?? null,
    consensusPrice: raw.consensus_price ?? null,
    seriesIntegrity: raw.series_integrity ?? null,
    statements: raw.statements ?? null,
    newsStream: raw.news_stream ?? null,
    profile: raw.profile ?? null,
    filings: raw.filings ?? null,
    ratios: raw.ratios ?? null,
    macroContext: raw.macro_context ?? null,
    ownership: raw.ownership ?? null,
    analyst: raw.analyst ?? null,
  }
}

/**
 * A chart series with the reason it is empty, when it is empty.
 *
 * `normalizeChart` below returns only the points, which is all its callers
 * needed while every failure looked the same. It still does, so nothing that
 * only wants to draw a line has to change; this is for the caller that wants
 * to say why there is no line.
 */
export function normalizeChartSeries(raw: RawChartResponse): ChartSeries {
  const points = normalizeChart(raw)
  const status = raw.status ?? (points.length ? 'ok' : 'empty')
  return {
    points,
    status,
    reason: status === 'ok' || status === 'stale'
      ? null
      : raw.error ?? (status === 'empty'
        ? `No sessions returned for ${raw.ticker ?? 'this security'}.`
        : 'The price history could not be read.'),
    source: raw.source ?? null,
  }
}

export function normalizeChart(raw: RawChartResponse): PricePoint[] {
  return (raw.prices ?? []).map((p) => ({
    date: p.date,
    close: p.close,
    // A session the vendor reported no volume for is not a session in which
    // nothing traded.
    volume: p.volume ?? null,
  }))
}

function titleCase(v: string): string {
  return v
    .toLowerCase()
    .split(/[\s_]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/* ---------- Client fetchers (browser, via Next rewrites to Railway) ---------- */

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/* Concurrent callers asking for the same analysis share one request.
 *
 * `/api/research/{ticker}` is *not* a read: the backend records every run to
 * the user's history, so issuing it twice writes two rows. It was being
 * issued twice on a single page visit — measured, 1 ms apart — because
 * React StrictMode mounts, unmounts and remounts in development, and the
 * page's once-per-ticker guard deliberately frees itself when a run is torn
 * down before delivering (otherwise the remount never fetches at all and the
 * report never loads). Correct for the loader, but it means the second mount
 * starts a genuinely new request while the first is still in flight.
 *
 * That is what filled the Vault with pairs of identical NVDA/INTC/ADBE/CRM
 * rows, and it also spent a second full ~10 s vendor pipeline per visit.
 *
 * Deduping here rather than in the page fixes it wherever it comes from —
 * StrictMode, fast refresh, a double click — and mirrors the single-flight
 * the provider layer already applies server-side. The entry is dropped as
 * soon as the request settles, so this is a coalescing window, never a
 * cache: two visits a minute apart still produce two analyses.
 */
export const inFlightAnalyses = new Map<string, Promise<RawResearchResponse>>()

/** Runs `work` unless an identical key is already in flight, in which case
 *  the caller joins the existing promise. Exported for tests: the coalescing
 *  window, not the HTTP call, is the behaviour worth pinning. */
export async function coalesce<T>(
  registry: Map<string, Promise<T>>, key: string, work: () => Promise<T>,
): Promise<T> {
  const existing = registry.get(key)
  if (existing) return existing
  const request = work()
  registry.set(key, request)
  try {
    return await request
  } finally {
    registry.delete(key)
  }
}

export async function fetchAnalysis(ticker: string, fast: boolean, depth: ReportDepth = 'intermediate'): Promise<RawResearchResponse> {
  return coalesce(inFlightAnalyses, `${ticker}:${fast}:${depth}`, async () => {
    // The Clerk token lets the backend persist this run to the user's history
    // automatically; without it the analysis still works, just unrecorded.
    const { authFetch } = await import('./persistence')
    const params = new URLSearchParams()
    if (fast) params.set('fast', 'true')
    if (depth !== 'intermediate') params.set('depth', depth)
    const query = params.toString()
    const res = await authFetch(`/api/research/${encodeURIComponent(ticker)}${query ? `?${query}` : ''}`)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new ApiError(body?.detail || `The analysis service returned an error (${res.status}).`, res.status)
    }
    return res.json() as Promise<RawResearchResponse>
  })
}

export async function fetchChart(ticker: string, period: string): Promise<RawChartResponse> {
  const res = await fetch(`/api/chart/${encodeURIComponent(ticker)}?period=${encodeURIComponent(period)}`)
  // A failed request is a failure, not an empty history. This returned
  // `{ prices: [] }` here, which `normalizeChartSeries` labels "empty" - "no
  // sessions returned for this security" - for a 502 from a cold backend or a
  // 401 from a lapsed session. The route's own four outcomes (ok, stale, empty,
  // unavailable) arrive in a 200 body and are kept; only a response that is not
  // one of them throws.
  if (!res.ok) throw new ApiError(`The price service returned ${res.status}.`, res.status)
  return res.json()
}

/*
 * Every /terminal/* page mounts TerminalHeader independently and each one
 * calls fetchMacroClient() on its own — navigating Market -> Portfolio ->
 * Validation -> Methodology in one session was firing a fresh
 * GET /api/macro on every single page mount, for a value the backend
 * itself only refreshes every 15 minutes (MacroProvider.TTL,
 * src/providers/providers.py). MACRO_CACHE_TTL_MS mirrors that same
 * short-lived-cache-plus-single-flight shape the provider layer already
 * uses server-side (src/providers/dedupe.py SingleFlight) — applied here
 * client-side for the one clearly duplicated request, not a general
 * fetch-caching layer.
 */
const MACRO_CACHE_TTL_MS = 60_000
let macroCache: { data: Macro; fetchedAt: number } | null = null
let macroInflight: Promise<Macro | null> | null = null

export async function fetchMacroClient(): Promise<Macro | null> {
  if (macroCache && Date.now() - macroCache.fetchedAt < MACRO_CACHE_TTL_MS) {
    return macroCache.data
  }
  if (macroInflight) return macroInflight

  macroInflight = (async () => {
    try {
      const res = await fetch('/api/macro')
      if (!res.ok) return null
      const data = normalizeMacro((await res.json()) as RawMacroResponse)
      macroCache = { data, fetchedAt: Date.now() }
      return data
    } catch {
      return null
    } finally {
      macroInflight = null
    }
  })()
  return macroInflight
}
