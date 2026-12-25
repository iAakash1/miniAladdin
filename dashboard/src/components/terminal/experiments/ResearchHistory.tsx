/**
 * The study summaries: what each experiment asked, what it found and what it
 * did not, and whether the sealed holdout was spent. The registry table reads
 * them beside its own records, so one row says everything about one study.
 *
 * Nothing here can read as promoted. A study that has not been run says so,
 * and a negative result stays visible.
 */

export interface HistoryRow {
  id: string
  status: 'COMPLETE' | 'PREREGISTERED_NOT_RUN' | 'PREPARED_NOT_RUN'
  result: string
  title: string
  summary: string
  caveat?: string
  negative_or_inconclusive: boolean
  promoted: boolean
  holdout_touched: boolean
  /** Whether the study's own manifest records the holdout flag, rather than the summary assuming it. */
  holdout_recorded_in_manifest?: boolean
}

export interface HistoryPayload {
  experiments: HistoryRow[]
  promoted_models: number
  holdout: { window: string; state: string; note: string }
}

/** The label a reader sees for a row's run state. Not-run studies are never dressed as results. */
export function runStateLabel(status: HistoryRow['status']): string {
  if (status === 'COMPLETE') return 'complete'
  if (status === 'PREREGISTERED_NOT_RUN') return 'preregistered · not run'
  return 'prepared · not run'
}
