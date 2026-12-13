/**
 * The paper account, as the broker reports it.
 *
 * Every account, position and order figure here came from Alpaca's paper
 * environment. None of it is made up locally — no fill is simulated, no
 * average price is derived, no profit is inferred from a price this product
 * happens to know. If the broker did not say it, this module does not have it.
 *
 * That restraint is the point. A research terminal that quietly computes what
 * an account "should" be worth is a terminal that will one day disagree with
 * the broker, and the reader will have no way to tell which of the two is
 * wrong. The one sum below does the opposite: it checks the broker's own
 * figures against each other, and only says so when they agree.
 */

import { clearAuthResourceCache, readAuthResource } from './auth-resource'
import { authFetch } from './persistence'
import { readResource } from './resource'

/** Whether trading is possible at all, and if not, a sentence saying why. */
export interface PaperStatus {
  configured: boolean
  reason: string | null
  environment: string
  /** The paper hostname orders would reach. Public, and shown deliberately. */
  endpoint: string
  access?: { enabled: boolean; reason: string | null }
  tradable?: boolean
}

export interface PaperAccess {
  authenticated: true
  authorized: true
  environment: 'paper'
}

/** Alpaca's account fields, as strings — the broker returns them that way. */
export interface PaperAccount {
  equity?: string
  last_equity?: string
  cash?: string
  buying_power?: string
  portfolio_value?: string
  /** What the long positions are worth now, as the broker values them. */
  long_market_value?: string
  /** What the short positions are worth now: negative, because they are owed. */
  short_market_value?: string
  status?: string
  currency?: string
  account_number?: string
  pattern_day_trader?: boolean
}

export interface PaperPosition {
  symbol: string
  qty?: string
  avg_entry_price?: string
  current_price?: string
  market_value?: string
  cost_basis?: string
  unrealized_pl?: string
  unrealized_plpc?: string
  unrealized_intraday_pl?: string
  unrealized_intraday_plpc?: string
  side?: string
  asset_class?: string
}

export interface PaperOrder {
  id: string
  client_order_id?: string
  symbol: string
  qty?: string
  filled_qty?: string
  filled_avg_price?: string | null
  side?: string
  type?: string
  time_in_force?: string
  status?: string
  created_at?: string
  submitted_at?: string
  filled_at?: string | null
  limit_price?: string | null
}

export interface OrderIntent {
  symbol: string
  qty: number
  side: 'buy' | 'sell'
  order_type: 'market' | 'limit'
  time_in_force: 'day' | 'gtc'
  limit_price?: number | null
}

export interface OrderPreview {
  ok: boolean
  /** Everything wrong with the order, not just the first thing. */
  problems: string[]
  symbol: string
  qty: number
  side: string
  order_type: string
  time_in_force: string
  estimate: {
    last_price: number | null
    notional: number | null
    /** Why this is an estimate and not a price. Rendered, never dropped. */
    basis: string
    source: string | null
  }
  buying_power: number | null
  asset: { tradable: boolean | null; fractionable: boolean | null; exchange: string | null }
  environment: string
}

/**
 * A broker string to a number, or null.
 *
 * Alpaca returns money as strings. Falling back to zero here would turn "the
 * broker did not report this" into "you have nothing", which is a different
 * and alarming claim about someone's account.
 */
