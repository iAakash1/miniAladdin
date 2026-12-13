import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import VaultView from '@/components/terminal/VaultView'
import { Panel } from '@/components/system'

export const metadata: Metadata = {
  title: 'Research log',
  description: 'Every analysis you have run, saved to your account, with the reports you bookmarked.',
}

export default function Page() {
  return (
    <Workbench title="Research log" subtitle="Every analysis you have run, saved to your account"
      context={
        <>
          <Panel title="What this answers">
            <p style={{ margin: 0, fontSize: 'var(--t-body)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              What you researched before. Reopen any report exactly as it was, or compare two runs to see which factors moved the signal.
            </p>
          </Panel>
          <Panel title="Where this is kept">
            <p style={{ margin: 0, fontSize: 'var(--t-meta)', lineHeight: 'var(--lh-body)', color: 'var(--ink-muted)' }}>
              Every finished analysis is saved to your account on the server, so it is there on any device you sign in to. Nothing here is shared with anyone else.
            </p>
          </Panel>
        </>
      }
    >
      <VaultView />
    </Workbench>
  )
}
