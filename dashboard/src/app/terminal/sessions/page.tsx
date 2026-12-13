import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import SessionsView from '@/components/terminal/SessionsView'
import { Panel } from '@/components/system'

export const metadata: Metadata = {
  title: 'Sessions',
  description: 'Your saved investigations and the notes you wrote in them.',
}

export default function Page() {
  return (
    <Workbench title="Sessions" subtitle="Your saved investigations and the notes you wrote in them"
      context={
        <>
          <Panel title="What this answers">
            <p style={{ margin: 0, fontSize: 'var(--t-body)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              Where you left off. An investigation keeps the graph you were reading, what you pinned, the snapshots you took and your notes, so you can open it again exactly where you stopped.
            </p>
          </Panel>
          <Panel title="Where these are kept">
            <p style={{ margin: 0, fontSize: 'var(--t-meta)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              Investigations and their notes are saved to your account on the server. Sign in on another device and they are there.
            </p>
          </Panel>
        </>
      }
    >
      <SessionsView />
    </Workbench>
  )
}
