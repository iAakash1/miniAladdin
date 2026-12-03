'use client'

/**
 * The paper account.
 *
 * Every figure on this screen was reported by the broker. Nothing is computed
 * here — not a fill, not an average price, not a profit derived from a quote
 * this product happens to hold. A terminal that quietly recomputes what an
 * account should be worth will one day disagree with the broker, and the
 * reader will have no way to tell which of the two is wrong.
 *
 * The word PAPER is not a badge in a corner. It is in the heading, in the
 * account line, on the trade ticket, on its confirmation and on every action
 * that could be mistaken for an instruction to a real broker. There is no
 * arrangement of this screen that leaves someone unsure which environment
 * they are in.
 *
 * It is also where orders are placed. The ticket beside the book starts from a
 * symbol, and every position has a Buy and a Sell that fill it in. Those are
 * conveniences for typing, not shortcuts past the broker: an order still goes
 * through the same preview and the same explicit confirmation as one placed
 * from a company page.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'

import MarketBoard, { type BoardLoader } from './MarketBoard'
import PaperGates from './PaperGates'
import TradeTicket, { LIVE_API, type TradeApi } from './TradeTicket'
import CompanyIdentity from '@/components/visual/CompanyIdentity'

import { StateBlock, Status, Value } from '@/components/system'
import { clearAuthResourceCache } from '@/lib/auth-resource'
import {
  cancelOrder,
  fetchPaperAccess, fetchPaperAccount, fetchPaperClock, fetchPaperOrders, fetchPaperPositions,
  fetchPaperStatus,
  money, type PaperAccount, type PaperClock, type PaperOrder, type PaperPosition, type PaperStatus,
} from '@/lib/paper'
import { format, formatMoment } from '@/lib/quantity'
import { ResourceError } from '@/lib/resource'

type WorkspaceState =
  | { at: 'loading' }
  | { at: 'unconfigured'; status: PaperStatus }
  | { at: 'signed-out'; detail: string }
  | { at: 'forbidden'; detail: string }
  | { at: 'unavailable'; detail: string }
  | {
      at: 'ready'
      account: PaperAccount
      positions: PaperPosition[]
      orders: PaperOrder[]
      clock: PaperClock | null
    }

/** On every closed state of this screen, so none leaves the environment in doubt. */
function Ribbon({ detail }: { detail?: string }) {
  return (
    <p className="paper-ribbon" role="note">
      <span className="paper-ribbon__tag">Paper</span>
      Simulated trading on Alpaca&apos;s paper environment · no real funds{detail ? ` · ${detail}` : ''}
    </p>
  )
}

/** How long after an order the book is read again: a market order fills a moment later. */
const SETTLE_MS = 2500

/**
 * The market's session, or null. Knowing whether the market is open is a
 * courtesy to the reader, so failing to learn it must never take the account
 * with it: the desk simply says nothing about the session.
 */
const readClock = (): Promise<PaperClock | null> => fetchPaperClock().catch(() => null)

