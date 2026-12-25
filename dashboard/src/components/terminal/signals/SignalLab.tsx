/**
 * Signal research lab.
 *
 * The question is whether an idea works, and the thing that most often makes
 * the answer no is not the idea — it is how many ideas were tried before it.
 * So the multiple-testing account is the headline, and the winning
 * configuration's own statistics come after it.
 *
 * A signal's predictive power and a portfolio's profitability are shown in
 * separate sections and never in the same row. An information coefficient is a
 * rank correlation; it is not a return, and reading it as one is the single
 * easiest mistake this surface can invite.
 */
'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { Grid, Panel, Prose, StateBlock, Status, Strip, Value, type ResearchState } from '@/components/system'
import { DataTable, type DataColumn } from '@/components/system/DataTable'
import type { Envelope } from '@/components/system/EnvelopeMetric'
import { readerError } from '@/lib/failure'
import { yesNo } from '@/lib/format'
import type { Kind } from '@/lib/quantity'
import { recordVisit } from '@/lib/research/history'
import { StripSkeleton, TableSkeleton } from '@/components/system/composition'
import { readResource } from '@/lib/resource'
import { sourceName } from '@/lib/sources'
import { researchLabel } from '@/lib/researchLabels'
import EngineText from '@/components/system/EngineText'
import { modelName } from '@/lib/text'

interface Finalist {
  config_id: string
  stage?: string
  family?: string
  arm?: string
  params?: Record<string, unknown>
}
interface Economics {
  config_id: string
  family?: string
  arm?: string
  target?: string
  feature_count?: number
  mean_ic?: number | null
  [k: string]: unknown
}
interface DeflatedSharpe {
  observed_sharpe?: number
  deflated_probability?: number | null
  expected_max_sharpe_under_null?: number
  trials?: number
  observations?: number
  skew?: number
  excess_kurtosis?: number
  significant?: boolean | null
  variance_source?: string
  note?: string
}
interface Selection {
  available?: boolean
  envelopes?: Record<string, Envelope>
  experiment?: string
  finalists?: Finalist[]
  economics?: Record<string, Economics>
  significance?: Record<string, { deflated_sharpe?: DeflatedSharpe }>
  multiple_testing?: {
    prior_trials?: number
    new_trials?: number
    cumulative_trials?: number
    expected_max_abs_t_under_null?: number
    bonferroni_threshold_5pct?: number
    interpretation?: string
  }
  probability_of_backtest_overfitting?: Record<string, unknown>
  selected?: string | Record<string, unknown>
  verdict?: { status: string; passed: boolean; failed: string[] }
  dataset?: Record<string, unknown>
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

const ENVELOPE_STATE: Record<string, ResearchState> = {
  live: 'live', recorded: 'recorded', stale: 'stale', waking: 'waking', unavailable: 'unavailable', unknown: 'unknown',
}

/** The six figures a promotion decision turns on, in the order they are read. */
const DECISION: { key: string; label: string; digits: number; signed?: boolean; tone?: boolean; method?: string; kind?: Kind }[] = [
  { key: 'ic_t_stat', label: 'IC t-stat', digits: 3, signed: true, method: 'ic_t_stat', kind: 'tstat' },
  { key: 'gross_sharpe', label: 'Gross Sharpe', digits: 4, signed: true, tone: true, method: 'sharpe' },
  { key: 'net_sharpe', label: 'Net Sharpe', digits: 4, signed: true, tone: true, method: 'net_sharpe' },
  { key: 'alpha_t_stat', label: 'Alpha t-stat', digits: 3, signed: true, kind: 'tstat' },
  { key: 'deflated_sharpe_probability', label: 'Deflated Sharpe probability', digits: 4, kind: 'probability' },
  { key: 'pbo', label: 'Overfitting probability', digits: 4, method: 'pbo', kind: 'probability' },
]

export default function SignalLab({ linked }: { linked?: string }) {
  const [data, setData] = useState<Selection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    readResource<Selection>('/api/quant/selection/EXP-007', 'artifact')
      .then((d) => {
        if (!alive) return
        setData(d)
        const named = d.finalists?.find((f) => f.config_id === linked)
        setSelected((named ?? d.finalists?.[0])?.config_id ?? null)
      })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [linked])

  const finalists = useMemo(() => data?.finalists ?? [], [data])

