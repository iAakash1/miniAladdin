'use client'

/**
 * Market map — the whole market on one screen.
 *
 * Rebuilt a second time, because the first rebuild was too polite: it kept
 * the original panel's shape and improved it, which meant the before and
 * after were hard to tell apart. This one starts from a different question.
 *
 * The old panel asked "what is the breadth score?" and arranged everything
 * around a number. This one asks **"what is the market doing?"** and
 * arranges everything around eleven sectors, each drawn as ninety days of
 * real price action. The breadth score becomes the left-hand read on that
 * map rather than its subject.
 *
 * Three decisions worth stating:
 *
 * **Sparklines per sector, on a shared rebased scale.** Every sector is
 * rebased to 100 at the start of the window, so eleven instruments trading
 * between $30 and $250 become directly comparable. A number tells you where
 * a sector ended; the line tells you how it got there, and those are
 * different facts — a sector up 4% in a straight line and one up 4% after a
 * 12% round trip are not the same market.
 *
 * **Colour is reserved for meaning.** Sectors are drawn in ink; red and
 * green mark only the sign of a move. Eleven saturated blocks compete with
 * each other and nothing reads as important, so typography and position
 * carry the hierarchy instead.
 *
 * **Everything is real.** Breadth history and sector paths are recomputed
 * from the same price series the panel already fetched — no fabricated
 * trend, no placeholder series, no smoothing that invents shape.
 *
 * It is a panel like every other on the page, and the sectors are a table
 * like every other: the same rows, the same header, the same hover.
 */

import Link from 'next/link'
import { Fragment, useMemo, useState, type KeyboardEvent } from 'react'

import { Panel, Value } from '@/components/system'
import { Segmented } from '@/components/system/composition'
import { type SectorRow } from '@/lib/dashboardInsights'
import { fmtSigned } from '@/lib/format'

/**
 * Exactly what this map reads, and nothing more.
 *
 * It previously took the full dashboard `Breadth`, which meant every caller had
 * to produce fields the map never touches — and the one caller that could not
 * was reaching for a cast to get past it. A component that declares its real
 * requirements can be handed real data. The index quotes are drawn further down
 * the page in Leadership, and the server's note on how breadth is measured in
 * Breadth, so the map does not repeat them.
 */
export interface MapBreadth {
  breadth_score: number | null
  sectors_above_50d?: number | null
  sector_count?: number | null
  /** Breadth through time. The component reads `score`, so a payload carrying
   *  `value` or bare numbers is a different series and must be converted by the
   *  caller rather than guessed at here. */
  history?: { date: string; score: number }[]
}

/* ── interpretation ───────────────────────────────────────────────────────── */

export interface Verdict {
  headline: string
  detail: string
  tone: 'pos' | 'warn' | 'neg' | 'neutral'
}

/** The score alone is a number. This is what it means. */
export function readScore(score: number | null, positive21: number, count: number): Verdict {
  if (score === null) {
    return { headline: 'Unavailable', detail: 'Sector data did not load.', tone: 'neutral' }
  }
  const shortTerm = count > 0 ? (positive21 / count) * 100 : 0
  const narrowing = score >= 60 && shortTerm < score - 25

  if (narrowing) {
    return {
      headline: 'Narrowing',
      detail: `${score}% hold their 50-day average but only ${Math.round(shortTerm)}% are positive over 21 days — leadership is thinning.`,
      tone: 'warn',
    }
  }
  if (score >= 80) {
    return {
      headline: 'Broad participation',
      detail: 'Nearly every sector is above its 50-day average. Rallies this wide are rarely driven by a single theme.',
      tone: 'pos',
    }
  }
  if (score >= 60) {
    return { headline: 'Healthy', detail: 'A clear majority of sectors are trending above their 50-day average.', tone: 'pos' }
  }
  if (score >= 40) {
    return { headline: 'Mixed', detail: 'Sectors are split. Moves here tend to be rotation rather than direction.', tone: 'neutral' }
  }
  if (score >= 20) {
    return { headline: 'Narrow', detail: 'Most sectors are below their 50-day average. Index strength, if any, rests on few names.', tone: 'warn' }
  }
  return { headline: 'Broad weakness', detail: 'Participation has collapsed across almost every sector.', tone: 'neg' }
}

const TONE: Record<Verdict['tone'], string> = {
  pos: 'var(--e-pos)', warn: 'var(--e-warn)', neg: 'var(--e-neg)', neutral: 'var(--ink-muted)',
}

const signed = (v: number | null, digits = 1) =>
  v === null ? '—' : `${fmtSigned(v, digits)}%`

/** Which change ranks the sectors. */
type Horizon = 'strength_21d' | 'momentum_63d'

