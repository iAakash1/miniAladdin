'use client'

/**
 * The Beginner home.
 *
 * Answers "what should I look at, and why" rather than showing every
 * institutional metric at once. Everything on it is the same data the
 * terminal serves — the same snapshot, the same scorecard, the same verdicts.
 * What differs is how much is drawn and how much of it is explained.
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import SimpleShell from '@/components/beginner/SimpleShell'
import PerformanceLeaders from '@/components/beginner/PerformanceLeaders'
import TopIdeas from '@/components/beginner/TopIdeas'
import TrendingNow from '@/components/beginner/TrendingNow'
import { Panel, Prose, StateBlock } from '@/components/system'
import { needsModeChoice, useCapabilities } from '@/lib/capabilities'

const CATEGORIES: Array<{ key: string; label: string; blurb: string }> = [
  { key: 'performance', label: 'Performance', blurb: 'Strongest risk-adjusted history.' },
  { key: 'momentum', label: 'Momentum', blurb: 'Securities the price trend is behind.' },
  { key: 'quality', label: 'Quality', blurb: 'Profitable, conservatively financed businesses.' },
  { key: 'value', label: 'Value', blurb: 'Cheaper against earnings and analyst targets.' },
  { key: 'low_risk', label: 'Low risk', blurb: 'Least volatile, least market-sensitive.' },
  { key: 'news_buzz', label: 'News buzz', blurb: 'Most written about — tone shown separately.' },
  { key: 'analyst_upside', label: 'Analyst upside', blurb: 'Furthest below the mean analyst target.' },
]

export default function BeginnerHome() {
  const router = useRouter()
  const { caps, resolved } = useCapabilities()
  const [symbol, setSymbol] = useState('')

  function search(e: React.FormEvent) {
    e.preventDefault()
    const clean = symbol.trim().toUpperCase()
    if (clean) router.push(`/beginner/company/${encodeURIComponent(clean)}`)
  }

  // A reader who has never chosen is sent to the selector rather than shown a
  // second copy of it here. One onboarding surface, one place to change it.
  if (resolved && needsModeChoice(caps)) {
    router.replace('/start')
    return null
  }

  return (
    <SimpleShell title="Home" subtitle="What to look at, and why">
      <Panel title="Look up a company">
        <form onSubmit={search} className="bg__search" role="search" aria-label="Look up a company">
          <label htmlFor="bg-symbol" className="visually-hidden">
            Ticker symbol
          </label>
          <input
            id="bg-symbol"
            name="symbol"
            className="sys-input"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Ticker, e.g. MSFT"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="sys-btn sys-btn--primary">Analyze</button>
        </form>
      </Panel>

      <TopIdeas limit={4} />
      <PerformanceLeaders limit={5} />
      <TrendingNow limit={5} />

      <Panel title="Explore by theme" subtitle="Ranked across the universe">
        <Prose>
          Each of these orders the same universe on one stated dimension.
          Ranking high on one says nothing about the others.
        </Prose>
        <ul className="bg__rows">
          {CATEGORIES.map((c) => (
            <li key={c.key} className="bg__row">
              <Link href={`/explore?category=${c.key}`} className="bg__link">{c.label}</Link>
              <span className="bg__figs">{c.blurb}</span>
            </li>
          ))}
        </ul>
      </Panel>

      {resolved && !caps ? (
        <StateBlock
          state="unavailable"
          title="Signed-out view"
          detail="Preferences and watchlists need a session"
        >
          <Prose>
            Rankings and analysis are shown to everyone. Saving a watchlist or
            a preference needs you to be signed in.
          </Prose>
        </StateBlock>
      ) : null}
    </SimpleShell>
  )
}
