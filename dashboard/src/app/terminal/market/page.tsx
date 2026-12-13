import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import MarketWorkspace from '@/components/terminal/market/MarketWorkspace'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Markets',
  description: 'Breadth, sector leadership, momentum dispersion, macro and dated events.',
}

export default function MarketPage() {
  return (
    <Workbench
      title="Markets"
      subtitle="What the market and its sectors are doing now, from live vendor data"
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              What the market is doing now: breadth, which sectors lead, how much
              separates them, and what is scheduled.
            </Prose>
          </Panel>
          <Panel title="Live, not recorded">
            <Prose size="tight">
              These are vendor values describing the market now. They change
              between views and are not point-in-time, so no factor and no
              experiment is built from them. The research pages use the
              point-in-time panel instead, and the difference is the reason both
              exist.
            </Prose>
          </Panel>
          <Panel title="Momentum dispersion">
            <Prose size="tight">
              The spread between the leading and lagging sector is the
              cross-sectional opportunity a long/short book tries to capture. A
              narrow spread means there is little to separate, whatever the index
              level is doing.
            </Prose>
          </Panel>
        </>
      }
    >
      <MarketWorkspace />
    </Workbench>
  )
}