  const columns: DataColumn<Finalist>[] = useMemo(() => [
    { key: 'id', header: 'Config', width: '20%', sort: (f) => f.config_id, text: (f) => f.config_id, render: (f) => <span className="sys-mono">{f.config_id}</span> },
    { key: 'family', header: 'Family', width: '18%', sort: (f) => f.family ?? null, text: (f) => (f.family ? `${modelName(f.family)} ${f.family}` : ''), render: (f) => (f.family ? <span title={f.family}>{modelName(f.family)}</span> : '—') },
    { key: 'arm', header: 'Arm', width: '14%', sort: (f) => f.arm ?? null, text: (f) => f.arm ?? '', render: (f) => <span className="sys-meta sys-meta--strong">{f.arm ?? '—'}</span> },
    { key: 'stage', header: 'Stage', width: '16%', sort: (f) => f.stage ?? null, text: (f) => f.stage ?? '', render: (f) => <Status state="recorded" label={f.stage ?? 'recorded'} /> },
    {
      key: 'ic', header: 'Mean IC', unit: 'rank corr.', numeric: true,
      sort: (f) => num(data?.economics?.[f.config_id]?.mean_ic),
      render: (f) => <Value measure="mean_ic" kind="ic" value={num(data?.economics?.[f.config_id]?.mean_ic)} digits={4} signed tone title="A rank correlation between prediction and forward rank. Not a return." />,
    },
    {
      key: 'dsr', header: 'Deflated Sharpe', unit: 'probability', numeric: true, optional: true,
      sort: (f) => num(data?.significance?.[f.config_id]?.deflated_sharpe?.deflated_probability),
      render: (f) => <Value measure="deflated_sharpe_probability" kind="probability" value={num(data?.significance?.[f.config_id]?.deflated_sharpe?.deflated_probability)} digits={4} />,
    },
  ], [data])

  if (error) {
    return <Panel title="Signal lab" state="unavailable"><StateBlock state="unavailable" title="The search record could not be read" detail={`${readerError(error)}.`} /></Panel>
  }
  if (!data) {
    return (
      <>
        <StripSkeleton items={5} />
        <Panel title="Finalists" state="waking" flush><TableSkeleton rows={6} columns={6} /></Panel>
      </>
    )
  }
  if (data.available === false) {
    return <Panel title="Signal lab" state="unavailable"><StateBlock state="unavailable" title="No search record is available" detail="Nothing is shown in its place." /></Panel>
  }

  const mt = data.multiple_testing ?? {}
  const dsr = selected ? data.significance?.[selected]?.deflated_sharpe : undefined
  const econ = selected ? data.economics?.[selected] : undefined

