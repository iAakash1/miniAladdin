/**
 * Analytical chart primitives.
 *
 * Hand-built SVG rather than a charting library, for three reasons that matter
 * here. Units and methodology have to travel with the plot, which no generic
 * library models. Missing data has to be visibly missing rather than
 * interpolated across, and every library's default is to interpolate. And a
 * terminal draws many small plots at once, where a library's per-chart runtime
 * cost is paid over and over.
 *
 * Every chart takes an explicit `unit` and renders an honest empty state. None
 * of them invent a point, smooth a gap, or extend a series to fill the frame.
 */
'use client'

import { Fragment, useCallback, useId, useMemo, useRef, useState, type ReactNode } from 'react'

import { bounds, commit, MIN_SPAN, type Window } from '@/lib/chart-window'
import { format, type Kind } from '@/lib/quantity'

import { useChartCursor } from './ChartCursor'
import { Value } from './index'

export interface Point {
  /** x is a date string or an index. Rendering treats it as ordinal. */
  x: string | number
  /** null is a gap, and is drawn as a gap. */
  y: number | null
}

const PAD = { top: 8, right: 8, bottom: 18, left: 48 }

/** Axis text is drawn at the stylesheet's type floor (--t-micro), never below it. */
const AXIS_FONT = 10
/** One monospace glyph's advance at AXIS_FONT, for sizing a chip to its text. */
const GLYPH = 6.1

const DEFAULT_WIDTH = 640
const MIN_WIDTH = 240

/**
 * The width a chart is actually drawn at, in CSS pixels.
 *
 * The plot used to be laid out in a fixed 640-unit viewBox and stretched to
 * `width="100%"` inside a fixed height. An SVG keeps its aspect ratio unless
 * told otherwise, so in a panel wider than 640 the drawing sat centred with
 * empty bands either side, while the pointer maths and the HTML readout
 * assumed it filled the element: the crosshair landed on the wrong
 * observation. In a panel narrower than 640 the whole drawing, labels
 * included, shrank with it — 9px text on a phone came out near 5px.
 *
 * Laying the plot out in real pixels removes both: one unit is one CSS pixel,
 * labels are the size they say, and a pointer x maps to an observation
 * directly. Attach the returned ref to the element whose width the chart
 * should take. A callback ref, because a chart that starts empty and later
 * receives data mounts its element after the first effect has run.
 */
function useChartWidth(): [(el: Element | null) => void, number] {
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const observer = useRef<ResizeObserver | null>(null)
  const attach = useCallback((el: Element | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const measure = () => {
      const next = Math.max(MIN_WIDTH, Math.round(el.getBoundingClientRect().width))
      setWidth((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [attach, width]
}

function extent(values: number[]): [number, number] {
  if (!values.length) return [0, 1]
  let lo = values[0]
  let hi = values[0]
  for (const v of values) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1
    return [lo - pad, hi + pad]
  }
  return [lo, hi]
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo
  if (span <= 0) return [lo]
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag
  const start = Math.ceil(lo / step) * step
  const out: number[] = []
  for (let v = start; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(10)))
  return out
}

/** The fewest decimals that write the tick step exactly: 20 needs none, 2.5 one, 0.05 two. */
function stepDigits(step: number): number {
  for (let d = 0; d <= 6; d++) {
    const scaled = step * 10 ** d
    // A step that rounds to nothing at this many decimals is not written by it.
    if (Math.round(scaled) !== 0 && Math.abs(Math.round(scaled) - scaled) < 1e-6 * Math.max(1, Math.abs(scaled))) return d
  }
  return 6
}

/** An axis label. Given the tick step, every label on the axis carries the same
 *  number of decimals and no more than the step needs, so an axis reads
 *  20, 40, 60 rather than 20.00, 40.00, 60.00. */
export function fmtTick(v: number, step?: number): string {
  const a = Math.abs(v)
  if (a === 0) return '0'
  // Thousands and millions take their decimals from the step at that scale,
  // so 99,500 / 100,000 / 100,500 read 99.5k / 100.0k / 100.5k, not 100k three times.
  if (a >= 1e6) return `${(v / 1e6).toFixed(step && step > 0 ? stepDigits(step / 1e6) : 1)}M`
  if (a >= 1000) return `${(v / 1000).toFixed(step && step > 0 ? stepDigits(step / 1000) : a >= 10000 ? 0 : 1)}k`
  // A step too fine for six decimals is written as exponents, not as zeros.
  if (step && step >= 1e-6) return v.toFixed(stepDigits(step))
  if (a < 0.0001) return v.toExponential(1)
  if (a < 1) return v.toFixed(a < 0.01 ? 4 : 3)
  return v.toFixed(2)
}

/* ── shared frame ─────────────────────────────────────────────────────── */

export function ChartFrame({
  title, unit, method, height = 180, children, empty, footer,
}: {
  title?: string
  unit?: string
  method?: string
  height?: number
  children: ReactNode
  empty?: boolean
  footer?: ReactNode
}) {
  return (
    <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 'var(--d-1)' }}>
      {title || unit ? (
        <figcaption style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--d-2)' }}>
          {title ? <span className="sys-label">{title}</span> : <span />}
          {unit ? <span className="sys-meta" title={method}>{unit}</span> : null}
        </figcaption>
      ) : null}
      {empty ? (
        <div
          style={{
            height, display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px dashed var(--rule)', color: 'var(--ink-faint)',
            fontSize: 'var(--t-meta)', fontFamily: 'var(--font-num)',
          }}
        >
          no observations
        </div>
      ) : children}
      {footer}
    </figure>
  )
}

