'use client'

/**
 * The sector fan.
 *
 * Eleven sector funds leave the same point on the same day and are followed to
 * the latest close. Each line runs straight into its own row of the table, so
 * the drawing and the figures are one object: there is no key to look up, and
 * the rows are in the order the lines end.
 *
 * The lines are all one ink. Which way a fund has gone is already drawn, and
 * eleven colours would say nothing the heights do not. At rest the leader and
 * the laggard, the first and last rows, are drawn a step darker over the
 * others, so the picture says where the spread runs before anything is
 * pointed at. Pointing at a line, or moving to its row, brings that one
 * forward.
 *
 * Reads the same market snapshot as the band above it, through the shared
 * cache, so the two cannot disagree and the page asks once.
 */

import Link from 'next/link'
import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'

import { Panel, Value } from '@/components/system'
import { fmtSigned } from '@/lib/format'
import { readResource } from '@/lib/resource'
import { down, layFan, nearest, type FanInput } from '@/lib/sectorFan'

/** The leaders' width, in their own drawing units. */
const LEAD = 64

interface Point { symbol: string; day: number }

const pct = (v: number) => `${(v * 100).toFixed(2)}%`
const ago = (n: number) => (n === 0 ? 'latest close' : `${n} trading day${n === 1 ? '' : 's'} ago`)

