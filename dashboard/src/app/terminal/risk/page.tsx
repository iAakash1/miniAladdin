import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import RiskWorkbench from '@/components/terminal/risk/RiskWorkbench'
import { Panel, Prose, Section } from '@/components/system'

export const metadata: Metadata = {
  title: 'Risk',
  description: 'Dispersion, tail, drawdown and risk-adjusted measures, grouped by the question each answers.',
}

export default function RiskPage() {
  return (
    <Workbench
      title="Risk"
      subtitle="Where the book's risk is, under several definitions of risk."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Where the risk is, and how much the answer depends on which
              definition of risk you use.
            </Prose>
          </Panel>
          <Panel title="Why measures are grouped">
            <Section title="Tail">
              <Prose size="tight">
                VaR is a quantile, CVaR the average beyond it, EVaR the tightest
                bound above that. The ordering holds for every sample, so the
                spread between them describes the tail better than any one of them.
              </Prose>
            </Section>
            <Section title="Drawdown">
              <Prose size="tight">
                Depth alone cannot separate a brief plunge from a long grind to the
                same trough. Ulcer and the drawdown-at-risk family measure the path.
              </Prose>
            </Section>
            <Section title="Dispersion">
              <Prose size="tight">
                Standard deviation is a complete description only if returns are
                normal. Mean absolute deviation and the Gini mean difference assume
                less; a large gap between them says how much of the risk figure
                rests on a handful of periods.
              </Prose>
            </Section>
          </Panel>
          <Panel title="Suppression">
            <Prose size="tight">
              A measure that presupposes a return scale is not applied to a series
              in rank units. Compounding a rank once produced a +6,553% equity
              curve, which is why the unit travels with every number here.
            </Prose>
          </Panel>
        </>
      }
    >
      <RiskWorkbench />
    </Workbench>
  )
}