/* ── time series ───────────────────────────────────────────────────────── */

/**
 * One line on a chart, and what it is.
 *
 * A series carries its own semantic kind because a chart may hold more than
 * one, and two lines on a shared vertical axis are a claim that they are
 * measured in the same thing. An information coefficient and a return are both
 * small dimensionless-looking numbers; drawn together on one axis they look
 * like a comparison and are not one.
 */
export interface Series {
  name: string
  points: Point[]
  color?: string
  dashed?: boolean
  /** What this line measures. Falls back to the chart's kind. */
  kind?: Kind
  /** What it was measured against — a target, a horizon, a convention. */
  basis?: string
  /** The object that produced it, for inspection and navigation. */
  object?: { kind: string; id: string; label?: string }
  /** How it was computed, in one line. */
  method?: string
}

export function TimeSeries({
  series, height = 190, unit, method, title, zeroLine = false, band, kind = 'ratio',
  xLabel, frequency, area = false,
}: {
  series: Series[]
  height?: number
  unit?: string
  method?: string
  title?: string
  zeroLine?: boolean
  /** An optional confidence band, drawn behind the lines. */
  band?: { points: Point[]; upper: (number | null)[]; lower: (number | null)[] }
  /** How the readout should render values. Defaults to a bare ratio. */
  kind?: Kind
  /** What the horizontal axis is. Defaults to naming the observation dates. */
  xLabel?: string
  /** How often an observation occurs — daily, per fold, per rebalance. */
  frequency?: string
  /** A soft fill under a single line, as on the company price chart. Only for
   *  a quantity read from the bottom of the axis, such as a share. */
  area?: boolean
}) {
  const [hover, setHover] = useState<number | null>(null)
  // A selection in progress, in whole indices. Null while the pointer is up.
  const [drag, setDrag] = useState<Window | null>(null)
  // The committed window. Null means the whole history, which is the state a
  // chart must return to by default and after any change of input.
  const [view, setView] = useState<Window | null>(null)
  const [hidden, setHidden] = useState<string[]>([])
  const cursor = useChartCursor()
  const id = useId()
  const [measure, width] = useChartWidth()

  const total = series[0]?.points.length ?? 0
  // See lib/chart-window: a window of indices is only meaningful against the
  // series it was drawn on, and is discarded rather than reinterpreted when
  // the input changes underneath it.
  const { from, to } = bounds(view, total)
  const zoomed = to - from < total - 1
  // A chart only reacts to a focus it actually contains. Otherwise pointing at
  // a model in one panel would grey out every unrelated chart on the screen.
  const known = cursor.focus !== null && series.some((s) => s.name === cursor.focus)

  const shown = useMemo(
    () => series.filter((s) => !hidden.includes(s.name)),
    [series, hidden],
  )
  const sliced = useMemo(
    () => shown.map((s) => ({ ...s, points: s.points.slice(from, to + 1) })),
    [shown, from, to],
  )
  const all = useMemo(
    () => sliced.flatMap((s) => s.points.map((p) => p.y)).filter((v): v is number => v !== null && Number.isFinite(v)),
    [sliced],
  )
  const bandValues = useMemo(() => {
    if (!band) return []
    return [...band.upper.slice(from, to + 1), ...band.lower.slice(from, to + 1)]
      .filter((v): v is number => v !== null && Number.isFinite(v))
  }, [band, from, to])

  const n = sliced[0]?.points.length ?? 0
  if (!total || !n || !all.length) {
    return (
      <ChartFrame title={title} unit={unit} method={method} height={height} empty>
        {null}
      </ChartFrame>
    )
  }

  // A filled area is read by its size, so it is measured from zero. Filling
  // from the lowest point made a 45% day look empty beside a 91% one.
  const [lo, hi] = extent([...all, ...bandValues, ...(zeroLine || area ? [0] : [])])
  const W = width
  const H = height
  const iw = W - PAD.left - PAD.right
  const ih = H - PAD.top - PAD.bottom
  const px = (i: number) => PAD.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw)
  const py = (v: number) => PAD.top + ih - ((v - lo) / (hi - lo)) * ih

  const path = (points: Point[]) => {
    const out: string[] = []
    let started = false
    points.forEach((p, i) => {
      if (p.y === null || !Number.isFinite(p.y)) { started = false; return }
      out.push(`${started ? 'L' : 'M'}${px(i).toFixed(2)},${py(p.y).toFixed(2)}`)
      started = true
    })
    return out.join(' ')
  }

  const ticks = niceTicks(lo, hi, 4)
  const labels = sliced[0].points

  // The fill under a single line: one closed shape per unbroken run of points.
  const floor = PAD.top + ih
  const fillPath = (points: Point[]) => {
    const out: string[] = []
    let run: string[] = []
    let first = -1
    let last = -1
    const close = () => {
      if (run.length > 1) out.push(`${run.join(' ')} L${px(last).toFixed(2)},${floor} L${px(first).toFixed(2)},${floor} Z`)
      run = []
    }
    points.forEach((p, i) => {
      if (p.y === null || !Number.isFinite(p.y)) { close(); return }
      if (!run.length) first = i
      run.push(`${run.length ? 'L' : 'M'}${px(i).toFixed(2)},${py(p.y).toFixed(2)}`)
      last = i
    })
    close()
    return out.join(' ')
  }
  const filled = area && sliced.length === 1 ? sliced[0] : null

  /* Two lines on one vertical axis assert they are measured in the same
     thing. Where the series disagree, the chart says so rather than drawing a
     comparison the units do not support — an information coefficient and a
     return are both small and dimensionless-looking, and sharing an axis makes
     them look like the same quantity at different times. */
  const kinds = [...new Set(shown.map((s) => s.kind ?? kind))]
  const bases = [...new Set(shown.map((s) => s.basis).filter(Boolean))]
  const mixedUnits = kinds.length > 1
  const mixedBases = bases.length > 1

  // The shared cursor is a date, not an index: these charts have different
  // lengths and start points, and an index would align the ninth observation
  // of one series with the ninth of another and call that the same moment.
  const shared = cursor.at !== null
    ? labels.findIndex((p) => String(p.x) === cursor.at)
    : -1
  const marked = hover ?? (shared >= 0 ? shared : null)

  /**
   * Pointer x to a whole index within the visible window.
   *
   * Takes the svg the handler is bound to, not the element under the pointer.
   * The two differ exactly where it matters: over the chart's own background
   * the target *is* the root <svg>, and the root's ownerSVGElement is null —
   * so measuring through the target returned no rectangle and no index, and
   * the crosshair appeared only when the pointer happened to cross a drawn
   * line. Most of a chart is empty space, so most of the time it did nothing.
   */
  const indexAt = (clientX: number, svg: SVGSVGElement | null): number | null => {
    const rect = svg?.getBoundingClientRect()
    if (!rect || !rect.width) return null
    const rel = ((clientX - rect.left) / rect.width) * W
    const i = Math.round(((rel - PAD.left) / iw) * (n - 1))
    return i >= 0 && i < n ? i : null
  }

  return (
    <ChartFrame
      title={title} unit={unit} method={method}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--d-3)', flexWrap: 'wrap' }}>
          {mixedUnits || mixedBases ? (
            <span className="sys-meta sys-axis-warning">
              {mixedUnits
                ? `one axis, ${kinds.length} different measures — these lines are not comparable to each other`
                : `measured against ${bases.join(' and ')} — not the same scale`}
            </span>
          ) : null}
          {series.length > 1 ? (
            <div style={{ display: 'flex', gap: 'var(--d-3)', flexWrap: 'wrap' }}>
              {series.map((s) => {
                const off = hidden.includes(s.name)
                return (
                  <button
                    key={s.name}
                    type="button"
                    className="sys-meta sys-legend"
                    aria-pressed={!off}
                    onClick={() => setHidden((h) => (h.includes(s.name) ? h.filter((x) => x !== s.name) : [...h, s.name]))}
                    onPointerEnter={() => cursor.setFocus(s.name)}
                    onPointerLeave={() => cursor.setFocus(null)}
                    data-focus={cursor.focus === s.name ? '' : undefined}
                    title={off ? `show ${s.name}` : `hide ${s.name} — the vertical axis will rescale`}
                  >
                    <span
                      className="sys-legend__key"
                      style={{ background: off ? 'transparent' : (s.color ?? 'var(--ink)'), borderColor: s.color ?? 'var(--ink)' }}
                    />
                    <span style={{ opacity: off ? 0.45 : 1, textDecoration: off ? 'line-through' : 'none' }}>{s.name}</span>
                  </button>
                )
              })}
            </div>
          ) : <span />}
          {zoomed ? (
            <span className="sys-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--d-2)' }}>
              {/* A zoomed chart says so. Without this line a reader can take a
                  local drawdown for the whole history, and the axis rescales
                  under a window, which makes a mild move look severe. */}
              <span style={{ color: 'var(--accent)' }}>
                windowed · {n} of {total} observations · axis rescaled
              </span>
              <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setView(null)}>
                Full range
              </button>
            </span>
          ) : null}
        </div>
      }
    >
      <div className="cx" ref={measure}>
      <svg
        viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img"
        aria-label={title ?? 'time series'}
        onPointerLeave={() => { setHover(null); setDrag(null); cursor.set(null); cursor.setFocus(null) }}
        // A vertical swipe is the browser's to scroll the page with, and it
        // cancels the pointer when it takes the gesture.
        onPointerCancel={() => { setHover(null); setDrag(null); cursor.set(null); cursor.setFocus(null) }}
        onPointerDown={(e) => {
          const i = indexAt(e.clientX, e.currentTarget)
          if (i === null) return
          e.currentTarget.setPointerCapture?.(e.pointerId)
          setDrag({ from: i, to: i })
        }}
        onPointerMove={(e) => {
          const i = indexAt(e.clientX, e.currentTarget)
          setHover(i)
          cursor.set(i === null ? null : String(labels[i]?.x ?? ''))
          if (drag && i !== null) setDrag({ from: drag.from, to: i })
        }}
        onPointerUp={() => {
          if (!drag) return
          setDrag(null)
          const next = commit(drag, from, total)
          if (next) setView(next)
        }}
        onDoubleClick={() => setView(null)}
        style={{ display: 'block', cursor: drag ? 'ew-resize' : 'crosshair', touchAction: 'pan-y' }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={py(t)} y2={py(t)} stroke="var(--rule)" strokeWidth={1} />
            <text x={PAD.left - 5} y={py(t) + 3} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">
              {fmtTick(t, ticks.length > 1 ? ticks[1] - ticks[0] : undefined)}
            </text>
          </g>
        ))}
        {zeroLine && lo < 0 && hi > 0 ? (
          <line x1={PAD.left} x2={W - PAD.right} y1={py(0)} y2={py(0)} stroke="var(--rule-strong)" strokeWidth={1} />
        ) : null}

        {band ? (
          <path
            d={(() => {
              const up = band.upper.slice(from, to + 1)
              const dn = band.lower.slice(from, to + 1)
              return [
                ...up.map((v, i) => (v === null ? '' : `${i === 0 ? 'M' : 'L'}${px(i)},${py(v)}`)),
                ...dn.map((_, i) => {
                  const j = dn.length - 1 - i
                  const v = dn[j]
                  return v === null ? '' : `L${px(j)},${py(v)}`
                }),
                'Z',
              ].filter(Boolean).join(' ')
            })()}
            fill="var(--ink-faint)" opacity={0.12} stroke="none"
          />
        ) : null}

        {filled ? (
          <>
            <defs>
              <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={filled.color ?? 'var(--accent)'} stopOpacity="0.16" />
                <stop offset="100%" stopColor={filled.color ?? 'var(--accent)'} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={fillPath(filled.points)} fill={`url(#${id}-fill)`} stroke="none" />
          </>
        ) : null}

        {sliced.map((s) => {
          // Focus dims the rest rather than hiding them. The point of lifting
          // one model out of six is to see it *against* the other five; drop
          // them and the reader loses the only comparison worth making.
          const dimmed = cursor.focus !== null && cursor.focus !== s.name && known
          return (
            <path
              key={s.name}
              d={path(s.points)}
              fill="none"
              stroke={s.color ?? 'var(--ink)'}
              strokeWidth={cursor.focus === s.name ? 2.2 : 1.4}
              strokeDasharray={s.dashed ? '3 2' : undefined}
              opacity={dimmed ? 0.22 : 1}
              vectorEffect="non-scaling-stroke"
              onPointerEnter={() => cursor.setFocus(s.name)}
            />
          )
        })}

        {drag && Math.abs(drag.to - drag.from) >= MIN_SPAN ? (
          <g>
            <rect
              x={px(Math.min(drag.from, drag.to))}
              width={Math.abs(px(drag.to) - px(drag.from))}
              y={PAD.top} height={ih}
              fill="var(--accent)" opacity={0.1}
            />
            <line x1={px(drag.from)} x2={px(drag.from)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--accent)" strokeWidth={1} />
            <line x1={px(drag.to)} x2={px(drag.to)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--accent)" strokeWidth={1} />
          </g>
        ) : null}

        {marked !== null && !drag ? (
          <g>
            {/* Solid when this chart owns the cursor, dashed when it is
                following another — so the reader can tell which chart they are
                driving from the one they are reading. */}
            <line
              x1={px(marked)} x2={px(marked)} y1={PAD.top} y2={H - PAD.bottom}
              stroke="var(--accent)" strokeWidth={1}
              strokeDasharray={hover === null ? '3 3' : undefined}
              opacity={hover === null ? 0.7 : 1}
            />
            {sliced.map((s) => {
              const p = s.points[marked]
              if (!p || p.y === null) return null
              return <circle key={`${id}-${s.name}`} cx={px(marked)} cy={py(p.y)} r={2.5} fill={s.color ?? 'var(--ink)'} />
            })}
          </g>
        ) : null}

        {/* The axis names itself. A pair of dates at the ends says where the
            window falls and not what the horizontal direction means, which for
            a fold index or a spread sweep is not the same question. */}
        {xLabel ? (
          <text x={W / 2} y={11} textAnchor="middle" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">
            {xLabel}{frequency ? ` · ${frequency}` : ''}
          </text>
        ) : null}
        <text x={PAD.left} y={H - 4} fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">
          {String(labels[0]?.x ?? '')}
        </text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">
          {String(labels[n - 1]?.x ?? '')}
        </text>
        {/* The date, anchored under the hairline rather than centred under the
            chart. A reading that does not sit beneath the thing being read is
            a caption; one that does is part of the instrument. */}
        {marked !== null ? (() => {
          const x = px(marked)
          const label = String(labels[marked]?.x ?? '')
          const w = Math.max(52, label.length * GLYPH + 10)
          // Kept inside the plot so the chip never hangs off either end.
          const cx = Math.min(W - PAD.right - w / 2, Math.max(PAD.left + w / 2, x))
          return (
            <g>
              <rect
                x={cx - w / 2} y={H - PAD.bottom + 3} width={w} height={13}
                fill="var(--p-inverse)" rx={1}
              />
              <text
                x={cx} y={H - PAD.bottom + 12} textAnchor="middle" fontSize={AXIS_FONT}
                fill="var(--p-panel)" fontFamily="var(--font-num)"
              >
                {label}
              </text>
            </g>
          )
        })() : null}

        {/* The value, on the price axis, level with the point under the
            pointer — so the axis answers the question the hairline asks. Only
            for a single series: two lines crossing one axis chip would be a
            reading that belongs to neither. */}
        {marked !== null && sliced.length === 1 && sliced[0].points[marked]?.y != null ? (() => {
          const v = sliced[0].points[marked].y as number
          const y = py(v)
          const text = format(v, kind).text
          const w = Math.max(38, text.length * GLYPH + 8)
          return (
            <g>
              <line
                x1={PAD.left} x2={W - PAD.right} y1={y} y2={y}
                stroke="var(--accent)" strokeWidth={1} opacity={0.35}
                strokeDasharray="2 3"
              />
              {/* Sits in the axis gutter, right edge against the plot. The
                  gutter is PAD.left wide, so a wider chip is clamped to the
                  left margin rather than drawn off the canvas — it covers the
                  tick it replaces, which is the intent: while the pointer is
                  down the axis reads the exact value, not the nearest tick. */}
              <rect x={Math.max(0, PAD.left - 2 - w)} y={y - 6.5} width={w} height={13} fill="var(--p-inverse)" rx={1} />
              <text
                x={Math.max(0, PAD.left - 2 - w) + w / 2} y={y + 3} textAnchor="middle" fontSize={AXIS_FONT}
                fill="var(--p-panel)" fontFamily="var(--font-num)"
              >
                {text}
              </text>
            </g>
          )
        })() : null}
      </svg>

      {/* The one reading the axis chips cannot give: how this session moved
          against the one before it. Rendered as HTML rather than SVG text so
          it uses the same type scale as every other figure on the page — a
          chart whose readout is styled by hand reads as a different product.

          Only for a single series. "Change" across two lines measured on two
          bases is not one number, and the comparison chart already answers
          that question properly in its own column. */}
      {marked !== null && sliced.length === 1 && sliced[0].points[marked]?.y != null ? (() => {
        const v = sliced[0].points[marked].y as number
        const prev = marked > 0 ? sliced[0].points[marked - 1]?.y : null
        const move = prev != null && prev !== 0 ? ((v - prev) / prev) * 100 : null
        // Flips to the left of the hairline past the midpoint so the readout
        // never runs off the right edge of the plot.
        const frac = px(marked) / W
        const flip = frac > 0.62
        return (
          <div
            className={`cx__read${flip ? ' cx__read--left' : ''}`}
            style={{ left: `${frac * 100}%` }}
            aria-hidden
          >
            <div className="cx__date">{String(labels[marked]?.x ?? '')}</div>
            <div className="cx__row">
              <span className="cx__k">{sliced[0].name}</span>
              <span className="cx__v">{format(v, kind).text}</span>
            </div>
            {move !== null ? (
              <div className="cx__row">
                <span className="cx__k">session</span>
                <span className="cx__v">
                  <Value value={move} kind="percent" digits={2} signed tone />
                </span>
              </div>
            ) : null}
          </div>
        )
      })() : null}
      </div>
    </ChartFrame>
  )
}

