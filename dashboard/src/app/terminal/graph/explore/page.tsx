import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import GraphExplorer from '@/components/terminal/GraphExplorer'
import { Panel } from '@/components/system'

export const metadata: Metadata = {
  title: 'Path explorer',
  description: 'Walk the relationship graph outward from a starting entity.',
}

export default function Page() {
  return (
    <Workbench title="Path explorer" subtitle="Start from one company, person or product and step through its links"
      context={
        <>
          <Panel title="What this answers">
            <p className="sys-prose">
              What sits one, two or three hops from a given entity, and by which relationships.
            </p>
          </Panel>
          <Panel title="Distance is not influence">
            <p className="sys-prose sys-prose--tight">
              Hop count measures how the graph was assembled, not how much one company affects another. A close neighbor may matter less than a distant one.
            </p>
          </Panel>
        </>
      }
    >
      <GraphExplorer />
    </Workbench>
  )
}
