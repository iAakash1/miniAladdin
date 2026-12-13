/**
 * The sector fan's geometry: every fund's change since the same first day, on
 * one scale, in the order the lines end.
 *
 * Nothing is smoothed, filled in or stretched. The server sends each fund's
 * last closes with the first one set to 100, and no dates. A fund whose
 * history is a different length from the usual one began counting on another
 * day, so its line would start from a different place; it keeps its row and
 * gets no line.
 */

export interface FanInput {
  symbol: string
  name?: string | null
  strength_21d?: number | null
  momentum_63d?: number | null
  above_50d?: boolean | null
  /** Closes, the first one set to 100. */
  history?: Array<number | null> | null
}

export interface FanRow {
  symbol: string
  name: string
  strength: number | null
  above: boolean | null
  /** Change since the first close, in percent, one per close. Empty when it has no line. */
  points: number[]
  change: number | null
}

export interface Fan {
  rows: FanRow[]
  /** Closes per line. */
  closes: number
  /** Trading days of change those closes cover: one fewer than the closes. */
  span: number
  lo: number
  hi: number
  ticks: number[]
}

const STEPS = [1, 2, 5, 10, 20, 50, 100]

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** The length most funds have, the longer one on a tie. */
function usual(lengths: number[]): number {
  const count = new Map<number, number>()
  for (const n of lengths) if (n > 1) count.set(n, (count.get(n) ?? 0) + 1)
  let best = 0
  let most = 0
  for (const [n, k] of count) if (k > most || (k === most && n > best)) { best = n; most = k }
  return best
}

export function layFan(sectors: FanInput[]): Fan {
  const clean = sectors.map((s) => {
    const closes = s.history ?? []
    const whole = closes.length > 1 && closes.every((v) => num(v) !== null)
    return { s, points: whole ? (closes as number[]).map((v) => v - 100) : [] }
  })
  // The usual length, not the longest: one fund with a day more than the
  // others would otherwise cost the other ten their lines.
  const closes = usual(clean.map((c) => c.points.length))
  const rows: FanRow[] = clean.map(({ s, points }) => {
    const drawn = closes && points.length === closes ? points : []
    return {
      symbol: s.symbol,
      name: s.name || s.symbol,
      strength: num(s.strength_21d),
      above: typeof s.above_50d === 'boolean' ? s.above_50d : null,
      points: drawn,
      change: drawn.length ? drawn[drawn.length - 1] : null,
    }
  })
  // In the order the lines end, so no two leaders cross. A row with no line is last.
  rows.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity))

  const all = rows.flatMap((r) => r.points)
  const min = Math.min(0, ...all)
  const max = Math.max(0, ...all)
  const pad = Math.max((max - min) * 0.04, 0.5)
  const lo = min - pad
  const hi = max + pad
  const step = STEPS.find((s) => (hi - lo) / s <= 6) ?? 200
  const ticks: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t === 0 ? 0 : t)
  return { rows, closes, span: Math.max(0, closes - 1), lo, hi, ticks }
}

/** How far down a value sits, from 0 at the top of the scale to 1 at the bottom. */
export function down(fan: Fan, v: number): number {
  return (fan.hi - v) / (fan.hi - fan.lo)
}

/** The row whose line passes nearest a height, on one day. */
export function nearest(fan: Fan, day: number, at: number): string | null {
  let best: string | null = null
  let gap = Infinity
  for (const r of fan.rows) {
    if (!r.points.length) continue
    const d = Math.abs(down(fan, r.points[day]) - at)
    if (d < gap) { gap = d; best = r.symbol }
  }
  return best
}