/* ── drawdown ──────────────────────────────────────────────────────────── */

export function DrawdownChart({
  points, height = 150, title = 'Drawdown', unit = 'return, from peak', method = 'peak_to_trough on the wealth path',
}: { points: Point[]; height?: number; title?: string; unit?: string; method?: string }) {
  const [measure, width] = useChartWidth()
  const finite = points.map((p) => p.y).filter((v): v is number => v !== null && Number.isFinite(v))
  if (finite.length < 2) return <ChartFrame title={title} height={height} empty>{null}</ChartFrame>

  const W = width
  const H = height
  const iw = W - PAD.left - PAD.right
  const ih = H - PAD.top - PAD.bottom
  const lo = Math.min(...finite, 0)
  const px = (i: number) => PAD.left + (i / (points.length - 1)) * iw
  const py = (v: number) => PAD.top + (v / lo) * ih

  const area = [
    `M${px(0)},${PAD.top}`,
    ...points.map((p, i) => (p.y === null ? '' : `L${px(i).toFixed(2)},${py(p.y).toFixed(2)}`)).filter(Boolean),
    `L${px(points.length - 1)},${PAD.top}`, 'Z',
  ].join(' ')

  const trough = finite.reduce((a, b) => Math.min(a, b), 0)

  return (
    <ChartFrame title={title} unit={unit} method={method}>
      <svg ref={measure} viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="drawdown" style={{ display: 'block' }}>
        <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top} y2={PAD.top} stroke="var(--rule-strong)" />
        <path d={area} fill="var(--e-neg)" opacity={0.16} stroke="var(--e-neg)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <text x={PAD.left - 5} y={PAD.top + 3} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">0</text>
        <text x={PAD.left - 5} y={PAD.top + ih} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">{fmtTick(trough)}</text>
      </svg>
    </ChartFrame>
  )
}