  return (
    <>
      {/* The account of how many ideas were tried leads the page, before
          any result: these are the counts every significance claim below is
          corrected against. */}
      <Strip metrics={[
        { label: 'Prior trials', value: mt.prior_trials ?? null, digits: 0, kind: 'count' },
        { label: 'This search', value: mt.new_trials ?? null, digits: 0, kind: 'count' },
        { label: 'Cumulative trials', value: mt.cumulative_trials ?? null, digits: 0, kind: 'count', title: 'The count every significance claim is corrected against' },
        { label: 'Chance max |t|', value: mt.expected_max_abs_t_under_null ?? null, kind: 'tstat', digits: 2, signed: false, tone: false, title: 'The best of this many zero-skill configurations would reach roughly this t by chance' },
        { label: 'Bonferroni 5%', value: mt.bonferroni_threshold_5pct ?? null, kind: 'tstat', digits: 2, signed: false, tone: false, title: 'The |t| a single finding must clear once corrected for every trial' },
        { label: 'Finalists', value: finalists.length, digits: 0, kind: 'count' },
        { label: 'Unmet gates', value: data.verdict?.failed?.length ?? null, digits: 0, kind: 'count' },
      ]} />

      {mt.interpretation ? (
        <Panel title="Multiple testing" subtitle={data.experiment} state="recorded">
          <Prose><EngineText text={mt.interpretation} /></Prose>
        </Panel>
      ) : null}

      {data.envelopes && Object.keys(data.envelopes).length ? (
        <Panel
          title="Decision figures"
          subtitle="The six numbers a promotion decision turns on, and where each came from"
          state="recorded"
          flush
        >
          <div className="sys-scroll-x">
            <table className="sys-table">
              <thead>
                <tr>
                  <th scope="col">Figure</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col">State</th>
                  <th scope="col">Method</th>
                  <th scope="col">Source</th>
                  <th scope="col">Retrieved</th>
                </tr>
              </thead>
              <tbody>
                {DECISION.map((d) => {
                  const env: Envelope | undefined = data.envelopes?.[d.key]
                  const value = env ? num(env.value) : null
                  return (
                    <tr key={d.key}>
                      <td>{d.label}</td>
                      <td className="num">
                        {env && value === null && env.value !== null
                          ? <span className="sys-num">{String(env.value)}</span>
                          : <Value value={value} kind={d.kind} digits={d.digits} signed={d.signed} tone={d.tone} unit={env?.unit ?? undefined} measure={d.method} />}
                      </td>
                      <td>{env ? <Status state={ENVELOPE_STATE[env.status ?? 'unknown'] ?? 'unknown'} /> : <span className="sys-null">—</span>}</td>
                      <td><span className="sys-meta sys-note">{env?.method ?? '—'}{env?.detail ? `. ${env.detail}` : ''}</span></td>
                      <td>
                        <span className="sys-meta sys-note">
                          {sourceName(env?.source) ?? '—'}{env?.as_of ? `, as of ${env.as_of}` : ''}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}><span className="sys-meta">{env?.retrieved_at?.slice(0, 10) ?? '—'}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      <Panel title="Finalists" subtitle={`${finalists.length} survived the search`} flush>
        <DataTable
          columns={columns} rows={finalists} rowKey={(f) => f.config_id}
          density="compact" filterPlaceholder="Filter configurations"
          initialSort={{ key: 'ic', direction: 'desc' }}
          selectedKey={selected ?? undefined}
          revealed={Boolean(linked)}
          onSelect={(f) => {
            setSelected(f.config_id)
            recordVisit({ kind: 'signal', id: f.config_id, label: f.config_id, detail: f.family })
          }}
        />
      </Panel>

      {selected ? (
        <Grid>
          <Panel title="Signal quality" subtitle="Rank units" state="recorded">
            <table className="sys-table">
              <tbody>
                <tr><td>Target</td><td className="num">{econ?.target ?? '—'}</td></tr>
                <tr><td>Features</td><td className="num"><Value value={num(econ?.feature_count)} kind="count" /></td></tr>
                <tr><td>Mean IC</td><td className="num"><Value value={num(econ?.mean_ic)} digits={4} signed tone /></td></tr>
              </tbody>
            </table>
            <p style={{ margin: 'var(--d-2) 0 0', fontSize: 'var(--t-micro)', color: 'var(--ink-faint)', lineHeight: 'var(--lh-body)' }}>
              An information coefficient is a cross-sectional rank correlation. It
              is not a return, and it does not become one by being annualised.
            </p>
          </Panel>

          <Panel
            title="Deflated Sharpe"
            state={dsr ? (dsr.significant ? 'candidate' : 'blocked') : 'unavailable'}
          >
            {dsr ? (
              <table className="sys-table">
                <tbody>
                  <tr><td>Observed Sharpe</td><td className="num"><Value value={num(dsr.observed_sharpe)} digits={4} signed /></td></tr>
                  <tr><td>Expected max under null</td><td className="num"><Value value={num(dsr.expected_max_sharpe_under_null)} digits={4} /></td></tr>
                  <tr><td>Deflated probability</td><td className="num"><Value value={num(dsr.deflated_probability)} kind="probability" /></td></tr>
                  <tr><td>Trials</td><td className="num"><Value value={num(dsr.trials)} kind="count" /></td></tr>
                  <tr><td>Observations</td><td className="num"><Value value={num(dsr.observations)} kind="count" /></td></tr>
                  <tr><td>Skew</td><td className="num"><Value value={num(dsr.skew)} digits={3} signed /></td></tr>
                  <tr><td>Excess kurtosis</td><td className="num"><Value value={num(dsr.excess_kurtosis)} digits={3} /></td></tr>
                  <tr><td>Variance source</td><td className="num">{dsr.variance_source ? researchLabel(dsr.variance_source) : '—'}</td></tr>
                  <tr><td>Significant</td><td className="num">{yesNo(dsr.significant)}</td></tr>
                </tbody>
              </table>
            ) : <StateBlock
              state="unavailable"
              title="No deflated Sharpe recorded for this configuration"
              detail="The deflation needs the trial-Sharpe dispersion. Where the search did not record it, no probability is reported rather than one computed from a substitute."
            />}
            {dsr?.note ? (
              <p className="sys-caption">{dsr.note}</p>
            ) : null}
          </Panel>

          <Panel title="Configuration">
            {finalists.find((f) => f.config_id === selected)?.params ? (
              <table className="sys-table">
                <tbody>
                  {Object.entries(finalists.find((f) => f.config_id === selected)!.params ?? {}).map(([k, v]) => (
                    <tr key={k}>
                      <td title={k}>{researchLabel(k)}</td>
                      <td className="num">{typeof v === 'number' ? <Value value={v} kind="count" digits={Number.isInteger(v) ? 0 : 6} /> : String(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <StateBlock
              state="unavailable"
              title="No parameters recorded"
              detail="The search artifact stored this configuration by identifier without its hyperparameters."
            />}
          </Panel>
        </Grid>
      ) : null}

      <Panel
        title="Verdict"
        subtitle={data.experiment}
        state={data.verdict?.passed ? 'candidate' : 'blocked'}
        badge={data.verdict?.status ?? 'Unknown'}
        badgeTone={data.verdict?.passed ? 'pass' : 'fail'}
      >
        {data.verdict?.failed?.length ? (
          <Prose>
            Unmet: {data.verdict.failed.map(researchLabel).join(', ')}.{' '}
            <Link href="/terminal/evidence" style={{ color: 'var(--ink)' }}>Inspect the evidence chain →</Link>
          </Prose>
        ) : (
          <Prose>No unmet gate recorded.</Prose>
        )}
      </Panel>
    </>
  )
}