export function money(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * A sum of money to the cent, with thousands separators: "75,398.37".
 *
 * Never shortened to 1.04M. An account statement prints every cent it adds
 * up, or a reader checking it with a pencil cannot.
 */
export function printCents(n: number): string {
  const text = n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // A loss too small to print is no loss: "-0.00" claims a direction.
  return /^-0\.00$/.test(text) ? '0.00' : text
}

/**
 * Whether the printed parts add up to the printed total, to the cent.
 *
 * The check runs on whole cents as `printCents` prints them, so when it passes,
 * anyone adding up the column by hand gets the same total. Null when a figure
 * is missing: a figure the broker did not send is not a zero, and a sum with a
 * gap in it proves nothing either way.
 */
export function addsUp(parts: readonly (number | null)[], total: number | null): boolean | null {
  if (total === null || parts.some((p) => p === null)) return null
  const cents = (n: number) => Number(printCents(n).replace(/[,.]/g, ''))
  return parts.reduce<number>((sum, p) => sum + cents(p as number), 0) === cents(total)
}

/** Status is cheap and changes only with deployment configuration. */
export function fetchPaperStatus(): Promise<PaperStatus> {
  return readResource<PaperStatus>('/api/paper/status', 'reference')
}

/* Account, positions and orders are broker state. They are snapshot-cached so
   two panels reading the same thing issue one request, and short enough that
   an order placed in one surface shows up in another without a reload. */
export function fetchPaperAccount(): Promise<{ account: PaperAccount }> {
  return readAuthResource<{ account: PaperAccount }>('/api/paper/account', 'snapshot')
}

export function fetchPaperPositions(): Promise<{ positions: PaperPosition[] }> {
  return readAuthResource<{ positions: PaperPosition[] }>('/api/paper/positions', 'snapshot')
}

export function fetchPaperOrders(): Promise<{ orders: PaperOrder[] }> {
  return readAuthResource<{ orders: PaperOrder[] }>('/api/paper/orders', 'snapshot')
}

/** One protected probe before the three broker reads, so denial is rendered once. */
export function fetchPaperAccess(): Promise<PaperAccess> {
  return readAuthResource<PaperAccess>('/api/paper/access', 'snapshot')
}

/** One stock or ETF the paper broker will trade. */
export interface PaperAsset {
  symbol: string
  name: string | null
  exchange: string | null
  /** Whether a part of a share can be bought. False means whole shares only. */
  fractionable: boolean | null
}

/**
 * Find anything the broker lists, by ticker or company name.
 *
 * The list is the broker's own, not this product's research universe, so a
 * stock nobody here has ever ranked can still be bought. It answers from a
 * server-side index that is rebuilt a few times a day.
 */
export async function searchPaperAssets(query: string, signal?: AbortSignal): Promise<PaperAsset[]> {
  const r = await authFetch(
    `/api/paper/assets/search?q=${encodeURIComponent(query)}&limit=8`,
    { signal },
  )
  if (!r.ok) throw new Error(await describe(r))
  const body = await r.json() as { results?: Partial<PaperAsset>[] }
  return (body.results ?? []).flatMap((row) => (
    typeof row.symbol === 'string' && row.symbol
      ? [{
          symbol: row.symbol,
          name: typeof row.name === 'string' ? row.name : null,
          exchange: typeof row.exchange === 'string' ? row.exchange : null,
          fractionable: typeof row.fractionable === 'boolean' ? row.fractionable : null,
        }]
      : []
  ))
}

/** The US market's session, as the broker reports it. Every field can be absent. */
export interface PaperClock {
  is_open: boolean | null
  timestamp: string | null
  next_open: string | null
  next_close: string | null
}

/** Whether the market is open, and when it next changes. */
export function fetchPaperClock(): Promise<PaperClock> {
  return readAuthResource<PaperClock>('/api/paper/clock', 'snapshot')
}

/** Validate and price an order without placing it. */
export async function previewOrder(intent: OrderIntent): Promise<OrderPreview> {
  const r = await authFetch('/api/paper/orders/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(intent),
  })
  if (!r.ok) throw new Error(await describe(r))
  return r.json() as Promise<OrderPreview>
}

/** Place the order. Returns the broker's own reply, unmodified. */
export async function placeOrder(intent: OrderIntent): Promise<{ order: PaperOrder }> {
  const r = await authFetch('/api/paper/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(intent),
  })
  if (!r.ok) throw new Error(await describe(r))
  const body = await r.json() as { order: PaperOrder }
  clearAuthResourceCache()
  return body
}

/** Cancel an open paper order. The caller must make this an explicit action. */
export async function cancelOrder(orderId: string): Promise<{ cancelled: string }> {
  const r = await authFetch(`/api/paper/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
  })
  if (!r.ok) throw new Error(await describe(r))
  const body = await r.json() as { cancelled: string }
  clearAuthResourceCache()
  return body
}

async function describe(r: Response): Promise<string> {
  try {
    const body = await r.json() as { detail?: string }
    if (body.detail) return body.detail
  } catch { /* fall through to the status */ }
  return `the broker request returned ${r.status}`
}