/* ── histogram ─────────────────────────────────────────────────────────── */

export function Histogram({
  values, bins = 28, height = 160, title, unit, marks, sided = false,
}: {
  values: number[]
  bins?: number
  height?: number
  title?: string
  unit?: string
  /** Vertical rules — a VaR cutoff, a mean, a threshold. */
  marks?: { at: number; label: string; color?: string }[]
  /** Colour both sides of zero, as a book's shorts and longs are, rather
   *  than only a loss tail. */
  sided?: boolean
}) {
  const [measure, canvas] = useChartWidth()
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length < 2) return <ChartFrame title={title} unit={unit} height={height} empty>{null}</ChartFrame>

  const [lo, hi] = extent(finite)
  const width = (hi - lo) / bins
  const counts = new Array(bins).fill(0)
  for (const v of finite) {
    const i = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / width)))
    counts[i] += 1
  }
  const peak = Math.max(...counts)

  const W = canvas
  const H = height
  const iw = W - PAD.left - PAD.right
  const ih = H - PAD.top - PAD.bottom
  const bx = (i: number) => PAD.left + (i / bins) * iw
  const bw = iw / bins - 1
  const mx = (v: number) => PAD.left + ((v - lo) / (hi - lo)) * iw

  return (
    <ChartFrame title={title} unit={unit} method={`${finite.length} observations, ${bins} bins`}>
      <svg ref={measure} viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="distribution" style={{ display: 'block' }}>
        {counts.map((c, i) => (
          <rect
            key={i}
            x={bx(i)} width={Math.max(1, bw)}
            y={PAD.top + ih - (c / peak) * ih}
            height={(c / peak) * ih}
            fill={lo + i * width < 0 ? 'var(--e-neg)' : sided ? 'var(--e-pos)' : 'var(--ink-muted)'}
            opacity={0.55}
          />
        ))}
        {marks?.map((m) => (
          <g key={m.label}>
            <line x1={mx(m.at)} x2={mx(m.at)} y1={PAD.top} y2={PAD.top + ih} stroke={m.color ?? 'var(--ink)'} strokeWidth={1} strokeDasharray="3 2" />
            {/* A rule near the right edge labels itself on its left, so the
                text is never clipped by the canvas. */}
            {mx(m.at) > W - PAD.right - (m.label.length * GLYPH + 8) ? (
              <text x={mx(m.at) - 3} y={PAD.top + 9} textAnchor="end" fontSize={AXIS_FONT} fill={m.color ?? 'var(--ink)'} fontFamily="var(--font-num)">{m.label}</text>
            ) : (
              <text x={mx(m.at) + 3} y={PAD.top + 9} fontSize={AXIS_FONT} fill={m.color ?? 'var(--ink)'} fontFamily="var(--font-num)">{m.label}</text>
            )}
          </g>
        ))}
        <text x={PAD.left} y={H - 4} fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">{fmtTick(lo)}</text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">{fmtTick(hi)}</text>
      </svg>
    </ChartFrame>
  )
}