export default function PaperWorkspace() {
  const [state, setState] = useState<WorkspaceState>({ at: 'loading' })
  const [refreshing, setRefreshing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const mounted = useRef(true)
  const settleTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(settleTimer.current)
    }
  }, [])

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const status = await fetchPaperStatus()
        if (!alive) return
        if (!status.configured) {
          setState({ at: 'unconfigured', status })
          return
        }

        // Authorize once before touching Alpaca. This prevents account,
        // positions and orders from each rendering the same 401/403.
        try {
          await fetchPaperAccess()
        } catch (error) {
          if (!alive) return
          if (error instanceof ResourceError && error.status === 401) {
            setState({ at: 'signed-out', detail: 'Sign in to access the paper account.' })
            return
          }
          if (error instanceof ResourceError && error.status === 403) {
            setState({
              at: 'forbidden',
              detail: error.message,
            })
            return
          }
          throw error
        }

        const [account, positions, orders, clock] = await Promise.all([
          fetchPaperAccount(), fetchPaperPositions(), fetchPaperOrders(), readClock(),
        ])
        if (alive) {
          setState({
            at: 'ready',
            account: account.account,
            positions: positions.positions,
            orders: orders.orders,
            clock,
          })
        }
      } catch (error) {
        if (alive) {
          const detail = error instanceof Error ? error.message : 'The broker did not answer.'
          setState({ at: 'unavailable', detail })
        }
      }
    }
    void load()
    return () => { alive = false }
  }, [])

  /**
   * Read the book again without leaving it. A failure keeps what is on screen
   * and says so; replacing a working desk with an error because a refresh
   * missed would hide the very orders someone just placed.
   */
  const reread = useCallback(async () => {
    setRefreshing(true)
    try {
      clearAuthResourceCache()
      const [account, positions, orders, clock] = await Promise.all([
        fetchPaperAccount(), fetchPaperPositions(), fetchPaperOrders(), readClock(),
      ])
      if (!mounted.current) return
      setState((s) => (s.at === 'ready'
        ? { at: 'ready', account: account.account, positions: positions.positions, orders: orders.orders, clock }
        : s))
      setSyncError(null)
    } catch (error) {
      if (mounted.current) {
        setSyncError(error instanceof Error ? error.message : 'The broker did not answer.')
      }
    } finally {
      if (mounted.current) setRefreshing(false)
    }
  }, [])

  const settle = useCallback(() => {
    void reread()
    window.clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(() => { void reread() }, SETTLE_MS)
  }, [reread])

  if (state.at === 'loading') {
    return <><Ribbon /><StateBlock state="waking" title="Reading the paper account" /></>
  }

  if (state.at === 'signed-out') {
    return (
      <>
        <Ribbon />
        <StateBlock state="blocked" title="Sign in required" detail={state.detail} />
        <PaperGates who="closed" where="open" />
      </>
    )
  }

  if (state.at === 'forbidden') {
    return (
      <>
        <Ribbon />
        <section className="paper-closed">
          <div className="paper-closed__head">
            <h2 className="paper__title">Paper trading</h2>
            <Status state="blocked" label="NOT AN OPERATOR" />
          </div>
          <p className="paper-closed__lede">
            The paper account is one shared demonstration account, so being signed in is not enough:
            only named operators may use it. {state.detail}
          </p>
          <PaperGates who="closed" where="open" />
        </section>
      </>
    )
  }

  if (state.at === 'unavailable') {
    return (
      <>
        <Ribbon />
        <StateBlock
          state="unavailable"
          title="Alpaca paper is temporarily unavailable"
          detail="The paper broker did not answer. Your watchlists, market data and research are unaffected."
        />
      </>
    )
  }

  if (state.at === 'unconfigured') {
    // Not a defect. A deployment without broker credentials is a deployment
    // that has not been given a paper account, which is the default state.
    const operatorsSet = state.status.access?.enabled === true
    return (
      <>
        <Ribbon />
        <section className="paper-closed">
          <div className="paper-closed__head">
            <h2 className="paper__title">Paper trading</h2>
            <Status state="recorded" label="NOT CONFIGURED" />
          </div>
          <p className="paper-closed__lede">
            A simulation environment for trying out ideas from the research. It needs an Alpaca paper
            account on the server and a named operator;{' '}
            {operatorsSet
              ? 'operators are named, but no paper account is connected on this deployment.'
              : 'neither is set on this deployment, so no account is connected.'}{' '}
            Market data, research, rankings and watchlists all work without it.
          </p>
          {/* The operator allowlist is known only as set or unset here; whether
              this reader is on it is checked once an account exists. */}
          <PaperGates who={operatorsSet ? 'unknown' : 'closed'} where="closed" />
          <dl className="paper-closed__needs">
            <div><dt>Broker credentials</dt><dd>APCA_API_KEY_ID and APCA_API_SECRET_KEY, server-side only</dd></div>
            <div><dt>Operators</dt><dd>PAPER_TRADING_OWNERS — the Clerk user ids allowed to use the account</dd></div>
            <div><dt>Endpoint</dt><dd className="sys-mono">{state.status.endpoint ?? 'https://paper-api.alpaca.markets'}</dd></div>
          </dl>
        </section>
      </>
    )
  }

  return (
    <PaperDesk
      account={state.account}
      positions={state.positions}
      orders={state.orders}
      clock={state.clock}
      onChanged={settle}
      onRefresh={() => { void reread() }}
      refreshing={refreshing}
      syncError={syncError}
    />
  )
}

