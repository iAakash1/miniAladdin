import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import ExperimentRegistry from '@/components/terminal/experiments/ExperimentRegistry'
import ResearchHistory from '@/components/terminal/experiments/ResearchHistory'
import SearchLab from '@/components/terminal/experiments/SearchLab'
import ExperimentRelations from '@/components/terminal/experiments/ExperimentRelations'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Experiments',
  description: 'The research record: every experiment, its dataset sources and their point-in-time classification.',
}

export default async function ExperimentsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const params = await searchParams
  return (
    <Workbench
      title="Experiments"
      subtitle="Every experiment on record, including the ones that were voided."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              What evidence actually exists, and what each piece of it was measured on.
            </Prose>
          </Panel>
          <Panel title="Void experiments are shown">
            <Prose size="tight">
              An invalidated experiment is a fact about the record. A registry that
              quietly omits its failures is not a registry, and the count of
              attempts is what the multiple-testing correction is applied to.
            </Prose>
          </Panel>
        </>
      }
    >
      <ResearchHistory />
      <ExperimentRegistry key={params.id} linked={params.id} />
      {/* The search that produced the candidates above: 873 configurations of
          worker time, and what spending them cost the study in significance.
          A wide search always finds an impressive statistic; the only question
          is whether it beat what noise gives away for free. */}
      <SearchLab />
      <ExperimentRelations />
    </Workbench>
  )
}