/* ── correlation / covariance matrix ───────────────────────────────────── */

export function Matrix({
  labels, values, title, unit = 'correlation', diverging = true,
}: {
  labels: string[]
  /** Row-major. null is an unmeasured pair and is drawn as such, not as 0. */
  values: (number | null)[][]
  title?: string
  unit?: string
  diverging?: boolean
}) {
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null)
  if (!labels.length) return <ChartFrame title={title} unit={unit} empty>{null}</ChartFrame>

  const n = labels.length
  const cell = Math.max(12, Math.min(30, Math.floor(560 / n)))
  const gutter = Math.min(104, Math.max(48, ...labels.map((l) => l.length * GLYPH)))
  const W = gutter + n * cell + 8
  const H = gutter + n * cell + 8

  const fill = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) return 'transparent'
    const a = Math.min(1, Math.abs(v))
    if (!diverging) return `color-mix(in srgb, var(--ink) ${a * 70}%, transparent)`
    return v >= 0
      ? `color-mix(in srgb, var(--e-pos) ${a * 72}%, transparent)`
      : `color-mix(in srgb, var(--e-neg) ${a * 72}%, transparent)`
  }

  return (
    <ChartFrame title={title} unit={unit} method="an unmeasured pair is drawn hatched, never as zero">
      <div className="sys-scroll-x">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={title ?? 'matrix'} style={{ display: 'block' }}>
          <defs>
            <pattern id="sys-nomeasure" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="4" stroke="var(--ink-faint)" strokeWidth="1" opacity="0.5" />
            </pattern>
          </defs>
          {labels.map((l, i) => (
            <text key={`r${l}`} x={gutter - 4} y={gutter + i * cell + cell / 2 + 3} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-muted)" fontFamily="var(--font-num)">
              {l.length > 16 ? `${l.slice(0, 15)}…` : l}
            </text>
          ))}
          {labels.map((l, j) => (
            <text
              key={`c${l}`} x={gutter + j * cell + cell / 2} y={gutter - 5}
              textAnchor="start" fontSize={AXIS_FONT} fill="var(--ink-muted)" fontFamily="var(--font-num)"
              transform={`rotate(-60 ${gutter + j * cell + cell / 2} ${gutter - 5})`}
            >
              {l.length > 16 ? `${l.slice(0, 15)}…` : l}
            </text>
          ))}
          {values.map((row, i) =>
            row.map((v, j) => (
              <rect
                key={`${i}-${j}`}
                x={gutter + j * cell} y={gutter + i * cell}
                width={cell - 1} height={cell - 1}
                fill={v === null ? 'url(#sys-nomeasure)' : fill(v)}
                stroke={hover && hover.i === i && hover.j === j ? 'var(--rule-focus)' : 'var(--rule)'}
                strokeWidth={hover && hover.i === i && hover.j === j ? 1.5 : 0.5}
                onMouseEnter={() => setHover({ i, j })}
                onMouseLeave={() => setHover(null)}
              >
                <title>
                  {`${labels[i]} × ${labels[j]}: ${v === null ? 'never observed together' : v.toFixed(3)}`}
                </title>
              </rect>
            )),
          )}
        </svg>
      </div>
    </ChartFrame>
  )
}

