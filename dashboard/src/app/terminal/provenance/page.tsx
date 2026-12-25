import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import ChainPicker from '@/components/terminal/provenance/ChainPicker'
import Lineage from '@/components/terminal/provenance/Lineage'
import { Panel, Prose, Status } from '@/components/system'
import { modelName, targetName } from '@/lib/text'

export const metadata: Metadata = {
  title: 'Provenance',
  description: 'The chain from vendor observation to prediction, with each stage marked as observed, derived or model output.',
}

const KINDS = [
  { state: 'recorded', label: 'Observed', note: 'A vendor measurement, kept in a checksummed partition that never changes.' },
  { state: 'candidate', label: 'Derived', note: 'Computed here from what came before it. Reproducible, but this system’s own arithmetic.' },
  { state: 'experimental', label: 'Model output', note: 'An inference. Nothing after it in the chain is more reliable than it is.' },
] as const

export default async function ProvenancePage({
  searchParams,
}: {
  searchParams: Promise<{ label?: string; model?: string }>
}) {
  const params = await searchParams
  const label = params.label ?? 'fwd_rank_21'
  const model = params.model ?? 'gradient_boosting'

  return (
    <Workbench
      title="Provenance"
      subtitle={`${modelName(model)} · ${targetName(label)}`}
      context={
        <>
          <Panel title="What this answers">
            <Prose>
              Where a prediction came from: every dataset, transformation and
              inference between a vendor observation and the number on screen,
              and which promotion gates the model has not cleared. Each chain is
              rebuilt from the artifact its model recorded; a model with no
              stored lineage says so rather than showing part of one.
            </Prose>
          </Panel>
          <Panel title="Stage kinds" flush>
            <table className="sys-table sys-table--compact lin-kinds">
              <tbody>
                {KINDS.map((k) => (
                  <tr key={k.label}>
                    <td><Status state={k.state} label={k.label} /></td>
                    <td>{k.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      }
    >
      <ChainPicker label={label} model={model} />
      <Lineage key={`${label}/${model}`} label={label} model={model} />
    </Workbench>
  )
}
