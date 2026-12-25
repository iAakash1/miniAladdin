'use client'

/**
 * Portfolio intelligence — what the whole book says, as opposed to what each
 * row says.
 *
 * The positions table answers "what do I own". It cannot answer the
 * questions a book actually raises: how much of this is one bet, which names
 * carry the risk rather than the capital, and how much of the book has never
 * been looked at. Those are arithmetic over every holding at once.
 *
 * ## Everything here is computed server-side
 *
 * The figures come from `/api/portfolio/intelligence`, which runs
 * `src/services/portfolio_intelligence.py` against stored positions and
 * stored analyses. None of it is recomputed in the browser — one
 * implementation, with tests pinned to hand-worked values, rather than two
 * that can disagree.
 *
 * ## Two honesty constraints the design carries
 *
 * **Weights are cost basis, not market value**, because average price is what
 * the product stores. The panel says so rather than letting a reader assume
 * it is mark-to-market.
 *
 * **Risk concentration is not portfolio volatility.** No covariance is
 * estimated anywhere in this system, so the weighted risk figure is labelled
 * as a weighted mean of per-name scores and nothing more. A number called
 * "portfolio risk" here would be a fabrication wearing a statistic's
 * clothes.
 *
 * Uncovered positions are shown, not hidden. A book where four of nine names
 * have never been scored is a fact about the book, and every figure above
 * that line silently excludes them.
 */

import { Grid, Panel, Prose, StateBlock, Status, type Tone } from '@/components/system'
import { Segmented } from '@/components/system/composition'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

import CompanyIdentity from '@/components/visual/CompanyIdentity'
import CompanyMark from '@/components/ui/CompanyMark'
import PortfolioPerformanceChart from '@/components/terminal/PortfolioPerformanceChart'
import { POSITIONS_CHANGED } from '@/components/terminal/PositionsPanel'
import { Fact } from '@/components/terminal/home/MarketBand'
import SectorMark from '@/components/visual/SectorMark'
import {
  fetchPortfolioIntel,
  onPositionsRead,
  positionsReadFailed,
  type HoldingValuation,
  type PortfolioIntel,
} from '@/lib/persistence'

type LoadState = 'loading' | 'ready' | 'error'

/* ── money ─────────────────────────────────────────────────────────────────
   The currency code comes from the server, so nothing here hardcodes a
   symbol. Intl is given the code and picks the symbol, grouping and
   placement for the reader's locale; a hand-rolled `$${n}` would be wrong
   the moment a non-USD venue is added, and wrong for every reader whose
   locale groups differently. */
/** Holdings that have a drawdown reading. One without is left out rather than
 *  drawn as a 0.0% bar — a short history has not "never fallen", it has not
 *  been measured. */
function drawnHoldings<T extends { pct?: number | null }>(rows: readonly T[] | undefined): Array<T & { pct: number }> {
  return (rows ?? []).filter((d): d is T & { pct: number } => typeof d.pct === 'number' && Number.isFinite(d.pct))
}

function money(value: number | null | undefined, currency: string, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value)
  } catch {
    return value.toFixed(digits)
  }
}

/** Signed money, with the sign carried by a character rather than only by
 *  colour — colour alone fails a greyscale print and a colour-blind reader. */
function signedMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${money(Math.abs(value), currency)}`
}

function signedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toFixed(2)}%`
}

const toneOf = (n: number | null | undefined): 'pos' | 'neg' | 'neutral' =>
  n === null || n === undefined || !Number.isFinite(n) || n === 0 ? 'neutral' : n > 0 ? 'pos' : 'neg'

/** The class that colours a figure by its sign. Zero stays neutral on
 *  purpose: a book exactly at cost has not gained, and tinting it positive
 *  would be a small lie repeated on every render. */
const signClass = (n: number | null | undefined): string =>
  toneOf(n) === 'pos' ? 'sys-num sys-pos' : toneOf(n) === 'neg' ? 'sys-num sys-neg' : 'sys-num'

/** One figure on the facts line, with its context after it. */
function Figure({ k, value, sub, sign }: {
  k: string
  value: string
  sub?: string | null
  /** The number whose sign colours the figure, when the sign is the point. */
  sign?: number | null
}) {
  return (
    <Fact k={k}>
      <span className={sign === undefined ? 'sys-num' : signClass(sign)}>{value}</span>
      {sub ? <span className="pf-fig__sub">{sub}</span> : null}
    </Fact>
  )
}