/* ── horizontal contribution bars ──────────────────────────────────────── */

export function BarRows({
  rows, unit, title, max, kind = 'ratio', plain = false,
}: {
  rows: {
    label: string
    value: number | null
    note?: string
    /** Documented measure name. Makes the row's value inspectable. */
    method?: string
  }[]
  unit?: string
  title?: string
  max?: number
  /** A size rather than a gain: drawn in ink, because more is not better. */
  plain?: boolean
  /**
   * How the row values should read. A count of 129 configurations printed as
   * "129.0000" claims a precision the quantity does not have, and four decimals
   * on an integer is the clearest possible way to say a number was never
   * thought about.
   */
  kind?: Kind
}) {
  const finite = rows.map((r) => r.value).filter((v): v is number => v !== null && Number.isFinite(v))
  if (!finite.length) return <ChartFrame title={title} unit={unit} empty>{null}</ChartFrame>
  const bound = max ?? Math.max(...finite.map(Math.abs))
  const hasNegative = finite.some((v) => v < 0)

  return (
    <ChartFrame title={title} unit={unit}>
      {/* One grid for every row, so the value column fits the widest value
          ("+0.0290 rank corr.") and each bar track keeps the same width —
          bars on different tracks could not be compared by length. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(108px, max-content) minmax(0, 1fr) auto', gridAutoRows: 'var(--row-compact)', alignItems: 'center', columnGap: 'var(--d-2)' }}>
        {rows.map((r) => {
          const v = r.value
          const pct = v === null ? 0 : (Math.abs(v) / bound) * (hasNegative ? 50 : 100)
          return (
            <Fragment key={r.label}>
              {/* The label column fits the longest label, up to 200px, so a
                  name such as F_base_fundamentals is not cut short. */}
              <span className="sys-meta" style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }} title={r.note ?? r.label}>
                {r.label}
              </span>
              <div style={{ position: 'relative', height: 9, background: 'var(--p-sunken)', border: '1px solid var(--rule)' }}>
                {hasNegative ? <span style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--rule-strong)' }} /> : null}
                {v === null ? null : (
                  <span
                    style={{
                      position: 'absolute', top: 0, bottom: 0,
                      left: hasNegative ? (v >= 0 ? '50%' : `${50 - pct}%`) : 0,
                      width: `${pct}%`,
                      background: plain ? 'var(--ink-muted)' : v >= 0 ? 'var(--e-pos)' : 'var(--e-neg)',
                      opacity: 0.65,
                    }}
                  />
                )}
              </div>
              <span className="sys-num" style={{ fontSize: 'var(--t-meta)', whiteSpace: 'nowrap', textAlign: 'right' }}>
                {v === null ? (
                  <span className="sys-null">—</span>
                ) : (
                  // Routed through Value rather than formatted here, so a row
                  // naming a documented measure becomes inspectable like every
                  // other figure in the product.
                  <Value value={v} kind={kind} measure={r.method} title={r.note} />
                )}
              </span>
            </Fragment>
          )
        })}
      </div>
    </ChartFrame>
  )
}

