import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import CovarianceLab from '@/components/terminal/risk/CovarianceLab'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Covariance',
  description: 'Four covariance estimators on one panel: conditioning, positive semi-definiteness, and the risk each implies.',
}

export default function CovariancePage() {
  return (
    <Workbench
      title="Covariance"
      subtitle="How much the risk figure depends on the covariance estimator chosen."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              How much of the reported risk is a property of the book, and how
              much is a property of the estimator chosen to measure it.
            </Prose>
          </Panel>
          <Panel title="Condition number">
            <Prose size="tight">
              The ratio of largest to smallest eigenvalue. Large means the matrix
              is nearly singular in some direction — and that direction is exactly
              where an unconstrained optimizer puts its largest, least justified
              position.
            </Prose>
          </Panel>
          <Panel title="Complete case">
            <Prose size="tight">
              Pairwise deletion keeps more data and produces entries measured on
              different populations, which is what makes a matrix indefinite.
              Complete-case keeps fewer rows and reports how many, which is the
              honest sample size.
            </Prose>
          </Panel>
        </>
      }
    >
      <CovarianceLab />
    </Workbench>
  )
}
