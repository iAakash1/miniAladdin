import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import Calibration from '@/components/terminal/validation/Calibration'
import { Panel, Prose } from '@/components/system'

export const metadata: Metadata = {
  title: 'Calibration',
  description: 'Does a score mean what it says: calibration, confusion, population stability and rolling IC for one name.',
}

export default async function CalibrationPage({
  searchParams,
}: {
  searchParams: Promise<{ symbol?: string }>
}) {
  const p = await searchParams
  const symbol = (p.symbol ?? '').toUpperCase()

  return (
    <Workbench
      title={symbol ? `Calibration · ${symbol}` : 'Calibration'}
      subtitle="Whether a model's score means what it says for one company."
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Whether the scoring engine&apos;s output means what it claims on a
              given name — not whether a strategy works.
            </Prose>
          </Panel>
          <Panel title="Calibration against ranking">
            <Prose size="tight">
              A model can rank well and be badly calibrated. Where it is, every
              threshold decision taken on its output is wrong even though the
              information coefficient looks fine — the two are different questions
              and neither substitutes for the other.
            </Prose>
          </Panel>
          <Panel title="Population stability">
            <Prose size="tight">
              Whether the scores being produced now come from the distribution the
              engine was validated on. A model can be perfectly calibrated on a
              population it no longer sees.
            </Prose>
          </Panel>
        </>
      }
    >
      {symbol ? (
        <Calibration symbol={symbol} />
      ) : (
        <Panel title="Pick a company">
          <p className="sys-empty">
            No company is chosen yet. Search for one at the top of the page, or
            open one from the book.
          </p>
        </Panel>
      )}
    </Workbench>
  )
}
