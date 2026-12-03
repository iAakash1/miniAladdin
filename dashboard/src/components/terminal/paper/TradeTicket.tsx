'use client'

/**
 * The paper desk's own order ticket.
 *
 * `OrderTicket` is an order for the security you are already looking at, so it
 * is handed a symbol. The paper account is where you decide *what* to trade,
 * so this one starts from the symbol: type a ticker or a company, see its last
 * price, choose a side and a size.
 *
 * It does not get a shortcut to the broker. The stages are the same ones the
 * company-page ticket uses, in the same order, and the two share the review
 * and result views rather than copying them: what you want, what the broker
 * says it would cost and whether it can be placed, a confirmation that names
 * the environment, and the broker's own reply. Nothing here turns a click into
 * a submitted order in one step, and nothing here can reach any host but the
 * paper endpoint, because that is all the backend will talk to.
 *
 * The one number this form computes is the estimated cost beside the quantity,
 * and it is labelled as an estimate: size times the last price (or the limit
 * you typed). The figure that decides whether an order is acceptable comes
 * from the broker at the review step, not from here.
 */

import { useEffect, useId, useState } from 'react'

import { Prose, Status, Value } from '@/components/system'
import { Placed, Review } from './OrderTicket'
import {
  placeOrder, previewOrder,
  type OrderIntent, type OrderPreview, type PaperOrder,
} from '@/lib/paper'
import {
  fetchQuotes, searchSecurities, typedSymbol,
  type Quote, type SecurityIdentity,
} from '@/lib/security'
import { recordThesis } from '@/lib/thesis'

/** Everything the ticket reads or sends, so a test or a preview can stand in. */
export interface TradeApi {
  search: (query: string, signal: AbortSignal) => Promise<SecurityIdentity[]>
  quote: (symbol: string, signal: AbortSignal) => Promise<Quote | null>
  preview: (intent: OrderIntent) => Promise<OrderPreview>
  place: (intent: OrderIntent) => Promise<{ order: PaperOrder }>
}

export const LIVE_API: TradeApi = {
  search: searchSecurities,
  quote: async (symbol, signal) => (await fetchQuotes([symbol], signal))[symbol] ?? null,
  preview: previewOrder,
  place: placeOrder,
}

type Stage =
  | { at: 'intent' }
  | { at: 'previewing' }
  | { at: 'preview'; preview: OrderPreview }
  | { at: 'placing'; preview: OrderPreview }
  | { at: 'placed'; order: PaperOrder; symbol: string; hadThesis: boolean }
  | { at: 'failed'; reason: string }

/** A ticker-shaped string, or empty. Names are for the suggestion list, not for orders. */
function tickerOf(text: string): string {
  const t = typedSymbol(text)
  return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(t) ? t : ''
}

const QUICK_SIZES = [1, 10, 25, 100]

