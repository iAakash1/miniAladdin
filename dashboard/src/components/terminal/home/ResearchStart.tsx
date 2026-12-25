'use client'

import { Shortcut } from '@/components/system/Shortcut'
import Link from 'next/link'
import { useSyncExternalStore } from 'react'

import Icon from '@/components/shell/Icon'
import { Panel } from '@/components/system'
import { openPalette } from '@/components/system/Palette'
import CompanyMark from '@/components/ui/CompanyMark'
import { emptySnapshot, recentSnapshot, subscribeSymbols } from '@/lib/symbols'

/* Shortcuts only: large, well-known companies across sectors, so a first visit
   has somewhere to start. Nothing is claimed about them here. */
const STARTERS = ['AAPL', 'NVDA', 'MSFT', 'JPM', 'XOM', 'LLY', 'AMZN', 'COST']

/** The search field and a row of tickers: the companies opened lately, or a few to try. */
export default function ResearchStart() {
  const recent = useSyncExternalStore(subscribeSymbols, recentSnapshot, emptySnapshot)
  const picks = recent.length ? recent.slice(0, 8) : STARTERS

  return (
    <Panel title="Research a company">
      {/* The page's one large field. The search itself runs in the palette:
          a click, Enter or the first thing typed opens it with that text, and
          closing it returns focus here. */}
      <div className="hs-search">
        <Icon name="search" size={16} />
        <input
          type="search"
          className="sys-input sys-input--lg"
          aria-label="Search companies and commands"
          placeholder="Search by ticker, company or theme, like “AAPL” or “chip makers”"
          autoComplete="off"
          spellCheck={false}
          value=""
          onChange={(e) => openPalette(e.target.value)}
          onClick={() => openPalette()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              openPalette()
            }
          }}
        />
        <kbd><Shortcut k="K" /></kbd>
      </div>
      <p className="hs-picks">
        <span className="hs-picks__k">{recent.length ? 'Recent' : 'Try'}</span>
        {picks.map((s) => (
          <Link key={s} href={`/company/${encodeURIComponent(s)}`} className="hs-pick"><CompanyMark ticker={s} size={18} />{s}</Link>
        ))}
      </p>
    </Panel>
  )
}
