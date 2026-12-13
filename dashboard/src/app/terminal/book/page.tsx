import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import PortfolioWorkbench from '@/components/terminal/portfolio2/PortfolioWorkbench'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Book',
  description: 'Holdings, exposure, cost assumptions and risk share for the research allocation.',
}

export default function BookPage() {
  return (
    <Workbench
      title="Book"
      subtitle="What the research book holds, and what it costs to hold it."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              What the book holds, in what size, on which side — and what the
              friction of holding it is assumed to be.
            </Prose>
          </Panel>
          <Panel title="Turnover and cost">
            <Prose size="tight">
              Costs are charged on the round-trip notional; reported turnover is
              one-way. Replacing a fully invested book trades twice the capital,
              not once, so multiplying the one-way figure by the quoted rate gives
              half the real charge. Both bases are published.
            </Prose>
          </Panel>
          <Panel title="Risk lives elsewhere">
            <Prose size="tight">
              Risk has its own workspace rather than a second copy here. Two
              implementations of the same table eventually disagree.
            </Prose>
          </Panel>
        </>
      }
    >
      <PortfolioWorkbench />
    </Workbench>
  )
}
