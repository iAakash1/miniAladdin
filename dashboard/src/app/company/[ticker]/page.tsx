'use client'

import { safeDecode } from '@/lib/page-title'
import { useParams } from 'next/navigation'

import CompanyWorkspace from '@/components/company/CompanyWorkspace'
import { StateBlock } from '@/components/system'
import Workbench from '@/components/system/Workbench'
import { openPalette } from '@/components/system/Palette'

const TICKER_RE = /^[A-Z0-9.^-]{1,10}$/

/**
 * /company/{ticker} — the research workspace for one company. The URL is the
 * research request: opening it runs the full deterministic pipeline, so it is
 * safe to bookmark and share. `?tab=` selects a section. The workspace draws
 * its own Workbench, because its head carries the company's name and price.
 */
export default function CompanyPage() {
  const params = useParams<{ ticker: string }>()
  const ticker = safeDecode(params.ticker).toUpperCase()

  if (TICKER_RE.test(ticker)) return <CompanyWorkspace key={ticker} ticker={ticker} />

  return (
    <Workbench title="Company research" subtitle="Research one listed company by its ticker symbol.">
      <StateBlock
        state="unavailable"
        title={`“${ticker}” is not a ticker symbol`}
        detail="Symbols are one to ten letters or digits, such as AAPL, MSFT or BRK.B."
      >
        <div>
          <button type="button" className="sys-btn sys-btn--primary" onClick={() => openPalette(ticker)}>Search for a company</button>
        </div>
      </StateBlock>
    </Workbench>
  )
}
