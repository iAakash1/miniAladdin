import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import ExperimentDiff from '@/components/terminal/compare/ExperimentDiff'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Run diff',
  description: 'What changed between two experiments, and what a difference does not license you to conclude.',
}

export default function DiffPage() {
  return (
    <Workbench
      title="Run diff"
      subtitle="What changed between two experiments, and what that does not prove."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              How two experiments differ in design, scale and inputs.
            </Prose>
          </Panel>
          <Panel title="What it does not answer">
            <Prose size="tight">
              Why a result moved. Two experiments differ in many ways at once, so
              attributing a change to any single one of them is not something a
              diff can support. Nothing here is labeled a cause.
            </Prose>
          </Panel>
          <Panel title="The trial count">
            <Prose size="tight">
              The field to read first. If it grew, every significance claim in the
              later experiment faces a higher bar — so an unchanged number can
              still mean weaker evidence.
            </Prose>
          </Panel>
        </>
      }
    >
      <ExperimentDiff />
    </Workbench>
  )
}
