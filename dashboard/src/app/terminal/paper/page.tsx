import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import PaperWorkspace from '@/components/terminal/paper/PaperWorkspace'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Paper trading',
  description: 'A practice account at Alpaca, the broker. No real money moves, and live trading is not available.',
}

export default function PaperPage() {
  return (
    <Workbench
      title="Paper trading"
      subtitle="A practice account. No real money moves."
      context={
        <>
          <Panel title="What this is">
            <Prose>
              A practice account at Alpaca, the broker. Orders go to
              Alpaca&apos;s paper trading service, so no real money moves.
            </Prose>
          </Panel>
          <Panel title="Live trading is not available">
            <Prose size="tight">
              This site can only reach Alpaca&apos;s paper trading service. If
              the server is set up for live trading, the desk refuses to
              connect rather than ignoring the setting.
            </Prose>
          </Panel>
          <Panel title="Where these figures come from">
            <Prose size="tight">
              Account, position and order figures come from Alpaca. The page
              works out a few more from them: the change since the previous
              close, each position&apos;s percent of the total, whether cash and
              invested add up to the equity, and the ticket&apos;s estimate and
              its share of buying power. The ticket&apos;s last price comes from
              this site&apos;s market data. An unfilled order shows no fill price
              rather than a guess.
            </Prose>
          </Panel>
        </>
      }
    >
      <PaperWorkspace />
    </Workbench>
  )
}
