'use client'

import ConfirmButton from '@/components/ui/ConfirmButton'
import { useEffect, useState } from 'react'
import { Panel, StateBlock } from '@/components/system'
import { AllocBar } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import {
  type Position,
  deletePosition,
  fetchPositions,
  patchPosition,
  upsertPosition,
} from '@/lib/persistence'
import { fmtNum, fmtPrice } from '@/lib/format'

type Status = 'loading' | 'ready' | 'error'

/** Broadcast that the book changed.
 *
 *  Portfolio Intelligence is a sibling of this panel, not a child, and it
 *  values the same holdings server-side. Without a signal it kept showing the
 *  valuation of the previous book after an add or a delete — the table said
 *  four positions and the summary said three.
 *
 *  A window event rather than lifted state or a store: the two panels share
 *  no data, only a *fact* ("the book changed"), and the product already uses
 *  this exact pattern for the command palette. Adding a state container to
 *  carry one boolean edge would be the larger change. */
export const POSITIONS_CHANGED = 'omni-positions-changed'

function announceChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(POSITIONS_CHANGED))
}

/**
 * Portfolio positions — cloud-persisted holdings (ticker, shares, average
 * cost). Deliberately simple: an add form, a table, inline edit on the two
 * numeric fields. Cost basis is the only derived figure shown; the valuation
 * against current prices is in the book figures below.
 */