export default function TradeTicket({
  buyingPower, initialSymbol = '', initialSide = 'buy', initialQty, researchState = null,
  api = LIVE_API, onPlaced,
}: {
  /** The account's buying power as the broker reported it, or null. */
  buyingPower: number | null
  initialSymbol?: string
  initialSide?: 'buy' | 'sell'
  /** A share count to start from, as the broker wrote it. */
  initialQty?: string
  researchState?: string | null
  api?: TradeApi
  /** Called with the broker's order once it has been placed. */
  onPlaced?: (order: PaperOrder) => void
}) {
  const fieldId = useId()
  const listId = useId()

  const [query, setQuery] = useState(initialSymbol)
  const [typing, setTyping] = useState(false)
  const [active, setActive] = useState(0)
  const [found, setFound] = useState<{ for: string; rows: SecurityIdentity[] } | null>(null)
  const [named, setNamed] = useState<{ symbol: string; name: string | null } | null>(null)
  const [quoted, setQuoted] = useState<{ for: string; quote: Quote | null } | null>(null)

  const [side, setSide] = useState<'buy' | 'sell'>(initialSide)
  const [qty, setQty] = useState(initialQty ?? '10')
  const [orderType, setOrderType] = useState<'market' | 'limit'>('market')
  const [limitPrice, setLimitPrice] = useState('')
  const [thesis, setThesis] = useState('')
  const [thesisOpen, setThesisOpen] = useState(false)
  const [stage, setStage] = useState<Stage>({ at: 'intent' })

  const symbol = tickerOf(query)

  // Suggestions for what is being typed. Results are kept with the text they
  // answer, so a late answer to "AAP" can never be shown under "AAPL".
  useEffect(() => {
    const text = query.trim()
    if (!typing || !text) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      api.search(text, ctl.signal)
        .then((rows) => { if (!ctl.signal.aborted) { setFound({ for: text, rows: rows.slice(0, 6) }); setActive(0) } })
        .catch(() => { if (!ctl.signal.aborted) setFound({ for: text, rows: [] }) })
    }, 220)
    return () => { clearTimeout(timer); ctl.abort() }
  }, [query, typing, api])

  // The last price of the symbol in the box, kept with the symbol it belongs to.
  useEffect(() => {
    if (!symbol) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      api.quote(symbol, ctl.signal)
        .then((quote) => { if (!ctl.signal.aborted) setQuoted({ for: symbol, quote }) })
        .catch(() => { if (!ctl.signal.aborted) setQuoted({ for: symbol, quote: null }) })
    }, 300)
    return () => { clearTimeout(timer); ctl.abort() }
  }, [symbol, api])

  // The company's name, for a symbol that arrived pre-filled (a row's Buy or
  // Sell) rather than being picked from the list. Only an exact match counts:
  // a near match would label one company with another's name.
  useEffect(() => {
    if (!symbol) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      api.search(symbol, ctl.signal)
        .then((rows) => {
          const hit = rows.find((r) => r.symbol === symbol)
          if (hit && !ctl.signal.aborted) {
            setNamed((prev) => (prev && prev.symbol === symbol ? prev : { symbol, name: hit.name }))
          }
        })
        .catch(() => { /* a missing name is not a missing price */ })
    }, 300)
    return () => { clearTimeout(timer); ctl.abort() }
  }, [symbol, api])

  const options = typing && found && found.for === query.trim() ? found.rows : []
  const showList = options.length > 0
  const quote = symbol && quoted && quoted.for === symbol ? quoted.quote : null
  const quoteReading = Boolean(symbol) && !(quoted && quoted.for === symbol)
  const name = named && named.symbol === symbol ? named.name : null

  const pick = (row: SecurityIdentity) => {
    setQuery(row.symbol)
    setNamed({ symbol: row.symbol, name: row.name })
    setTyping(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && showList) {
      e.preventDefault()
      setActive((i) => (i + 1) % options.length)
    } else if (e.key === 'ArrowUp' && showList) {
      e.preventDefault()
      setActive((i) => (i - 1 + options.length) % options.length)
    } else if (e.key === 'Enter' && showList) {
      e.preventDefault()
      pick(options[Math.min(active, options.length - 1)])
    } else if (e.key === 'Escape') {
      setTyping(false)
    }
  }

  const sizeNumber = Number(qty)
  const limitNumber = Number(limitPrice)
  const reference = orderType === 'limit'
    ? (limitNumber > 0 ? limitNumber : null)
    : (quote?.price ?? null)
  const estimate = sizeNumber > 0 && reference ? sizeNumber * reference : null
  const aboveBuyingPower = side === 'buy' && estimate !== null && buyingPower !== null && estimate > buyingPower

  const problem =
    !symbol ? 'Enter a symbol'
      : !(sizeNumber > 0) ? 'Enter a quantity'
        : orderType === 'limit' && !(limitNumber > 0) ? 'Enter a limit price'
          : null

  const bump = (delta: number) => {
    const next = Math.max(0, Math.floor(Number(qty) || 0) + delta)
    setQty(String(next))
  }

  const chooseType = (next: 'market' | 'limit') => {
    setOrderType(next)
    // A limit starts at the last price: a field that begins empty is a field
    // someone fills with a guess.
    if (next === 'limit' && !limitPrice && quote?.price) setLimitPrice(quote.price.toFixed(2))
  }

  const intent = (): OrderIntent => ({
    symbol,
    qty: sizeNumber,
    side,
    order_type: orderType,
    time_in_force: 'day',
    limit_price: orderType === 'limit' && limitPrice ? limitNumber : null,
  })

  const review = () => {
    if (problem) return
    setStage({ at: 'previewing' })
    api.preview(intent())
      .then((preview) => setStage({ at: 'preview', preview }))
      .catch((e: Error) => setStage({ at: 'failed', reason: e.message }))
  }

  const place = (preview: OrderPreview) => {
    const placedSymbol = symbol
    setStage({ at: 'placing', preview })
    api.place(intent())
      .then(({ order }) => {
        // Recorded against the broker's order id, and only if one was written.
        const text = thesis.trim()
        if (text) {
          recordThesis({
            orderId: order.id,
            symbol: placedSymbol,
            text,
            at: new Date().toISOString(),
            researchState,
          })
        }
        setStage({ at: 'placed', order, symbol: placedSymbol, hadThesis: Boolean(text) })
        onPlaced?.(order)
      })
      .catch((e: Error) => setStage({ at: 'failed', reason: e.message }))
  }

  const again = () => {
    setStage({ at: 'intent' })
    setThesis('')
    setThesisOpen(false)
  }

  return (
    <section className="tt" aria-label="Paper trade ticket">
      <header className="tt__head">
        <h3 className="tt__title">Trade</h3>
        <Status state="paper" label="PAPER" />
        <span className="tt__sub">simulated · no real money</span>
      </header>

      {stage.at === 'placed' ? (
        <Placed order={stage.order} symbol={stage.symbol} hadThesis={stage.hadThesis} onAnother={again} />
      ) : stage.at === 'failed' ? (
        <div className="ticket__body">
          <Status state="unavailable" label="NOT PLACED" />
          <Prose size="tight">{stage.reason}</Prose>
          <div className="ticket__acts">
            <button type="button" className="sys-btn" onClick={() => setStage({ at: 'intent' })}>
              back to the ticket
            </button>
          </div>
        </div>
      ) : stage.at === 'preview' || stage.at === 'placing' ? (
        <Review
          preview={stage.preview}
          symbol={symbol}
          placing={stage.at === 'placing'}
          thesis={thesis.trim()}
          onBack={() => setStage({ at: 'intent' })}
          onPlace={() => place(stage.preview)}
        />
      ) : (
        <form
          className="tt__body"
          onSubmit={(e) => { e.preventDefault(); review() }}
          noValidate
        >
          <div className="tt__field">
            <label className="tt__label" htmlFor={fieldId}>Symbol</label>
            <div className="tt__combo">
              <input
                id={fieldId}
                className="sys-input sys-input--block sys-input--lg tt__symbol"
                role="combobox"
                aria-label="Symbol"
                aria-expanded={showList}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={showList ? `${listId}-${active}` : undefined}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="Ticker or company"
                value={query}
                onChange={(e) => { setQuery(e.target.value.toUpperCase()); setNamed(null); setTyping(true) }}
                onKeyDown={onKeyDown}
                onBlur={() => setTyping(false)}
              />
              {showList ? (
                <ul id={listId} role="listbox" className="tt__list" aria-label="Matching securities">
                  {options.map((o, i) => (
                    <li
                      key={o.symbol}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === active}
                      className="tt__opt"
                      onMouseDown={(e) => { e.preventDefault(); pick(o) }}
                      onMouseEnter={() => setActive(i)}
                    >
                      <span className="tt__opt-sym">{o.symbol}</span>
                      <span className="tt__opt-name">{o.name ?? ''}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <QuoteLine symbol={symbol} name={name} quote={quote} reading={quoteReading} />
          </div>

          <div className="tt__field">
            <span className="tt__label" id={`${fieldId}-side`}>Side</span>
            <div className="sys-seg tt__seg" role="group" aria-labelledby={`${fieldId}-side`}>
              <button type="button" className="sys-btn" aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>Buy</button>
              <button type="button" className="sys-btn" aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>Sell</button>
            </div>
          </div>

          <div className="tt__field">
            <span className="tt__label" id={`${fieldId}-type`}>Order type</span>
            <div className="sys-seg tt__seg" role="group" aria-labelledby={`${fieldId}-type`}>
              <button type="button" className="sys-btn" aria-pressed={orderType === 'market'} onClick={() => chooseType('market')}>Market</button>
              <button type="button" className="sys-btn" aria-pressed={orderType === 'limit'} onClick={() => chooseType('limit')}>Limit</button>
            </div>
          </div>

          <div className="tt__field">
            <label className="tt__label" htmlFor={`${fieldId}-qty`}>Shares</label>
            <div className="tt__stepper">
              <button type="button" className="sys-btn tt__step" aria-label="Fewer shares" onClick={() => bump(-1)}>−</button>
              <input
                id={`${fieldId}-qty`}
                className="sys-input tt__qty"
                type="number" min="0" step="any" inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <button type="button" className="sys-btn tt__step" aria-label="More shares" onClick={() => bump(1)}>+</button>
            </div>
            <div className="tt__chips" role="group" aria-label="Common sizes">
              {QUICK_SIZES.map((n) => (
                <button key={n} type="button" className="tt__chip" aria-pressed={Number(qty) === n} onClick={() => setQty(String(n))}>{n}</button>
              ))}
            </div>
          </div>

          {orderType === 'limit' ? (
            <div className="tt__field">
              <label className="tt__label" htmlFor={`${fieldId}-limit`}>Limit price</label>
              <input
                id={`${fieldId}-limit`}
                className="sys-input sys-input--block tt__price"
                type="number" min="0" step="any" inputMode="decimal"
                value={limitPrice}
                onChange={(e) => setLimitPrice(e.target.value)}
              />
            </div>
          ) : null}

          <dl className="tt__sums">
            <div>
              <dt>Estimated {side === 'buy' ? 'cost' : 'proceeds'}</dt>
              <dd>
                {estimate !== null ? <><span className="tt__approx" aria-hidden>≈</span><Value value={estimate} kind="currency" /></> : <span className="sys-null">—</span>}
              </dd>
            </div>
            <div>
              <dt>Buying power</dt>
              <dd><Value value={buyingPower} kind="currency" /></dd>
            </div>
          </dl>
          <p className="tt__basis">
            {orderType === 'limit' ? 'At your limit price.' : 'At the last price; a market order may fill elsewhere.'}{' '}
            The broker confirms the real figure on review.
          </p>
          {aboveBuyingPower ? (
            <p className="tt__warn" role="status">This estimate is above the account&apos;s buying power, so the broker is likely to refuse it.</p>
          ) : null}

          <div className="tt__thesis">
            <button
              type="button"
              className="tt__more"
              aria-expanded={thesisOpen}
              onClick={() => setThesisOpen((o) => !o)}
            >
              {thesisOpen ? 'Hide thesis' : 'Add a thesis'} <span className="tt__opt-note">optional</span>
            </button>
            {thesisOpen ? (
              <textarea
                className="sys-input sys-input--block ticket__thesis" rows={3}
                aria-label="Thesis"
                placeholder="Why this trade? Recorded with the order so it can be reviewed later."
                value={thesis} onChange={(e) => setThesis(e.target.value)}
              />
            ) : null}
          </div>

          <div className="tt__act">
            <button
              type="submit"
              className="sys-btn sys-btn--primary sys-btn--lg tt__submit"
              disabled={stage.at === 'previewing' || problem !== null}
            >
              {stage.at === 'previewing' ? 'Checking with the broker…' : `Review ${side} order`}
            </button>
            {problem ? <p className="tt__hint">{problem}</p> : null}
          </div>
        </form>
      )}

      <p className="tt__foot">
        Day orders. Sent to Alpaca&apos;s paper environment, which settles nothing.
      </p>
    </section>
  )
}

/** What the symbol in the box is trading at, or the honest reason there is no price. */
function QuoteLine({
  symbol, name, quote, reading,
}: { symbol: string; name: string | null; quote: Quote | null; reading: boolean }) {
  if (!symbol) return <p className="tt__quote tt__quote--idle">Search by ticker or company name.</p>
  if (reading) return <p className="tt__quote tt__quote--idle">Reading the last price…</p>
  if (!quote || quote.price === null) {
    return <p className="tt__quote tt__quote--idle">No price for {symbol}. The broker will say whether it can be traded.</p>
  }
  return (
    <p className="tt__quote">
      {name ? <span className="tt__quote-name">{name}</span> : null}
      <span className="tt__quote-px"><Value value={quote.price} kind="currency" /></span>
      <span className="tt__quote-chg"><Value value={quote.change_1d} kind="percent" digits={2} signed tone /></span>
      {quote.stale ? <Status state="stale" label="LAST CLOSE" /> : null}
    </p>
  )
}
