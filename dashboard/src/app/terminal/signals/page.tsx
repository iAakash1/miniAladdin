import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import SignalDiagnostics from '@/components/terminal/signals/SignalDiagnostics'
import SignalLab from '@/components/terminal/signals/SignalLab'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Signals',
  description: 'Does the idea work: the multiple-testing account, the finalists that survived the search, and their deflated Sharpe.',
}

export default async function SignalsPage({ searchParams }: { searchParams: Promise<{ config?: string }> }) {
  const params = await searchParams
  return (
    <Workbench
      title="Signals"
      subtitle="Whether a signal still holds up after counting every idea that was tried."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Whether a signal has predictive power that survives the number of
              ideas tried before it.
            </Prose>
          </Panel>
          <Panel title="Why trials come first">
            <Prose size="tight">
              The thing that most often makes the answer no is not the idea. It is
              the search. The best of a thousand zero-skill configurations reaches
              a t-statistic near 3.4 by chance alone, so a result of 2.8 is not
              evidence — it is what the search was expected to produce.
            </Prose>
          </Panel>
          <Panel title="IC is not a return">
            <Prose size="tight">
              An information coefficient is a cross-sectional rank correlation.
              Predictive power and profitability are kept in separate sections
              here and never in the same row.
            </Prose>
          </Panel>
        </>
      }
    >
      <SignalLab key={params.config} linked={params.config} />
      <SignalDiagnostics experiment="EXP-006" model="gradient_boosting" />
    </Workbench>
  )
}
