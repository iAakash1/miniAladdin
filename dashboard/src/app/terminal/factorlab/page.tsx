import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import FactorWorkbench from '@/components/terminal/factors2/FactorWorkbench'
import Ablation from '@/components/terminal/factors2/Ablation'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Factor lab',
  description: 'Factor evaluations with the overlap correction made visible, and redundancy reported with its pair coverage.',
}

export default async function FactorLabPage({ searchParams }: { searchParams: Promise<{ factor?: string }> }) {
  const params = await searchParams
  return (
    <Workbench
      title="Factor lab"
      subtitle="Which factors explain returns after correcting for overlapping samples."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Whether a factor has predictive power that survives the correction
              for its own overlapping labels.
            </Prose>
          </Panel>
          <Panel title="Overlap inflation">
            <Prose size="tight">
              A 21-session label sampled every 5 sessions shares information with
              its four neighbors. A t-statistic that ignores that counts the same
              evidence more than once. Both figures are shown, so how close the
              naive reading came to a false positive is visible.
            </Prose>
          </Panel>
          <Panel title="Pair coverage">
            <Prose size="tight">
              A factor pair never observed together enters the eigenvalue
              calculation as zero correlation. That understates redundancy and so
              overstates independence — the flattering direction — which is why
              coverage travels with the number and the verdict is withheld below
              75%.
            </Prose>
          </Panel>
        </>
      }
    >
      <FactorWorkbench key={params.factor} linked={params.factor} />
      {/* Which data families earn their place. The answer this study reached is
          that none of the added ones did, which is the most commercially
          inconvenient result in it and therefore the one that gets a panel
          rather than a footnote. */}
      <Ablation />
    </Workbench>
  )
}
