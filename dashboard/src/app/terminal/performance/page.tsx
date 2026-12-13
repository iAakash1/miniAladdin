import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import SpreadCurve from '@/components/terminal/performance/SpreadCurve'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Performance',
  description: 'The quantile spread curve in rank points, with its drawdown, turnover and cost.',
}

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ experiment?: string; model?: string }>
}) {
  const p = await searchParams
  const experiment = p.experiment ?? 'EXP-006'
  const model = p.model ?? 'gradient_boosting'

  return (
    <Workbench
      title="Performance"
      subtitle="Whether top-ranked names beat bottom-ranked ones, before and after costs."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Whether the signal separates the top quantile from the bottom, and
              whether that separation survives rebalancing friction.
            </Prose>
          </Panel>
          <Panel title="Rank points">
            <Prose size="tight">
              The label is a cross-sectional rank in [−1, 1]. The curve accumulates
              rank spread additively, so 11.3 means eleven rank points, not
              1,130%. Compounding a rank once produced a +6,553% curve here, which
              is why the unit is repeated on every figure.
            </Prose>
          </Panel>
          <Panel title="Where the evidence comes from">
            <Prose size="tight">
              Not from this curve. Every Sharpe and cost figure quoted as evidence
              comes from the artifact&apos;s costed backtest, which models market
              impact this diagnostic does not.
            </Prose>
          </Panel>
        </>
      }
    >
      <SpreadCurve experiment={experiment} model={model} />
    </Workbench>
  )
}