export default function PositionsPanel() {
  const [positions, setPositions] = useState<Position[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [ticker, setTicker] = useState('')
  const [shares, setShares] = useState('')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)
  // Which field is wrong and why. A save that fails must say so: this form used
  // to return without a word on a zero share count or a failed request.
  const [problem, setProblem] = useState<{ field: 'ticker' | 'shares' | 'price' | 'save'; text: string } | null>(null)
  const [editing, setEditing] = useState<{ id: string; shares: string; price: string } | null>(null)

  const reload = () => {
    // Microtask keeps the setState out of the synchronous effect body
    // (house rule: react-hooks/set-state-in-effect).
    queueMicrotask(() => setStatus('loading'))
    fetchPositions()
      .then((rows) => {
        setPositions(rows)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }

  useEffect(reload, [])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const nShares = Number(shares)
    const nPrice = Number(price)
    if (!ticker.trim()) return setProblem({ field: 'ticker', text: 'Enter a ticker.' })
    if (!Number.isFinite(nShares) || nShares <= 0) return setProblem({ field: 'shares', text: 'Shares must be a number above zero.' })
    if (!Number.isFinite(nPrice) || nPrice < 0) return setProblem({ field: 'price', text: 'Average price must be zero or more.' })
    setProblem(null)
    setBusy(true)
    const created = await upsertPosition(ticker, nShares, nPrice)
    setBusy(false)
    if (!created) setProblem({ field: 'save', text: 'The position could not be saved. Check your connection and try again.' })
    if (created) {
      setTicker('')
      setShares('')
      setPrice('')
      reload()
      announceChange()
    }
  }

  const saveEdit = async () => {
    if (!editing) return
    const nShares = Number(editing.shares)
    const nPrice = Number(editing.price)
    const fields: { shares?: number; average_price?: number } = {}
    if (Number.isFinite(nShares) && nShares > 0) fields.shares = nShares
    if (Number.isFinite(nPrice) && nPrice >= 0) fields.average_price = nPrice
    const updated = await patchPosition(editing.id, fields)
    setEditing(null)
    if (updated) {
      setPositions((rows) => rows.map((r) => (r.id === updated.id ? updated : r)))
      announceChange()
    }
  }

  const remove = async (id: string) => {
    setPositions((rows) => rows.filter((r) => r.id !== id))
    if (!(await deletePosition(id))) reload()
    announceChange()
  }

  const totalCost = positions.reduce((sum, p) => sum + p.shares * p.average_price, 0)
  // The biggest weight sets the scale for every bar in the column, so the
  // bars compare holdings against each other rather than against a 100%
  // ceiling no single position in a real book ever approaches.
  const largestWeight = positions.reduce(
    (top, p) => Math.max(top, (p.shares * p.average_price * 100) / (totalCost || 1)),
    0,
  )

  return (
    <Panel
      title="Positions"
      subtitle={positions.length > 0
        ? `${positions.length} ${positions.length === 1 ? 'holding' : 'holdings'}, cost basis ${fmtPrice(totalCost)}`
        : 'Saved to your account'}
      flush
    >
      <form onSubmit={submit} className="wl-bar">
        <label htmlFor="pos-ticker" className="visually-hidden">Ticker</label>
        <input
          id="pos-ticker"
          className="sys-input"
          placeholder="Ticker"
          maxLength={8}
          value={ticker}
          aria-invalid={problem?.field === 'ticker' || undefined}
          onChange={(e) => { setProblem(null); setTicker(e.target.value.toUpperCase().replace(/[^A-Z.^-]/g, '')) }}
        />
        <label htmlFor="pos-shares" className="visually-hidden">Shares</label>
        <input
          id="pos-shares"
          className="sys-input"
          placeholder="Shares"
          inputMode="decimal"
          value={shares}
          aria-invalid={problem?.field === 'shares' || undefined}
          onChange={(e) => { setProblem(null); setShares(e.target.value.replace(/[^0-9.]/g, '')) }}
        />
        <label htmlFor="pos-price" className="visually-hidden">Average price</label>
        <input
          id="pos-price"
          className="sys-input"
          placeholder="Average price"
          inputMode="decimal"
          value={price}
          aria-invalid={problem?.field === 'price' || undefined}
          onChange={(e) => { setProblem(null); setPrice(e.target.value.replace(/[^0-9.]/g, '')) }}
        />
        <button
          type="submit"
          className="sys-btn"
          disabled={busy || !ticker.trim() || !shares || !price}
        >
          {busy ? 'Saving…' : 'Add position'}
        </button>
        {problem ? <p className="sys-meta sys-field-error" role="alert">{problem.text}</p> : null}
      </form>

      {status === 'loading' && <StateBlock state="waking" title="Loading your positions" />}

      {status === 'error' && (
        <StateBlock
          state="unavailable"
          title="Positions could not be loaded"
          detail="The server did not answer. Your holdings are saved there and are safe."
        >
          <span>
            <button type="button" className="sys-btn" onClick={reload}>
              Try again
            </button>
          </span>
        </StateBlock>
      )}

      {status === 'ready' && positions.length === 0 && (
        <p className="sys-empty wl-empty">
          No positions yet. Add a holding above to track its shares and average cost.
        </p>
      )}

      {status === 'ready' && positions.length > 0 && (
        <div className="sys-scroll-x">
          <table className="sys-table wl-positions">
            <caption className="visually-hidden">Positions, with what was paid for each</caption>
            <thead>
              <tr>
                <th scope="col">Company</th>
                <th scope="col" className="num">Shares</th>
                <th scope="col" className="num">Average price</th>
                <th scope="col" className="num">Cost basis</th>
                {/* "Cost weight", not "Weight": the book figures below show
                    weights of *current market value*, and two columns on one
                    page both labelled "Weight" and disagreeing is worse than
                    either label alone. This table is the record of what was
                    paid; that panel is the valuation. */}
                <th scope="col" title="Share of total cost basis">Cost weight</th>
                <th scope="col" className="num"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {positions.map((position) => {
                const isEditing = editing?.id === position.id
                return (
                  <tr key={position.id}>
                    <td>
                      <CompanyIdentity symbol={position.ticker} size="sm" />
                    </td>
                    <td className="num">
                      {isEditing ? (
                        <input
                          aria-label={`Shares of ${position.ticker}`}
                          className="sys-input wl-cell-input"
                          value={editing.shares}
                          onChange={(e) =>
                            setEditing({ ...editing, shares: e.target.value.replace(/[^0-9.]/g, '') })
                          }
                        />
                      ) : (
                        fmtNum(position.shares, position.shares % 1 === 0 ? 0 : 4)
                      )}
                    </td>
                    <td className="num">
                      {isEditing ? (
                        <input
                          aria-label={`Average price of ${position.ticker}`}
                          className="sys-input wl-cell-input"
                          value={editing.price}
                          onChange={(e) =>
                            setEditing({ ...editing, price: e.target.value.replace(/[^0-9.]/g, '') })
                          }
                        />
                      ) : (
                        fmtPrice(position.average_price)
                      )}
                    </td>
                    <td className="num">
                      {fmtPrice(position.shares * position.average_price)}
                    </td>
                    <td>
                      {/* Share of *cost basis*, computed from the figures in
                          this table and nothing else — deliberately not the
                          market-value weight in the book figures, which needs
                          a live quote this table does not fetch. Scaled to the
                          largest holding rather than to 100%, so a diversified
                          book still produces bars that can be compared instead
                          of eight stubs in the first tenth of the track. */}
                      <AllocBar
                        value={(position.shares * position.average_price * 100) / (totalCost || 1)}
                        max={largestWeight}
                      />
                    </td>
                    <td className="num wl-row-actions">
                      {isEditing ? (
                        <>
                          <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={saveEdit}>
                            Save
                          </button>
                          <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setEditing(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="sys-btn sys-btn--ghost sys-btn--xs"
                            onClick={() =>
                              setEditing({
                                id: position.id,
                                shares: String(position.shares),
                                price: String(position.average_price),
                              })
                            }
                          >
                            Edit
                          </button>
                          <ConfirmButton
                            className="sys-btn sys-btn--ghost sys-btn--xs"
                            description={`Remove ${position.ticker} position`}
                            confirmLabel="Remove?"
                            onConfirm={() => remove(position.id)}
                          >
                            Remove
                          </ConfirmButton>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