/* Leadership over 21 days and over 63 days are different questions, and the
   gap between them is itself the signal: a sector top of the short list and
   mid-table on the long one is rotating in. */
const HORIZONS: ReadonlyArray<{ value: Horizon; label: string; title: string }> = [
  { value: 'strength_21d', label: '21 days', title: 'Rank the sectors by their change over 21 trading days' },
  { value: 'momentum_63d', label: '63 days', title: 'Rank the sectors by their change over 63 trading days' },
]

/* ── the read: how many sectors, and what the rule makes of it ────────────── */

/**
 * Breadth, said once and in words. The count is the figure; the score the
 * backend derives from it is the same reading as a percent, so it is printed
 * only when the count is missing. The verdict word is the rule's own reading
 * and the one thing here that takes a colour. The ninety days behind it are
 * the Breadth chart further down, with axes, so no second trend is drawn.
 */
function BreadthRead({ breadth, verdict, positive21, positive63, total }: {
  breadth: MapBreadth; verdict: Verdict
  positive21: number; positive63: number; total: number
}) {
  const above = breadth.sectors_above_50d
  const count = breadth.sector_count
  const score = breadth.breadth_score

  return (
    <div className="mm-read">
      <p className="mm-read__lead">
        {typeof above === 'number' && typeof count === 'number' && count > 0 ? (
          <><span className="mm-read__count">{above} of {count}</span> sectors are above their 50-day average.</>
        ) : score !== null ? (
          <><span className="mm-read__count">{score}%</span> of sectors are above their 50-day average.</>
        ) : 'Breadth was not reported.'}
      </p>

      <span className="mm-read__verdict" style={verdict.tone === 'neutral' ? undefined : { color: TONE[verdict.tone] }}>
        {verdict.headline}
      </span>
      <p className="mm-read__detail">{verdict.detail}</p>

      <dl className="mm-read__stats">
        {([
          ['Up over 21 days', positive21, total],
          ['Up over 63 days', positive63, total],
        ] as const).map(([label, n, d]) => (
          <div key={label} className="mm-read__stat">
            <dt>{label}</dt>
            <dd><strong>{n}</strong><span> of {d}</span></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/* ── the map: eleven sectors, ninety days each ────────────────────────────── */

function Spark({ points, positive, active }: {
  points: number[]; positive: boolean; active: boolean
}) {
  if (points.length < 4) return <span className="mm-spark" aria-hidden />
  const w = 140, h = 20
  const lo = Math.min(...points)
  const hi = Math.max(...points)
  const span = hi - lo || 1
  const y = (v: number) => h - ((v - lo) / span) * (h - 4) - 2
  const d = points.map((v, i) => `${(i / (points.length - 1)) * w},${y(v)}`).join(' ')

  return (
    <svg className="mm-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <line x1="0" y1={y(points[0])} x2={w} y2={y(points[0])}
            stroke="var(--rule)" strokeWidth="0.75" strokeDasharray="2 3" />
      <polyline points={d} fill="none" strokeWidth={active ? 2 : 1.25}
                stroke={positive ? 'var(--e-pos)' : 'var(--e-neg)'}
                vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function SectorMap({ sectors, horizon, active, onActive }: {
  sectors: SectorRow[]; horizon: Horizon; active: string | null; onActive: (s: string | null) => void
}) {
  // Only one sector is open at a time: this is a scan surface, and a
  // column of simultaneously expanded rows destroys the comparison the
  // table exists for.
  const [open, setOpen] = useState<string | null>(null)
  const sorted = useMemo(
    () => [...sectors].sort((a, b) => ((b[horizon] ?? -999) as number) - ((a[horizon] ?? -999) as number)),
    [sectors, horizon],
  )

  /* Arrow keys walk the sector list.
     The map is a ranked table people scan top-to-bottom; making them Tab
     through it means every row also stops on whatever controls the
     disclosure exposed. Home/End jump to the strongest and weakest sector,
     which is the comparison the ranking exists for. Enter or Space opens a
     sector: the key presses the row's button, and the click reaches the row. */
  const walk = (event: KeyboardEvent<HTMLButtonElement>, isOpen: boolean) => {
    if (event.key === 'Escape' && isOpen) { setOpen(null); return }
    const rows = Array.from(event.currentTarget.closest('tbody')?.querySelectorAll<HTMLElement>('.mm-t__open') ?? [])
    const here = rows.indexOf(event.currentTarget)
    const to = event.key === 'ArrowDown' ? here + 1
      : event.key === 'ArrowUp' ? here - 1
        : event.key === 'Home' ? 0
          : event.key === 'End' ? rows.length - 1 : null
    if (to === null) return
    const target = rows[Math.max(0, Math.min(rows.length - 1, to))]
    if (target) { event.preventDefault(); target.focus() }
  }

  return (
    <div className="mm-map sys-scroll-x">
      <table className="sys-table mm-t">
        <caption className="visually-hidden">
          Sectors ranked by their change over {horizon === 'strength_21d' ? '21' : '63'} trading days.
          Arrow keys move between sectors; Enter opens one.
        </caption>
        <thead>
          <tr>
            <th scope="col">Sector</th>
            <th scope="col" className="mm-t__spark">90 trading days</th>
            <th scope="col" className="num">21 days</th>
            <th scope="col" className="num">63 days</th>
            <th scope="col" className="num">Volatility</th>
            <th scope="col">50-day average</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => {
            const up = (s.strength_21d ?? 0) >= 0
            const isActive = active === s.symbol
            const isOpen = open === s.symbol
            return (
              <Fragment key={s.symbol}>
                <tr
                  className="mm-t__row"
                  data-on={isActive ? '' : undefined}
                  data-selected={isOpen ? 'true' : undefined}
                  onMouseEnter={() => onActive(s.symbol)}
                  onMouseLeave={() => onActive(null)}
                  // For a pointer only: the keyboard has the button inside.
                  tabIndex={-1}
                  onClick={() => setOpen(isOpen ? null : s.symbol)}
                >
                  <td>
                    {/* The row's one control, reading as its first cell. Its click
                        reaches the row, which opens wherever it is pressed. */}
                    <button
                      type="button"
                      className="sys-focusable mm-t__open"
                      aria-expanded={isOpen}
                      aria-label={`${s.name}, ${signed(s.strength_21d)} over 21 days, ${s.above_50d ? 'above' : 'below'} its 50-day average`}
                      onFocus={() => onActive(s.symbol)}
                      onBlur={() => onActive(null)}
                      onKeyDown={(event) => walk(event, isOpen)}
                    >
                      <span className="sys-mono">{s.symbol}</span>
                      <span className="mm-t__name">{s.name}</span>
                    </button>
                  </td>
                  <td className="mm-t__spark">
                    <Spark points={s.history ?? []} positive={up} active={isActive} />
                  </td>
                  <td className="num"><Value value={s.strength_21d} kind="percent" digits={1} signed tone /></td>
                  <td className="num"><Value value={s.momentum_63d} kind="percent" digits={1} signed tone /></td>
                  <td className="num"><Value value={s.volatility} kind="percent" digits={0} /></td>
                  <td className="mm-t__side">{s.above_50d ? 'Above' : 'Below'}</td>
                </tr>
                {/* Opening a sector turns a reading into a next step. The row
                    carries no constituent list — the dashboard payload does not
                    contain one and inventing holdings would be fabricated
                    research — so the action offered is the one the data actually
                    supports: the sector ETF is itself a real ticker with a real
                    report at /company/{symbol}. The payload's sector `verdict` is
                    not shown: it is a blend of the two price changes on the row,
                    not a reading from the scoring engine, and calling it one
                    would be a claim the code does not back. */}
                {isOpen ? (
                  <tr className="mm-t__more">
                    <td colSpan={6}>
                      <div role="region" aria-label={`${s.name} detail`}>
                        <Link href={`/company/${encodeURIComponent(s.symbol)}`} className="sys-btn sys-btn--ghost sys-btn--xs">
                          Research {s.symbol}
                        </Link>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* ── panel ────────────────────────────────────────────────────────────────── */

export default function MarketMap({ breadth, sectors, source }: {
  breadth: MapBreadth; sectors: SectorRow[]
  /** The vendors the sector prices came from, named in the panel's footer. */
  source?: string
}) {
  const [active, setActive] = useState<string | null>(null)
  const [horizon, setHorizon] = useState<Horizon>('strength_21d')

  const positive21 = sectors.filter((s) => (s.strength_21d ?? 0) > 0).length
  const positive63 = sectors.filter((s) => (s.momentum_63d ?? 0) > 0).length
  const verdict = readScore(breadth.breadth_score, positive21, sectors.length)

  return (
    <Panel
      title="Market map"
      subtitle={`${sectors.length} sectors over 90 trading days, each starting at 100`}
      actions={sectors.length > 0 ? (
        <>
          <span className="sys-meta">Rank by</span>
          <Segmented<Horizon> label="Rank sectors by their change over" options={HORIZONS} value={horizon} onChange={setHorizon} />
        </>
      ) : undefined}
      flush
      source={source}
    >
      <div className="mm-body">
        <BreadthRead breadth={breadth} verdict={verdict}
                     positive21={positive21} positive63={positive63} total={sectors.length} />
        {sectors.length > 0
          ? <SectorMap sectors={sectors} horizon={horizon} active={active} onActive={setActive} />
          : <p className="sys-empty mm-map">Sector data did not load.</p>}
      </div>
    </Panel>
  )
}
