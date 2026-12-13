import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import GateMatrix from '@/components/terminal/models/GateMatrix'
import ValidationLadder from '@/components/terminal/models/ValidationLadder'
import HoldoutPreflight from '@/components/terminal/models/HoldoutPreflight'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Promotion gates',
  description: 'Every registered model against every promotion threshold, and which gates nothing has cleared.',
}

export default function GatesPage() {
  return (
    <Workbench
      title="Promotion gates"
      subtitle="Which promotion gates each model has met, and which none has cleared."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Not why one model is blocked — which gate blocks all of them.
            </Prose>
          </Panel>
          <Panel title="Why the column totals matter">
            <Prose size="tight">
              A gate no model has ever cleared is a statement about the research
              program, not about any model in it. More search cannot move a
              threshold that nothing has met; either the measurement is missing or
              the bar is where it should be and the answer is no.
            </Prose>
          </Panel>
          <Panel title="Who decides">
            <Prose size="tight">
              Promotion is evaluated by <code className="sys-mono">ModelRegistry.promote()</code>,
              which refuses a transition whose evidence is absent as well as one
              whose numbers fail. This page renders that decision. It never makes
              it, and nothing measured here can change it.
            </Prose>
          </Panel>
          <Panel title="Two kinds of gate on this page">
            <Prose size="tight">
              Promotion gates ask whether a model earned production. The
              preflight asks whether the study is clean enough for its holdout to
              mean anything — and clearing it opens nothing. Spending the holdout
              is an explicit human run under the contract.
            </Prose>
          </Panel>
          <Panel title="Failed against never measured">
            <Prose size="tight">
              Both count as unmet, and they call for different work. A recorded
              value that missed needs a better model. A value never recorded needs
              a measurement — and treating the second as passing is how an
              unmeasured model reaches production.
            </Prose>
          </Panel>
        </>
      }
    >
      {/* The gate matrix leads: its counts are the page's Strip, and which
          gate blocks everything is the question the page answers. */}
      <GateMatrix />
      <ValidationLadder />
      {/* A different question from the two above: not whether a model earned
          production, but whether the study underneath it is clean enough for
          its holdout to mean anything. A study that fails here cannot be
          rescued by a better model. */}
      <HoldoutPreflight />
    </Workbench>
  )
}
