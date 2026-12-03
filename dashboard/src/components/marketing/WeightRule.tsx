/**
 * What each group of measurements counts for, drawn as a ruler: one mark for
 * every five percent, a longer one where the next group begins.
 */

import type { CSSProperties } from 'react'

import { FAMILY_LABEL, FAMILY_ORDER } from '@/components/company/derive'

import { recordedAnalysis as a } from './recordedRun'

const READS: Record<string, string> = {
  momentum: 'Has the price been rising or falling, and is trading volume behind it?',
  fundamental: 'Is the price high or low for what the company earns?',
  quality: 'Does the company use what it owns well?',
  news: 'Is recent coverage good or bad?',
  reversal: 'Has the price moved too far, too fast?',
}

const ROWS = FAMILY_ORDER.map((f) => ({
  key: f,
  label: FAMILY_LABEL[f],
  percent: Math.round((a.quant?.weightsUsed[f] ?? 0) * 100),
  reads: READS[f],
}))

export default function WeightRule() {
  return (
    <ol className="wr" aria-label="What each group of measurements counts for">
      {ROWS.map((r) => (
        <li key={r.key} className="wr__part" style={{ '--part': r.percent, '--marks': r.percent / 5 } as CSSProperties}>
          <span className="wr__rule" aria-hidden />
          <span className="wr__label">{r.label}</span>
          <span className="wr__pct">{r.percent}%</span>
          <span className="wr__reads">{r.reads}</span>
        </li>
      ))}
    </ol>
  )
}