export default function SectorFan() {
  const [answer, setAnswer] = useState<{ sectors: FanInput[]; available?: number; expected?: number } | { error: string } | null>(null)
  /** The row brought forward from the table, and the day being read off a line, if any. */
  const [on, setOn] = useState<string | null>(null)
  const [at, setAt] = useState<Point | null>(null)

  useEffect(() => {
    let alive = true
    readResource<{ sectors?: FanInput[]; coverage?: { sectors?: { available?: number; expected?: number } } }>('/api/dashboard', 'snapshot')
      .then((d) => {
        if (alive) setAnswer({ sectors: d.sectors ?? [], available: d.coverage?.sectors?.available, expected: d.coverage?.sectors?.expected })
      })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [])

  const fan = useMemo(() => (answer && 'sectors' in answer ? layFan(answer.sectors) : null), [answer])
  // Each line's path, worked out once per answer rather than on every hover.
  const paths = useMemo(() => {
    const out = new Map<string, string>()
    if (!fan || fan.closes < 2) return out
    const last = fan.closes - 1
    for (const r of fan.rows) {
      if (!r.points.length) continue
      out.set(r.symbol, r.points.map((v, i) => `${i ? 'L' : 'M'}${((i / last) * 1000).toFixed(1)} ${(down(fan, v) * 1000).toFixed(1)}`).join(''))
    }
    return out
  }, [fan])

  // The band above already says when the market could not be read.
  if (answer && (!fan || !fan.rows.length)) return null

  const rows = fan?.rows ?? []
  const drawn = rows.filter((r) => r.points.length)
  const n = fan ? rows.length : 11
  const last = fan ? fan.closes - 1 : 0
  const x = (day: number) => (last > 0 ? (day / last) * 1000 : 0)
  const y = (v: number) => (fan ? down(fan, v) : 0)
  const shown = at?.symbol ?? on
  // The first and last funds with a change: the two ends of the spread.
  const ranked = rows.filter((r) => r.change !== null)
  const edges = new Set(ranked.length ? [ranked[0].symbol, ranked[ranked.length - 1].symbol] : [])
  const read = at ? rows.find((r) => r.symbol === at.symbol) : undefined
  const short = answer && 'sectors' in answer && answer.expected && answer.available !== undefined && answer.available < answer.expected
    ? ` ${answer.available} of ${answer.expected} funds answered.` : ''

  const point = (e: PointerEvent<HTMLDivElement>) => {
    if (!fan || last < 1) return
    const box = e.currentTarget.getBoundingClientRect()
    const day = Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last)
    const symbol = nearest(fan, day, (e.clientY - box.top) / box.height)
    if (symbol) setAt({ symbol, day })
  }

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { setAt(null); return }
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 } as Record<string, number>)[e.key]
    if (step === undefined || !drawn.length) return
    e.preventDefault()
    if (!at) { setAt({ symbol: drawn[0].symbol, day: last }); return }
    const i = Math.max(0, drawn.findIndex((r) => r.symbol === at.symbol))
    const j = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : i
    setAt({
      symbol: drawn[Math.min(drawn.length - 1, Math.max(0, j))].symbol,
      day: Math.min(last, Math.max(0, at.day + step)),
    })
  }

  return (
    <Panel
      title="Sectors"
      subtitle={fan
        ? `${rows.length} sector funds on one scale. Each line starts at 0% ${fan.span} trading days ago.${short}`
        : 'Reading the market…'}
    >
      <div className="fan__body" data-on={shown ? '' : undefined} aria-busy={!fan} style={{ '--n': n } as CSSProperties}>
        <div className="fan__scale" aria-hidden>
          {fan && drawn.length ? fan.ticks.map((t) => (
            <span key={t} className="fan__tick" style={{ top: pct(y(t)) }}>{t === 0 ? '0' : `${fmtSigned(t, 0)}%`}</span>
          )) : null}
        </div>

        <div className="fan__plot">
          <p className="fan__read">
            <span className="fan__cap" aria-hidden hidden={Boolean(read)}>Change since the first day</span>
            <span aria-live="polite">
              {read && at ? (
                <>
                  <b>{read.name}</b> {fmtSigned(read.points[at.day], 1)}% <span>· {ago(last - at.day)}</span>
                </>
              ) : null}
            </span>
          </p>
          <div
            className="fan__field"
            role="group"
            tabIndex={drawn.length ? 0 : -1}
            aria-label="Sector lines. Left and right arrow keys move through the days, up and down move between sectors."
            onPointerMove={point}
            onPointerLeave={() => setAt(null)}
            onKeyDown={key}
            onBlur={() => setAt(null)}
          >
            {fan && drawn.length ? (
              <svg className="fan__svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden focusable="false">
                {fan.ticks.map((t) => (
                  <path key={t} className="fan__grid" data-zero={t === 0 ? '' : undefined} d={`M0 ${(y(t) * 1000).toFixed(1)}H1000`} />
                ))}
                {/* The two ends last, so the band does not cross over them. */}
                {[...drawn.filter((r) => !edges.has(r.symbol)), ...drawn.filter((r) => edges.has(r.symbol))].map((r) => (
                  <path key={r.symbol} className="fan__line" data-edge={edges.has(r.symbol) ? '' : undefined} d={paths.get(r.symbol)} />
                ))}
                {/* The line brought forward is drawn again on top, so no other line crosses over it. */}
                {shown && paths.has(shown) ? <path className="fan__line fan__line--on" d={paths.get(shown)} /> : null}
              </svg>
            ) : null}
            {fan && drawn.length ? (
              <>
                {/* Every line leaves one point, and ends at a dot its leader picks up. */}
                <span className="fan__origin" style={{ top: pct(y(0)) }} aria-hidden />
                {drawn.map((r) => (
                  <span
                    key={r.symbol}
                    className="fan__end"
                    data-on={r.symbol === shown ? '' : undefined}
                    data-edge={edges.has(r.symbol) ? '' : undefined}
                    style={{ top: pct(y(r.change ?? 0)) }}
                    aria-hidden
                  />
                ))}
              </>
            ) : null}
            {read && at ? (
              <>
                <span className="fan__cursor" style={{ left: `${x(at.day) / 10}%` }} aria-hidden />
                <span className="fan__dot" style={{ left: `${x(at.day) / 10}%`, top: pct(y(read.points[at.day])) }} aria-hidden />
              </>
            ) : null}
          </div>
          <p className="fan__ends" aria-hidden>
            <span>{fan ? `${fan.span} trading days ago` : ''}</span>
            <span>{fan ? 'Latest close' : ''}</span>
          </p>
        </div>

        <svg className="fan__leads" viewBox={`0 0 ${LEAD} 1000`} preserveAspectRatio="none" aria-hidden focusable="false">
          {rows.map((r, i) => {
            if (r.change === null) return null
            const from = (y(r.change) * 1000).toFixed(1)
            const to = (((i + 0.5) / n) * 1000).toFixed(1)
            return (
              <path
                key={r.symbol}
                className="fan__lead"
                data-on={r.symbol === shown ? '' : undefined}
                data-edge={edges.has(r.symbol) ? '' : undefined}
                d={`M0 ${from}C${LEAD / 2} ${from} ${LEAD / 2} ${to} ${LEAD} ${to}`}
              />
            )
          })}
        </svg>

        <div className="fan__table sys-scroll-x">
          <table className="sys-table fan__t">
            <caption className="visually-hidden">
              Sector funds, ordered by their change over the last {fan?.span ?? ''} trading days, highest first. The lines above draw the same figures.
            </caption>
            <thead>
              <tr>
                <th scope="col">Sector</th>
                <th scope="col" className="num">{fan ? `${fan.span} days` : 'Change'}</th>
                <th scope="col" className="num">21 days</th>
                <th scope="col">50-day average</th>
              </tr>
            </thead>
            <tbody>
              {fan ? rows.map((r) => (
                <tr
                  key={r.symbol}
                  data-on={r.symbol === shown ? '' : undefined}
                  onPointerEnter={() => setOn(r.symbol)}
                  onPointerLeave={() => setOn(null)}
                >
                  <th scope="row">
                    <Link
                      href={`/company/${encodeURIComponent(r.symbol)}`}
                      onFocus={() => setOn(r.symbol)}
                      onBlur={() => setOn(null)}
                    >
                      {r.name} <small>{r.symbol}</small>
                    </Link>
                  </th>
                  <td className="num" title={r.change === null ? 'Not enough price history to compare' : undefined}>
                    <Value value={r.change} kind="percent" digits={1} signed tone />
                  </td>
                  <td className="num"><Value value={r.strength} kind="percent" digits={1} signed tone /></td>
                  <td className="fan__side">{r.above === null ? <span className="sys-null">—</span> : r.above ? 'Above' : 'Below'}</td>
                </tr>
              )) : Array.from({ length: n }, (_, i) => (
                <tr key={i} aria-hidden><td colSpan={4}><span className="sys-skeleton" style={{ width: `${86 - i * 3}%`, height: 10 }} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  )
}