/** The holdings table, valued.
 *
 *  An unpriced row is rendered as a row with no valuation rather than
 *  dropped: a book is not smaller because a vendor was unreachable, and the
 *  reader needs to see which name is missing. */
function HoldingsTable({ rows, currency }: { rows: HoldingValuation[]; currency: string }) {
  return (
    <div className="sys-scroll-x">
      <table className="sys-table pf-table">
        <caption className="visually-hidden">
          Holdings valued against current market prices
        </caption>
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Average price</th>
            <th scope="col" className="num">Current</th>
            <th scope="col" className="num">Invested</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">P&amp;L</th>
            <th scope="col" className="num">Return</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.ticker} className={row.priced ? undefined : 'pf-table__row--unpriced'}>
              <td>
                <CompanyIdentity
                  symbol={row.ticker}
                  size="sm"
                  trailing={row.stale ? <Status state="stale" /> : undefined}
                />
              </td>
              <td className="num">{row.shares}</td>
              <td className="num">{money(row.avg_price, currency)}</td>
              <td className="num">
                {row.priced ? (
                  money(row.current_price, currency)
                ) : (
                  <span className="wl-dim" title={row.price_note ?? undefined}>unavailable</span>
                )}
              </td>
              <td className="num">{money(row.invested, currency)}</td>
              <td className="num">{row.priced ? money(row.current_value, currency) : '—'}</td>
              <td className="num"><span className={signClass(row.pnl)}>{signedMoney(row.pnl, currency)}</span></td>
              <td className="num"><span className={signClass(row.pnl_pct)}>{signedPct(row.pnl_pct)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** How spread the book is, as a short verdict beside the panel title. */
const BAND_TONE: Record<string, Tone> = {
  diversified: 'pass',
  moderate: 'warn',
  concentrated: 'fail',
}

/** A weight, as a bar the width of its share of the book.
 *
 *  Scaled to the largest row rather than to 100%: a ten-name book has no row
 *  above 30%, and bars that never leave their first third convey nothing. */
/**
 * A bar can only draw a number it has.
 *
 * An unmeasured share used to arrive here as zero, which drew an empty bar —
 * and an empty bar in a list of contributions reads as "this position moved
 * nothing", which is a measurement. It is not the same claim as "we do not
 * know what this position contributed", and the second must not be able to
 * masquerade as the first.
 *
 * An unknown share draws a hatched track instead of a fill, and says so to a
 * screen reader.
 */
function WeightBar({ pct, max, tone = 'accent' }: {
  pct: number | null | undefined
  max: number | null | undefined
  tone?: string
}) {
  const known = typeof pct === 'number' && Number.isFinite(pct)
  const scale = typeof max === 'number' && Number.isFinite(max) && max > 0 ? max : null

  if (!known || scale === null) {
    return (
      <span
        className="pf-bar pf-bar--unknown"
        role="img"
        aria-label={known ? 'share not comparable: no scale' : 'share not measured'}
        title={known ? 'No comparable scale for this row.' : 'This share was not measured.'}
      />
    )
  }
  return (
    <span className={`pf-bar pf-bar--${tone}`}>
      <span className="pf-bar__fill" style={{ transform: `scaleX(${Math.min(1, pct / scale)})` }} />
    </span>
  )
}

export default function PortfolioIntelligence() {
  const [data, setData] = useState<PortfolioIntel | null>(null)
  const [status, setStatus] = useState<LoadState>('loading')
  // A refresh keeps the figures on screen while it runs. Blanking the panel
  // back to skeletons on every refresh would make the one action a holder
  // takes repeatedly feel like a page reload.
  const [refreshing, setRefreshing] = useState(false)
  // Range and benchmark are server-side query params, not client filters: the
  // server decides how much history to fetch, so slicing here would show a
  // 1Y window trimmed from a 3M fetch.
  const [range, setRange] = useState('3M')
  const [benchmark, setBenchmark] = useState('SPY')
  const positionsUnread = useSyncExternalStore(onPositionsRead, positionsReadFailed, () => false)

  const load = useCallback((quiet = false, opts: { range?: string; benchmark?: string } = {}) => {
    queueMicrotask(() => (quiet ? setRefreshing(true) : setStatus('loading')))
    fetchPortfolioIntel({ range: opts.range ?? range, benchmark: opts.benchmark ?? benchmark })
      .then((report) => {
        setData(report)
        setStatus('ready')
      })
      .catch(() => {
        // A failed *refresh* must not throw away figures that were valid a
        // moment ago; only a failed first load has nothing to fall back to.
        if (!quiet) setStatus('error')
      })
      .finally(() => setRefreshing(false))
  }, [range, benchmark])

  useEffect(() => { load() }, [load])

  /* Revalue when the book changes. Without this the panel kept showing the
     previous book's valuation after an add or a delete — the positions table
     said four holdings and the summary above it said three, which is the
     kind of disagreement that makes a reader distrust both. Quiet, so the
     figures stay on screen while the new ones are computed. */
  useEffect(() => {
    const onChange = () => load(true)
    window.addEventListener(POSITIONS_CHANGED, onChange)
    return () => window.removeEventListener(POSITIONS_CHANGED, onChange)
  }, [load])

  /* The figures are about the whole book, so they are named for it. The
     refresh reads the same provider path the watchlist uses: one quote
     system, not two. */
  const refresh = (
    <button
      type="button"
      className="sys-btn sys-btn--ghost sys-btn--xs"
      onClick={() => load(true)}
      disabled={refreshing}
      data-loading={refreshing || undefined}
    >
      {refreshing ? 'Refreshing…' : 'Refresh prices'}
    </button>
  )

  if (status === 'loading') {
    return (
      <Panel title="Holdings value">
        <StateBlock state="waking" title="Valuing your positions" />
      </Panel>
    )
  }

  if (status === 'error') {
    // The positions panel above already says the server did not answer, and
    // these figures are worked out from those positions: one outage, said once.
    if (positionsUnread) return null
    return (
      <Panel title="Holdings value">
        <StateBlock
          state="unavailable"
          title="The book figures could not be worked out"
          detail="The server did not answer. Your positions are saved there and are safe, and the table above is not affected."
        >
          <span>
            <button type="button" className="sys-btn" onClick={() => load()}>
              Try again
            </button>
          </span>
        </StateBlock>
      </Panel>
    )
  }

  // No positions is not an error and not an empty state worth a panel of its
  // own: the positions panel directly above already says the book is empty,
  // and repeating it here would be two empty states stacked.
  if (!data || !data.covered || !data.concentration) return null

  const { concentration: conc, coverage, risk, sectors, verdict_mix: mix } = data
  const maxWeight = conc.top_three[0]?.weight_pct ?? 100
  const maxRiskShare = risk?.top_contributors[0]?.risk_share_pct ?? 100
  const currency = data.currency ?? 'USD'
  const val = data.valuation
  const totals = val?.totals

  return (
    <>
      {/* ── valuation ─────────────────────────────────────────────────────
          Cost against today's market value. Every figure after the first
          covers only the holdings that could actually be priced, which is
          why the coverage line exists rather than being implied. */}
      <Panel
        title="Holdings value"
        subtitle={`${data.positions} position${data.positions === 1 ? '' : 's'}, weights by ${data.weight_basis}, not market value`}
        badge={conc.band.charAt(0).toUpperCase() + conc.band.slice(1)}
        badgeTone={BAND_TONE[conc.band] ?? 'muted'}
        actions={refresh}
        flush
      >
        {totals ? (
          <dl className="band__facts">
            <Figure
              k="Invested"
              value={money(totals.invested, currency)}
              sub={`${data.positions} position${data.positions === 1 ? '' : 's'}`}
            />
            <Figure
              k="Current value"
              value={money(totals.current_value, currency)}
              sub={val && val.coverage.unpriced > 0
                ? `${val.coverage.priced} of ${val.coverage.priced + val.coverage.unpriced} priced`
                : 'at market prices'}
            />
            <Figure k="Today" value={signedMoney(totals.day_pnl, currency)} sub={signedPct(totals.day_pnl_pct)} sign={totals.day_pnl} />
            <Figure k="Total P&L" value={signedMoney(totals.pnl, currency)} sub={signedPct(totals.pnl_pct)} sign={totals.pnl} />
          </dl>
        ) : null}

        {val && val.coverage.unpriced > 0 ? (
          <p className="wl-warn">
            No current price for {val.coverage.unpriced_tickers.join(', ')}. Those holdings are
            left out of every value above, which therefore covers{' '}
            {val.coverage.priced_pct.toFixed(1)}% of the book&rsquo;s cost. They are not valued at
            what was paid, which would show them as exactly break-even.
          </p>
        ) : null}

        {val && val.rows.length > 0 ? <HoldingsTable rows={val.rows} currency={currency} /> : null}
      </Panel>

      {/* Prose first: each line fires on its own threshold, so a balanced
          book produces none of them rather than three sentences straining
          to find something alarming to say. */}
      {data.headlines && data.headlines.length > 0 ? (
        <Panel title="What stands out">
          {data.headlines.map((note) => (
            <Prose key={note.text} caution={note.tone === 'warn' || note.tone === 'neg'}>
              {note.text}
            </Prose>
          ))}
        </Panel>
      ) : null}

      {/* ── performance ───────────────────────────────────────────────────
          Real closes, today's share counts. Absent rather than faked when
          the holdings do not share enough price history to plot. */}
      {data.curve && data.curve.points.length > 1 ? (
        <Panel
          title="Performance"
          subtitle={data.benchmark && benchmark !== 'none' ? `Your holdings against ${data.benchmark.label}` : 'Value against what you paid'}
          actions={
            <>
              {data.benchmarks && data.benchmarks.length > 0 && (
                <Segmented
                  label="Compare with"
                  value={benchmark}
                  onChange={(next) => { setBenchmark(next); load(true, { benchmark: next }) }}
                  options={[
                    { value: 'none', label: 'Cost', title: 'Compare against what you paid' },
                    ...data.benchmarks.map((b) => ({
                      value: b.symbol, label: b.symbol, title: b.label,
                    })),
                  ]}
                />
              )}
              {data.ranges && (
                <Segmented
                  label="Range"
                  value={range}
                  onChange={(next) => { setRange(next); load(true, { range: next }) }}
                  options={data.ranges.map((r) => ({ value: r, label: r }))}
                />
              )}
            </>
          }
        >
          {/* Benchmark mode rebases both series to 100; cost mode plots money
              against the cost line. Two different questions, two axes. */}
          <PortfolioPerformanceChart
            curve={data.curve}
            currency={currency}
            benchmark={benchmark === 'none' ? null : data.benchmark}
          />
          {data.benchmark && benchmark !== 'none' ? (
            <dl className="band__facts pf-bench">
              <Figure k="Your holdings" value={signedPct(data.benchmark.portfolio_return_pct)} sign={data.benchmark.portfolio_return_pct} />
              <Figure k={data.benchmark.label} value={signedPct(data.benchmark.benchmark_return_pct)} sign={data.benchmark.benchmark_return_pct} />
              <Figure k="Difference" value={signedPct(data.benchmark.outperformance_pct)} sign={data.benchmark.outperformance_pct} />
            </dl>
          ) : null}
        </Panel>
      ) : val && val.rows.length > 0 ? (
        <Panel title="Performance">
          <p className="sys-empty">
            These holdings do not share enough price history to draw a value curve. The
            values above are current and not affected.
          </p>
        </Panel>
      ) : null}

      <Grid variant="halves">
        {/* ── concentration ───────────────────────────────────────────── */}
        <Panel title="Capital concentration">
          <div className="pf__body">
            <p className="pf__metric">
              <span className="num pf__metric-value">{conc.hhi.toFixed(0)}</span>
              <span className="pf__metric-unit">Herfindahl index, {conc.band}</span>
            </p>
            <p className="pf__block-note">
              The sum of squared weights on a 0 to 10,000 scale. Below 1,500 is diversified,
              above 2,500 concentrated: the thresholds competition regulators publish.
            </p>
            <ul className="pf__rows">
              {conc.top_three.map((row) => (
                <li key={row.ticker} className="pf__row">
                  <CompanyMark ticker={row.ticker} size={18} />
                  <span className="mono pf__row-name">{row.ticker}</span>
                  <WeightBar pct={row.weight_pct} max={maxWeight} />
                  <span className="num pf__row-val">{row.weight_pct.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        {/* ── risk concentration ──────────────────────────────────────── */}
        {risk && risk.top_contributors.length > 0 && (
          <Panel title="Risk concentration">
            <div className="pf__body">
              <p className="pf__metric">
                <span className="num pf__metric-value">
                  {risk.weighted_score !== null ? risk.weighted_score.toFixed(0) : '—'}
                </span>
                <span className="pf__metric-unit">weighted risk score</span>
              </p>
              {/* The disclaimer is part of the figure, not a footnote under it. */}
              <p className="pf__block-note">{risk.basis}.</p>
              <ul className="pf__rows">
                {risk.top_contributors.map((row) => (
                  <li key={row.ticker} className="pf__row">
                    <CompanyMark ticker={row.ticker} size={18} />
                    <span className="mono pf__row-name">{row.ticker}</span>
                    <WeightBar pct={row.risk_share_pct} max={maxRiskShare} tone="neg" />
                    <span className="num pf__row-val">{row.risk_share_pct.toFixed(0)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        )}

        {/* ── measured risk ────────────────────────────────────────────
            From the same daily closes the curve is drawn from. Each figure
            is named for what it is: annualised stdev is called volatility,
            not "risk", and there is no Sharpe because there is no defensible
            risk-free series here to subtract. */}
        {risk && (risk.volatility_pct != null || risk.max_drawdown) && (
          <Panel title="Measured risk">
            <div className="pf__body">
              <div className="pf__stat-row">
                <span className="pf__stat">
                  <span className="pf__stat-label">Volatility</span>
                  <span className="num pf__stat-value">
                    {risk.volatility_pct != null ? `${risk.volatility_pct.toFixed(1)}%` : '—'}
                  </span>
                  <span className="pf__stat-sub">a year</span>
                </span>
                <span className="pf__stat">
                  <span className="pf__stat-label">Largest fall</span>
                  <span className="num pf__stat-value pf__stat-value--neg">
                    {risk.max_drawdown ? `${risk.max_drawdown.pct.toFixed(1)}%` : '—'}
                  </span>
                  {risk.max_drawdown && risk.max_drawdown.pct !== 0 && (
                    <span className="pf__stat-sub num">
                      {money(risk.max_drawdown.peak, currency, 0)} → {money(risk.max_drawdown.trough, currency, 0)}
                    </span>
                  )}
                </span>
              </div>
              {risk.volatility_pct == null && (
                <p className="pf__block-note">
                  Too few trading days in this range to give a yearly figure. Choose a longer
                  range rather than reading a figure from a handful of days.
                </p>
              )}
              {drawnHoldings(risk.holding_drawdowns).length > 0 && (
                <ul className="pf__rows">
                  {drawnHoldings(risk.holding_drawdowns).slice(0, 3).map((d) => (
                    <li key={d.ticker} className="pf__row">
                      <CompanyMark ticker={d.ticker} size={18} />
                      <span className="mono pf__row-name">{d.ticker}</span>
                      <WeightBar
                        pct={Math.abs(d.pct)}
                        max={Math.abs(drawnHoldings(risk.holding_drawdowns)[0]?.pct ?? 1)}
                        tone="neg"
                      />
                      <span className="num pf__row-val">{d.pct.toFixed(1)}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        )}

        {/* ── correlation ──────────────────────────────────────────────
            Computed on returns, never on price levels: two stocks that both
            drift upward correlate at ~0.99 on levels regardless of whether
            their daily moves are related, which is the classic way to make a
            concentrated book look diversified. */}
        {data.correlation && data.correlation.pairs.length > 0 && (
          <Panel title="Diversification">
            <div className="pf__body">
              <p className="pf__metric">
                <span className="num pf__metric-value">{data.correlation.mean_rho.toFixed(2)}</span>
                <span className="pf__metric-unit">average correlation between pairs</span>
              </p>
              <p className="pf__block-note">
                {data.correlation.high_count > 0
                  ? `${data.correlation.high_count} pair${data.correlation.high_count === 1 ? '' : 's'} above 0.70. Those holdings move together, so they spread risk less than their separate weights suggest.`
                  : 'No pair above 0.70 in this range.'}
              </p>
              <ul className="pf__rows">
                {data.correlation.pairs.slice(0, 4).map((pair) => (
                  <li key={`${pair.a}-${pair.b}`} className="pf__row pf__row--pair">
                    <span className="mono pf__row-name">{pair.a} ↔ {pair.b}</span>
                    <WeightBar pct={Math.max(0, pair.rho) * 100} max={100}
                               tone={pair.rho >= 0.7 ? 'neg' : 'accent'} />
                    <span className="num pf__row-val">{pair.rho.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        )}

        {/* ── contribution ─────────────────────────────────────────────
            Share of the book's P&L in money, not weight × return: money adds
            up once positions have moved and the weighted-return identity
            does not. */}
        {data.contributions && data.contributions.length > 0 && (
          <Panel title="Profit and loss by holding">
            <div className="pf__body">
              <ul className="pf__rows">
                {data.contributions.slice(0, 5).map((c) => (
                  <li key={c.ticker} className="pf__row">
                    <CompanyMark ticker={c.ticker} size={18} />
                    <span className="mono pf__row-name">{c.ticker}</span>
                    <WeightBar
                      pct={c.share_of_movement_pct}
                      max={data.contributions?.[0]?.share_of_movement_pct}
                      tone={c.pnl >= 0 ? 'accent' : 'neg'}
                    />
                    <span className={`pf__row-val ${signClass(c.pnl)}`}>
                      {signedMoney(c.pnl, currency)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="pf__block-note">
                {data.contributions.some((c) => c.contribution_pct === null)
                  ? 'Gains and losses roughly cancel, so shares of the net result are not meaningful. The bars show each holding’s share of all the movement instead.'
                  : `${data.contributions[0].ticker} accounts for ${Math.abs(data.contributions[0].contribution_pct ?? 0).toFixed(0)}% of the book's net profit or loss.`}
              </p>
            </div>
          </Panel>
        )}

        {/* ── sector exposure ─────────────────────────────────────────── */}
        {sectors && sectors.rows.length > 0 && (
          <Panel title="Sector exposure">
            <div className="pf__body">
              <ul className="pf__rows">
                {sectors.rows.slice(0, 6).map((row) => (
                  <li key={row.sector} className="pf__row">
                    <span className="pf__row-name pf__row-name--wide pf__row-name--sector">
                      <SectorMark sector={row.sector} size={16} />
                      {row.sector}
                    </span>
                    <WeightBar pct={row.weight_pct} max={sectors.rows[0].weight_pct} />
                    <span className="num pf__row-val">{row.weight_pct.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
              {sectors.unknown_pct > 0 && (
                <p className="pf__block-note">
                  {sectors.unknown_pct.toFixed(1)}% of the book has no sector recorded and is
                  left out of this breakdown.
                </p>
              )}
            </div>
          </Panel>
        )}

        {/* ── verdict mix ─────────────────────────────────────────────── */}
        {mix && (
          <Panel title="Signal mix">
            <div className="pf__body">
              <p className="pf__block-note">
                Share of money, not share of names: one large position outweighs two
                small ones, and the money is what is at stake.
              </p>
              <span className="pf__mix" role="img"
                    aria-label={`Bullish ${mix.bullish}%, neutral ${mix.neutral}%, bearish ${mix.bearish}%`}>
                {(['bullish', 'neutral', 'bearish'] as const).map((k) =>
                  mix[k] > 0 ? (
                    <span key={k} className={`pf__mix-seg pf__mix-seg--${k}`} style={{ flexGrow: mix[k] }} />
                  ) : null,
                )}
              </span>
              <ul className="pf__legend">
                {(['bullish', 'neutral', 'bearish'] as const).map((k) => (
                  <li key={k} className={`pf__legend-item pf__legend-item--${k}`}>
                    <span className="pf__legend-dot" aria-hidden />
                    {k} <span className="num">{mix[k].toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
              {coverage && coverage.unscored > 0 && (
                <p className="pf__block-note">
                  Leaves out {coverage.unscored} position
                  {coverage.unscored === 1 ? '' : 's'} not yet researched: {coverage.unscored_tickers.join(', ')}.
                </p>
              )}
            </div>
          </Panel>
        )}
      </Grid>
    </>
  )
}
