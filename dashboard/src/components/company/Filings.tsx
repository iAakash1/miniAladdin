'use client'

import { fmtSigned } from '@/lib/format'
import { useState } from 'react'

import { Panel } from '@/components/system'
import { filingItems, formLabel } from '@/lib/filings'
import type { FilingsBlock, SecFiling } from '@/lib/types'
import { sourceName } from '@/lib/sources'

type Group = 'periodic' | 'current' | 'ownership' | 'other'

const GROUPS: Array<{ key: Group; label: string; note: string }> = [
  { key: 'periodic', label: 'Periodic reports', note: 'annual and quarterly statements' },
  { key: 'current', label: 'Current reports', note: 'material events, results releases' },
  { key: 'ownership', label: 'Ownership', note: 'insider transactions and large stakes' },
  { key: 'other', label: 'Other filings', note: 'registrations, proxies and the rest' },
]

export function groupOf(form: string): Group {
  const f = form.toUpperCase()
  if (/^10-[KQ]/.test(f) || /^20-F|^40-F/.test(f)) return 'periodic'
  if (/^8-K|^6-K/.test(f)) return 'current'
  if (/^[345](\/A)?$/.test(f) || /^SC 13[DG]|^144/.test(f)) return 'ownership'
  return 'other'
}

/** Rows shown per group before the reader asks for the rest. */
const SHOWN = 4

function daysAgo(iso: string): number | null {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86_400_000) : null
}

function compact(v: number): string {
  return v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })
}

/** One filing as a row: its form, what it is, and when it was filed. Opens on EDGAR. */
export function FilingDoc({ f }: { f: SecFiling }) {
  const items = f.items ? filingItems(f.items) : ''
  return (
    <a className="fl-doc" href={f.url} target="_blank" rel="noopener noreferrer">
      <span className="fl-doc__form">{formLabel(f.form)}</span>
      <span className="fl-doc__text">
        <span className="fl-doc__title">{f.meaning || `Form ${f.form}`}</span>
        {items ? <span className="fl-doc__meta" title={items}>{items}</span> : null}
      </span>
      <span className="fl-doc__when">
        <span>Filed {f.filed_at}</span>
        {f.report_date && f.report_date !== f.filed_at ? <span className="fl-doc__meta">Period {f.report_date}</span> : null}
      </span>
    </a>
  )
}

/**
 * The filings themselves — primary sources, not a vendor's reading of them.
 * Each opens the document on EDGAR. The form mix reads before any single row:
 * a burst of Form 4s is insider activity, an 8-K a material event.
 */
export default function Filings({ block, recorded = false }: {
  block: FilingsBlock
  /** A recorded run: state the latest filing's date rather than an age that
   *  keeps growing after the run. */
  recorded?: boolean
}) {
  const [all, setAll] = useState(false)
  const recency = block.latest && !recorded ? daysAgo(block.latest.filed_at) : null
  const grouped = GROUPS.map((g) => ({ ...g, items: block.filings.filter((f) => groupOf(f.form) === g.key) }))
    .filter((g) => g.items.length)
  const trend = block.xbrl_trend ?? []
  const maxAbs = Math.max(1, ...trend.map((t) => Math.abs(t.change_pct)))
  const newestYear = Math.max(...trend.map((t) => t.latest_year))

  return (
    <div className="cw-stack">
      <Panel
        title="Regulatory filings"
        subtitle={(
          <>
            {sourceName(block.source)} · {block.filings.length} recent
            {recency !== null ? ` · last filed ${recency === 0 ? 'today' : `${recency}d ago`}` : ''}
            {recorded && block.latest ? ` · latest filed ${block.latest.filed_at}` : ''}
          </>
        )}
        flush
      >
        <div className="fl-groups">
          {grouped.map((g) => (
            <div key={g.key} className="fl-group">
              {/* The count leads: a burst of Form 4s is insider activity, an
                  8-K a material event, before any single row is read. */}
              <p className="fl-group__title">
                <span className="fl-group__name">{g.label}</span>
                <span className="sys-num">{g.items.length}</span>
                <span className="fl-group__note">{g.note}</span>
              </p>
              <div className="fl-docs">
                {(all ? g.items : g.items.slice(0, SHOWN)).map((f) => <FilingDoc key={f.accession} f={f} />)}
              </div>
            </div>
          ))}
          {!all && grouped.some((g) => g.items.length > SHOWN) ? (
            <div>
              <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setAll(true)}>
                Show all {block.filings.length} filings
              </button>
            </div>
          ) : null}
        </div>
      </Panel>

      {trend.length ? (
        <Panel title="Reported year over year" subtitle="XBRL facts the company tagged, consecutive fiscal years of the same concept" flush>
          <ul className="fl-trend">
            {trend.slice(0, 8).map((t) => (
              <li key={t.concept}>
                <span className="fl-trend__name">
                  {t.concept}
                  {t.latest_year < newestYear ? (
                    <span className="fin__behind" title={`The most recent filed value for this concept is fiscal ${t.latest_year}. Later years were not returned.`}>
                      latest FY{t.latest_year}
                    </span>
                  ) : null}
                </span>
                <span className="fl-trend__vals sys-num">{compact(t.prior_value)} → {compact(t.latest_value)} {t.unit !== 'USD' ? t.unit : ''}</span>
                <span className="fl-trend__bar" aria-hidden>
                  <span data-tone={t.change_pct >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(t.change_pct) / maxAbs) * 100}%` }} />
                </span>
                <span className={`fl-trend__pct sys-num ${t.change_pct > 0 ? 'sys-pos' : t.change_pct < 0 ? 'sys-neg' : ''}`}>
                  {fmtSigned(t.change_pct, 1)}%
                </span>
                <span className="fl-trend__src">FY{t.prior_year}→FY{t.latest_year} · {t.form} filed {t.filed}</span>
              </li>
            ))}
          </ul>
          <footer className="sys-panel-foot">
            <span>A concept with one year of data shows no trend rather than a zero.</span>
          </footer>
        </Panel>
      ) : null}

      {block.restatements?.length ? (
        <Panel title="Restated after first filing" subtitle="Same concept, same exact period, reported differently later" flush>
          <ul className="fl-restate">
            {block.restatements.slice(0, 8).map((r) => (
              <li key={`${r.concept}-${r.period_end}`}>
                <span className="fl-restate__name">{r.label}</span>
                <span className="sys-num">{r.period_start ? `${r.period_start} → ${r.period_end}` : r.period_end}</span>
                <span className="sys-num">{compact(r.original_value)} → {compact(r.revised_value)}</span>
                <span className={`sys-num ${r.change_pct > 0 ? 'sys-pos' : 'sys-neg'}`}>{fmtSigned(r.change_pct, 1)}%</span>
                <span className="fl-restate__filed">filed {r.original_filed}, revised {r.revised_filed}</span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  )
}
