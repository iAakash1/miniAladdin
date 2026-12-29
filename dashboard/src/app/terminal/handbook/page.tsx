import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import Handbook from '@/components/terminal/methodology/Handbook'
import { Panel } from '@/components/system'
import StateKey from '@/components/system/StateKey'

export const metadata: Metadata = {
  title: 'Handbook',
  description: 'Every reported measure with its unit, annualization, inputs and failure conditions, generated from the engine.',
}

export default async function HandbookPage({
  searchParams,
}: {
  searchParams: Promise<{ measure?: string }>
}) {
  const params = await searchParams
  return (
    <Workbench
      title="Handbook"
      subtitle="How every number is computed, and what makes it wrong"
      width="reading"
      context={
        <>
          <Panel title="What this answers">
            <p className="sys-prose">
              How a number was computed, in what unit, and what would make it wrong.
            </p>
          </Panel>
          <Panel title="Derived, not written">
            <p className="sys-prose sys-prose--tight">
              Units, annualization, inputs and applicability are read from the risk
              engine&apos;s methodology table. A handbook maintained by hand is wrong
              the first time a convention changes, and a wrong handbook is worse
              than none.
            </p>
          </Panel>
          <Panel title="Fails when">
            <p className="sys-prose sys-prose--tight">
              The field that earns its place. A list of assumptions helps only a
              reader who is told what breaks them.
            </p>
          </Panel>
        </>
      }
    >
      <Handbook initialMeasure={params.measure} />
      <StateKey />
    </Workbench>
  )
}
