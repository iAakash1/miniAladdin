import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import MethodologyView from '@/components/terminal/MethodologyView'
import { Panel } from '@/components/system'

export const metadata: Metadata = {
  title: 'Methodology',
  description: 'How a signal is made, where its data comes from, and what the method cannot do.',
}

export default function Page() {
  return (
    <Workbench title="Methodology" subtitle="What the engine computes, where each number comes from, and what it cannot do"
      width="reading"
      context={
        <>
          <Panel title="What this answers">
            <p style={{ margin: 0, fontSize: 'var(--t-body)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              How a signal is made, step by step, and where each kind of data comes from.
            </p>
          </Panel>
          <Panel title="Written by hand">
            <p style={{ margin: 0, fontSize: 'var(--t-meta)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              This page is written by hand, so it leaves out weights and cut points, which change
              when the engine is retuned. The Handbook tab is generated from the engine, one
              measure at a time.
            </p>
          </Panel>
        </>
      }
    >
      <MethodologyView />
    </Workbench>
  )
}
