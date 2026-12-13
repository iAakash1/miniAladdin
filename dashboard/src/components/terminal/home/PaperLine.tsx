'use client'

/**
 * The paper account, in one row, on the way in.
 *
 * Home's job is to say what matters now. A simulated account with three
 * positions matters; a section apologising that no broker is configured, or
 * that this account is not approved, does not. So the panel is shown only
 * when there is an account to show: its equity, today's change and how many
 * positions it holds.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Panel, Value } from '@/components/system'
import { Fact } from '@/components/terminal/home/MarketBand'
import { fetchPaperAccess, fetchPaperAccount, fetchPaperPositions, fetchPaperStatus, money } from '@/lib/paper'

interface Loaded {
  equity: number | null
  dayChange: number | null
  positions: number | null
}

type State = { s: 'reading' } | { s: 'none' } | { s: 'ready'; d: Loaded }

export default function PaperLine() {
  const [state, setState] = useState<State>({ s: 'reading' })

  useEffect(() => {
    let alive = true
    fetchPaperStatus()
      .then(async (status) => {
        if (!alive) return
        // No broker on this server: there is nothing to report.
        if (!status.configured) {
          setState({ s: 'none' })
          return
        }
        // Signed out or not approved: the account is not this reader's to see,
        // and the account itself is not asked for.
        await fetchPaperAccess()
        const [acct, pos] = await Promise.all([fetchPaperAccount(), fetchPaperPositions()])
        if (!alive) return
        const equity = money(acct.account.equity)
        const last = money(acct.account.last_equity)
        setState({
          s: 'ready',
          d: {
            equity,
            // The broker gives today's equity and yesterday's close; the
            // difference is the only arithmetic here, and only because it
            // does not send it directly.
            dayChange: equity !== null && last !== null ? equity - last : null,
            positions: pos.positions.length,
          },
        })
      })
      // The paper trading page says what went wrong; home only shows an
      // account it could read.
      .catch(() => { if (alive) setState({ s: 'none' }) })
    return () => { alive = false }
  }, [])

  if (state.s !== 'ready') return null

  return (
    <Panel
      title="Paper account"
      actions={<Link href="/terminal/paper" className="sys-meta sys-meta--strong">Open paper trading →</Link>}
      flush
    >
      <dl className="band__facts">
        <Fact k="Equity"><Value value={state.d.equity} kind="currency" /></Fact>
        <Fact k="Today's change" title="Change since yesterday's close"><Value value={state.d.dayChange} kind="currency" signed tone /></Fact>
        <Fact k="Positions"><Value value={state.d.positions} kind="count" /></Fact>
      </dl>
    </Panel>
  )
}