/* ── the desk ────────────────────────────────────────────────────────────── */

/** What the ticket is filled in with when a row's Buy or Sell is pressed. */
interface Seed {
  nonce: number
  symbol: string
  side: 'buy' | 'sell'
  qty?: string
}

type Tab = 'positions' | 'orders'

/**
 * The account, the book and the ticket on one screen.
 *
 * Presentational on purpose: it is handed what the broker reported and the
 * functions that change it, so the same component renders from a preview with
 * fixtures and from the live page.
 */
export function PaperDesk({
  account, positions, orders, clock = null, onChanged, onRefresh, refreshing = false, syncError = null,
  api = LIVE_API, cancel = cancelOrder, loadMarket,
}: {
  account: PaperAccount
  positions: PaperPosition[]
  orders: PaperOrder[]
  /** The market's session, when the broker reported it. */
  clock?: PaperClock | null
  /** Called after an order is placed or cancelled, so the book can be read again. */
  onChanged: () => void
  onRefresh: () => void
  refreshing?: boolean
  syncError?: string | null
  api?: TradeApi
  cancel?: (orderId: string) => Promise<unknown>
  /** Reads a ranking for the market board. Left out, the board reads the live one. */
  loadMarket?: BoardLoader
}) {
  const [tab, setTab] = useState<Tab>('positions')
  const [seed, setSeed] = useState<Seed>({ nonce: 0, symbol: '', side: 'buy' })
  const asideRef = useRef<HTMLElement>(null)
  const ids = useId()

  const trade = (symbol: string, side: 'buy' | 'sell', qty?: string) => {
    setSeed((s) => ({ nonce: s.nonce + 1, symbol, side, qty }))
    // On a narrow screen the ticket sits above the book, so a button down the
    // page has to bring it back into view or it appears to do nothing.
    window.requestAnimationFrame(() => {
      const aside = asideRef.current
      if (!aside) return
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      aside.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' })
      aside.focus({ preventScroll: true })
    })
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'positions', label: 'Positions', count: positions.length },
    { id: 'orders', label: 'Orders', count: orders.length },
  ]

  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next: Tab = tab === 'positions' ? 'orders' : 'positions'
    setTab(next)
    document.getElementById(`${ids}-${next}`)?.focus()
  }

  return (
    <div className="desk">
      <AccountBand account={account} positionCount={positions.length} clock={clock} />

      <MarketBoard onBuy={(symbol) => trade(symbol, 'buy')} load={loadMarket} />

      <section className="desk__book" aria-label="Paper book">
        <div className="desk__bar">
          <div className="sys-tabs desk__tabs" role="tablist" aria-label="Paper book">
            {tabs.map((t) => (
              <button
                key={t.id}
                id={`${ids}-${t.id}`}
                type="button"
                role="tab"
                className="sys-tab"
                aria-selected={tab === t.id}
                aria-controls={`${ids}-panel`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={onTabKey}
              >
                {t.label} <span className="sys-tab__count">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="desk__sync">
            {syncError ? <span className="desk__sync-err" role="status">Could not refresh. Showing the last read.</span> : null}
            <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={onRefresh} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        <div
          id={`${ids}-panel`}
          role="tabpanel"
          aria-labelledby={`${ids}-${tab}`}
          className="desk__panel"
        >
          {tab === 'positions'
            ? <Positions positions={positions} onTrade={trade} />
            : <Orders orders={orders} cancel={cancel} onChanged={onChanged} />}
        </div>
      </section>

      <aside className="desk__aside" ref={asideRef} tabIndex={-1} aria-label="Place a paper order">
        <TradeTicket
          key={seed.nonce}
          api={api}
          buyingPower={money(account.buying_power)}
          initialSymbol={seed.symbol}
          initialSide={seed.side}
          initialQty={seed.qty}
          clock={clock}
          onPlaced={() => { setTab('orders'); onChanged() }}
        />
      </aside>
    </div>
  )
}

/* ── account ─────────────────────────────────────────────────────────────── */

function AccountBand({
  account: a, positionCount, clock,
}: { account: PaperAccount; positionCount: number; clock: PaperClock | null }) {
  const equity = money(a.equity)
  const last = money(a.last_equity)
  /* The broker reports both today's equity and yesterday's close. The
     difference between two numbers it gave us is the one arithmetic this
     screen does, and only because the broker does not send it directly. */
  const dayChange = equity !== null && last !== null ? equity - last : null
  const dayPct = dayChange !== null && last ? (dayChange / last) * 100 : null

  return (
    <section className="acct" aria-label="Paper account">
      <header className="acct__head">
        <h2 className="acct__title">Paper account</h2>
        <Status state="paper" label="PAPER · ALPACA" />
        <span className="acct__note">simulated capital · no real money</span>
        <span className="acct__meta">
          <Session clock={clock} />
          <span className="acct__state">
            {a.status ? `Account ${a.status.toLowerCase()}` : <span className="band__none">status not reported</span>}
          </span>
        </span>
      </header>

      <div className="acct__hero">
        <div className="acct__lead">
          <span className="acct__k">Equity</span>
          <Hero value={equity} currency={a.currency} />
        </div>
        <div className="acct__lead">
          <span className="acct__k">Since yesterday&apos;s close</span>
          <span className="acct__day">
            <Value value={dayChange} kind="currency" signed tone />
            {dayPct !== null ? (
              <span className="acct__pct"><Value value={dayPct} kind="percent" digits={2} signed tone /></span>
            ) : null}
          </span>
        </div>
      </div>

      <dl className="acct__stats">
        <Fact k="Cash"><Value value={money(a.cash)} kind="currency" /></Fact>
        <Fact k="Buying power"><Value value={money(a.buying_power)} kind="currency" /></Fact>
        <Fact k="Invested"><Value value={money(a.long_market_value)} kind="currency" /></Fact>
        <Fact k="Open positions"><Value value={positionCount} kind="count" digits={0} /></Fact>
      </dl>
    </section>
  )
}

/** Whether the US market is open, in words, and when that next changes. */
function Session({ clock }: { clock: PaperClock | null }) {
  if (!clock || clock.is_open === null) return null
  const next = clock.is_open ? clock.next_close : clock.next_open
  return (
    <span className="acct__session" data-open={clock.is_open ? 'true' : 'false'}>
      <span className="acct__session-dot" aria-hidden />
      <span className="acct__session-k">{clock.is_open ? 'Market open' : 'Market closed'}</span>
      {next ? <span className="acct__session-next">{clock.is_open ? 'closes' : 'opens'} {formatMoment(next)}</span> : null}
    </span>
  )
}

/**
 * The account's equity, large, with the cents set back.
 *
 * Whole dollars are the figure and cents are the precision. Drawn at one weight
 * they compete, and the eye reads $100,000.00 as nine digits instead of six.
 * The text a screen reader gets is the unsplit figure.
 */
function Hero({ value, currency }: { value: number | null; currency?: string }) {
  const q = format(value, 'currency')
  if (q.absent) return <span className="acct__big"><span className="sys-num sys-null">—</span></span>
  const split = /^(-?[\d,]+)(\.\d+)$/.exec(q.text)
  const sign = !currency || currency === 'USD' ? '$' : null
  return (
    <span className="acct__big">
      <span className="sys-sr-only">{sign}{q.text}{sign ? '' : ` ${currency}`}</span>
      <span aria-hidden className="sys-num">
        {sign ? <span className="acct__cur">{sign}</span> : null}
        {split ? <>{split[1]}<span className="acct__cents">{split[2]}</span></> : q.text}
        {!sign ? <span className="acct__cur acct__cur--after">{currency}</span> : null}
      </span>
    </span>
  )
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="acct__fact"><dt>{k}</dt><dd>{children}</dd></div>
}

/** A share count as the broker gave it: whole when whole, never rounded away when fractional. */
function Qty({ value }: { value: number | null }) {
  return <Value value={value} kind="count" digits={value !== null && !Number.isInteger(value) ? 4 : 0} />
}

/* ── positions ───────────────────────────────────────────────────────────── */

function Positions({
  positions, onTrade,
}: { positions: PaperPosition[]; onTrade: (symbol: string, side: 'buy' | 'sell', qty?: string) => void }) {
  if (!positions.length) {
    return (
      <div className="desk__empty">
        <p className="desk__empty-title">No positions yet</p>
        <p className="desk__empty-text">
          Pick a name from the market board, or search any listed stock in the ticket. It costs nothing and settles nothing.
        </p>
      </div>
    )
  }

  // Largest first. The broker returns them in no order worth keeping.
  const rows = [...positions].sort((a, b) => (money(b.market_value) ?? 0) - (money(a.market_value) ?? 0))

  // Shares of the book by the broker's own market values; nothing re-priced here.
  const values = rows.map((p) => Math.abs(money(p.market_value) ?? 0))
  const total = values.reduce((sum, v) => sum + v, 0)

  return (
    <div className="sys-scroll-x">
      <table className="sys-table sys-table--compact paper-pos">
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col" className="num">% of book</th>
            <th scope="col" className="num">Qty</th>
            <th scope="col" className="num">Avg entry</th>
            <th scope="col" className="num">Last</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Unrealised</th>
            <th scope="col" className="num">Unrealised %</th>
            <th scope="col" className="desk__act-col"><span className="sys-sr-only">Trade</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => (
            <tr key={p.symbol}>
              <td>
                <CompanyIdentity symbol={p.symbol} size="sm" href={`/company/${encodeURIComponent(p.symbol)}`} />
              </td>
              <td className="num">
                {total > 0 ? (
                  <span className="sys-num">{((values[i] / total) * 100).toFixed(1)}%</span>
                ) : <span className="sys-null">—</span>}
              </td>
              <td className="num"><Qty value={money(p.qty)} /></td>
              <td className="num"><Value value={money(p.avg_entry_price)} kind="currency" /></td>
              <td className="num"><Value value={money(p.current_price)} kind="currency" /></td>
              <td className="num"><Value value={money(p.market_value)} kind="currency" /></td>
              <td className="num"><Value value={money(p.unrealized_pl)} kind="currency" signed tone /></td>
              <td className="num">
                {/* Alpaca reports this as a fraction. Scaled once, here, at
                    the one place that knows it is a fraction. */}
                <Value
                  value={money(p.unrealized_plpc) !== null ? (money(p.unrealized_plpc) as number) * 100 : null}
                  kind="percent" digits={2} signed tone
                />
              </td>
              <td className="desk__acts">
                <button
                  type="button" className="sys-btn sys-btn--xs"
                  aria-label={`Buy more ${p.symbol}`}
                  onClick={() => onTrade(p.symbol, 'buy')}
                >
                  Buy
                </button>
                <button
                  type="button" className="sys-btn sys-btn--xs"
                  aria-label={`Sell ${p.symbol}`}
                  onClick={() => onTrade(p.symbol, 'sell', p.qty)}
                >
                  Sell
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ── orders ──────────────────────────────────────────────────────────────── */

/** Orders the broker could still fill, and so the only ones that can be cancelled. */
const OPEN_ORDER = ['new', 'accepted', 'pending_new', 'partially_filled', 'held', 'accepted_for_bidding']

type Cancelling = { id: string; at: 'confirm' | 'working' | 'failed'; reason?: string }

function Orders({
  orders, cancel, onChanged,
}: { orders: PaperOrder[]; cancel: (orderId: string) => Promise<unknown>; onChanged: () => void }) {
  const [pending, setPending] = useState<Cancelling | null>(null)

  if (!orders.length) {
    return (
      <div className="desk__empty">
        <p className="desk__empty-title">No orders yet</p>
        <p className="desk__empty-text">Orders you place from the ticket appear here with the broker&apos;s own status.</p>
      </div>
    )
  }

  const run = (id: string) => {
    setPending({ id, at: 'working' })
    cancel(id)
      .then(() => { setPending(null); onChanged() })
      .catch((e: Error) => setPending({ id, at: 'failed', reason: e.message }))
  }

  return (
    <div className="sys-scroll-x">
      <table className="sys-table sys-table--compact">
        <thead>
          <tr>
            <th scope="col">Placed (UTC)</th>
            <th scope="col">Symbol</th>
            <th scope="col">Side</th>
            <th scope="col">Type</th>
            <th scope="col" className="num">Qty</th>
            <th scope="col" className="num">Filled</th>
            <th scope="col" className="num">Fill price</th>
            <th scope="col">Status</th>
            <th scope="col" className="desk__act-col"><span className="sys-sr-only">Cancel</span></th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const open = OPEN_ORDER.includes((o.status ?? '').toLowerCase())
            const mine = pending?.id === o.id ? pending : null
            return (
              <tr key={o.id}>
                <td className="sys-meta">{(o.submitted_at ?? o.created_at ?? '').slice(0, 16).replace('T', ' ')}</td>
                <td>
                  <CompanyIdentity symbol={o.symbol} size="sm" href={`/company/${encodeURIComponent(o.symbol)}`} />
                </td>
                <td>{o.side ? <span className="paper-side" data-side={o.side.toLowerCase()}>{o.side.toUpperCase()}</span> : '—'}</td>
                <td>
                  {o.type ? (
                    <span className="desk__type">
                      {o.type.replace(/_/g, ' ')}
                      {money(o.limit_price) !== null ? <> @ <Value value={money(o.limit_price)} kind="currency" /></> : null}
                    </span>
                  ) : <span className="sys-null">—</span>}
                </td>
                <td className="num"><Qty value={money(o.qty)} /></td>
                <td className="num"><Qty value={money(o.filled_qty)} /></td>
                <td className="num">
                  {/* Absent until the broker reports a fill. An unfilled order
                      has no fill price, and showing the last trade here would
                      be inventing one. */}
                  <Value value={money(o.filled_avg_price)} kind="currency" />
                </td>
                <td><OrderStatus status={o.status} /></td>
                <td className="desk__acts">
                  {!open ? null : mine?.at === 'confirm' || mine?.at === 'working' ? (
                    <>
                      <button
                        type="button" className="sys-btn sys-btn--xs sys-btn--primary"
                        disabled={mine.at === 'working'}
                        aria-label={`Confirm cancelling the ${o.symbol} order`}
                        onClick={() => run(o.id)}
                      >
                        {mine.at === 'working' ? 'Cancelling…' : 'Cancel order'}
                      </button>
                      <button
                        type="button" className="sys-btn sys-btn--xs"
                        disabled={mine.at === 'working'}
                        onClick={() => setPending(null)}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button" className="sys-btn sys-btn--xs"
                        aria-label={`Cancel the ${o.symbol} order`}
                        onClick={() => setPending({ id: o.id, at: 'confirm' })}
                      >
                        Cancel
                      </button>
                      {mine?.at === 'failed' ? (
                        <span className="desk__cancel-err" role="status">{mine.reason ?? 'The broker refused.'}</span>
                      ) : null}
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * The broker's own status word, mapped to this product's state vocabulary.
 *
 * The word shown is always Alpaca's. Only the colour is ours, and it is
 * derived rather than assigned per status so a status nobody anticipated
 * still renders as something honest instead of disappearing.
 */
function OrderStatus({ status }: { status?: string }) {
  if (!status) return <span className="sys-null">—</span>
  const s = status.toLowerCase()
  const state =
    s === 'filled' ? 'live'
      : ['canceled', 'cancelled', 'expired', 'rejected', 'suspended'].includes(s) ? 'blocked'
        : ['new', 'accepted', 'pending_new', 'partially_filled', 'held'].includes(s) ? 'waking'
          : 'recorded'
  return <Status state={state} label={status.replace(/_/g, ' ').toUpperCase()} />
}
