import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import ModelWorkbench from '@/components/terminal/models2/ModelWorkbench'
import DeployedModel from '@/components/terminal/models2/DeployedModel'
import ModelLab from '@/components/terminal/models2/ModelLab'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Model lab',
  description: 'What each model is, what it learned, and how much of the training fit survived out of sample.',
}

export default function LabPage() {
  return (
    <Workbench
      title="Model lab"
      subtitle="What each model learned, and how much of it held up out of sample."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              What a model is and what it learned. Whether it can be trusted is a
              separate question, answered in Evidence.
            </Prose>
          </Panel>
          <Panel title="The gap is the headline">
            <Prose size="tight">
              A training IC of 0.19 against a validation IC of 0.03 is not a good
              model with a caveat. Roughly a sixth of the fit survived; the rest
              was memorisation, and the validation figure is the model&apos;s real
              signal.
            </Prose>
          </Panel>
          <Panel title="Why this is not a ranking">
            <Prose size="tight">
              The best model on a label is the best of the ones tried, which is a
              statement about the search as much as about the model. The
              multiple-testing account lives in Signals.
            </Prose>
          </Panel>
        </>
      }
    >
      <ModelLab />
      <ModelWorkbench />
      {/* What is actually deployed, and what it will say if you ask it. Kept
          on the same page as the training evidence deliberately: a prediction
          read without the fit that produced it is a number with no provenance. */}
      <DeployedModel />
    </Workbench>
  )
}
