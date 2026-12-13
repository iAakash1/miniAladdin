import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import PortfolioView from '@/components/terminal/PortfolioView'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Watchlists',
  description: 'Named sets of securities to follow, and what has changed across them since you last looked.',
}

export default function PortfolioPage() {
  return (
    <Workbench
      title="Watchlists"
      subtitle="Companies you follow, your positions, and what changed since you last looked"
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Which names you are tracking, and what moved among them since the
              last time you opened the list.
            </Prose>
          </Panel>
          <Panel title="Where these live">
            <Prose size="tight">
              Watchlists and positions are saved to your account and follow you
              to another device. The signal beside each company comes from your
              latest research run: the newer of the one saved to your account
              and the one opened in this browser. Nothing here is an order.
            </Prose>
          </Panel>
          <Panel title="A list is not a portfolio">
            <Prose size="tight">
              Watching a name records interest, not exposure. The book built from
              the research signal is a separate object and lives under Book.
            </Prose>
          </Panel>
        </>
      }
    >
      <PortfolioView />
    </Workbench>
  )
}
