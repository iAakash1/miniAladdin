import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import Coverage from '@/components/terminal/data/Coverage'
import DataWorkbench from '@/components/terminal/data/DataWorkbench'
import { Panel, Prose, Provenance, Section } from '@/components/system'

export const metadata: Metadata = {
  title: 'Datasets',
  description: 'Dataset and feature contracts: point-in-time classification, survivorship, lookback and availability lag.',
}

export default async function DataPage({ searchParams }: { searchParams: Promise<{ dataset?: string; feature?: string }> }) {
  const params = await searchParams
  return (
    <Workbench
      title="Datasets"
      subtitle="Where each dataset and feature comes from, and when it was first known."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Where a number came from, when it could first have been known, and
              whether the dataset behind it is free of survivorship bias.
            </Prose>
          </Panel>
          <Panel title="Reading the contract">
            <Section title="Lookback">
              <Prose size="tight">
                Sessions of history a feature reads. The largest value across the
                registry sets the warm-up before any model can score its first row.
              </Prose>
            </Section>
            <Section title="Availability lag">
              <Prose size="tight">
                Sessions between an observation and the moment it could actually
                have been known. A lag of zero on a fundamental is the signature
                of a look-ahead.
              </Prose>
            </Section>
            <Section title="Survivorship">
              <Prose size="tight">
                Whether the universe includes names that later delisted. A dataset
                that does not is one where every backtest is measured on companies
                already known to have survived.
              </Prose>
            </Section>
          </Panel>
          <Panel title="Chain">
            <Provenance steps={[
              { label: 'Dataset', value: 'source, repository, table' },
              { label: 'Feature', value: 'lookback + availability lag' },
              { label: 'Label', value: 'horizon, purge, embargo' },
              { label: 'Model', value: 'folds, validation geometry' },
              { label: 'Experiment', value: 'gates, trials, verdict' },
            ]} />
          </Panel>
        </>
      }
    >
      <DataWorkbench key={params.feature ?? params.dataset} dataset={params.dataset} feature={params.feature} />
      <Coverage />
    </Workbench>
  )
}