/* ── scatter ───────────────────────────────────────────────────────────── */

export function Scatter({
  points, xLabel, yLabel, height = 220, title,
}: {
  points: { x: number; y: number; label?: string }[]
  xLabel?: string
  yLabel?: string
  height?: number
  title?: string
}) {
  const [measure, canvas] = useChartWidth()
  const usable = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (usable.length < 2) return <ChartFrame title={title} height={height} empty>{null}</ChartFrame>

  const [xlo, xhi] = extent(usable.map((p) => p.x))
  const [ylo, yhi] = extent(usable.map((p) => p.y))
  const W = canvas
  const H = height
  const iw = W - PAD.left - PAD.right
  const ih = H - PAD.top - PAD.bottom
  const px = (v: number) => PAD.left + ((v - xlo) / (xhi - xlo)) * iw
  const py = (v: number) => PAD.top + ih - ((v - ylo) / (yhi - ylo)) * ih

  return (
    <ChartFrame title={title} unit={xLabel && yLabel ? `${xLabel} × ${yLabel}` : undefined}>
      <svg ref={measure} viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="scatter" style={{ display: 'block' }}>
        {niceTicks(ylo, yhi, 4).map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={py(t)} y2={py(t)} stroke="var(--rule)" />
            <text x={PAD.left - 5} y={py(t) + 3} textAnchor="end" fontSize={AXIS_FONT} fill="var(--ink-faint)" fontFamily="var(--font-num)">{fmtTick(t)}</text>
          </g>
        ))}
        {xlo < 0 && xhi > 0 ? <line x1={px(0)} x2={px(0)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--rule-strong)" /> : null}
        {ylo < 0 && yhi > 0 ? <line x1={PAD.left} x2={W - PAD.right} y1={py(0)} y2={py(0)} stroke="var(--rule-strong)" /> : null}
        {usable.map((p, i) => (
          <circle key={i} cx={px(p.x)} cy={py(p.y)} r={2.4} fill="var(--ink-muted)" opacity={0.72}>
            {p.label ? <title>{`${p.label}: ${p.x.toFixed(4)}, ${p.y.toFixed(4)}`}</title> : null}
          </circle>
        ))}
      </svg>
    </ChartFrame>
  )
}
