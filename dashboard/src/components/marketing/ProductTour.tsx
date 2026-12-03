'use client'

import { useState, type KeyboardEvent } from 'react'

import { Claims } from '@/components/company/Claims'
import { FactorTable } from '@/components/company/Conclusion'
import Filings from '@/components/company/Filings'
import { Drivers, EvidenceCondition } from '@/components/company/Panels'
import Synthesis from '@/components/company/Synthesis'

import { RECORDED_LABEL, recordedAnalysis as a } from './recordedRun'

const VIEWS = [
  {
    key: 'evidence',
    label: 'Evidence',
    title: 'Every number keeps its sources',
    lede: 'You can see where sources agree, where they differ, and where only one answered. Anything missing is named, with the reason.',
  },
  {
    key: 'signal',
    label: 'Signal',
    title: 'What the signal is made of',
    lede: 'Every measurement: its value, its score, and how far it pushed the result.',
  },
  {
    key: 'synthesis',
    label: 'Explanation',
    title: 'An explanation that has to cite',
    lede: 'An AI explains the result and must name the facts it uses. It never sets the signal. Passages that fail the check are kept back, and the page says which.',
  },
  {
    key: 'sources',
    label: 'Filings',
    title: 'The company’s own documents',
    lede: 'SEC filings open at the source, and the company’s own figures are compared year by year.',
  },
] as const

type View = (typeof VIEWS)[number]['key']

/** The workspace's main panels, rendered from the same recorded run. */
export default function ProductTour() {
  const [view, setView] = useState<View>('evidence')
  const current = VIEWS.find((v) => v.key === view) ?? VIEWS[0]

  /** One tab stop; the arrow keys move between the tabs and open them. */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = VIEWS.findIndex((v) => v.key === view)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: VIEWS.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = VIEWS[(to + VIEWS.length) % VIEWS.length]
    setView(next.key)
    e.currentTarget.querySelector<HTMLElement>(`#tour-${next.key}`)?.focus()
  }

  return (
    <div className="lp-tour">
      <div className="lp-tour__tabs" role="tablist" aria-label="Product views" onKeyDown={onKey}>
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            id={`tour-${v.key}`}
            aria-selected={view === v.key}
            tabIndex={view === v.key ? 0 : -1}
            aria-controls="tour-panel"
            className="lp-tour__tab"
            onClick={() => setView(v.key)}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="lp-tour__head">
        <h3>{current.title}</h3>
        <p>{current.lede}</p>
      </div>
      <div id="tour-panel" role="tabpanel" aria-labelledby={`tour-${view}`} className="lp-tour__panel">
        {view === 'signal' ? (
          <div className="cw-grid cw-grid--side">
            <section className="sys-panel">
              <header className="sys-panel-head">
                <div className="sys-panel-head__title">
                  <h2 className="sys-panel-title">Every measurement</h2>
                  <span className="sys-panel-sub">Value, score and contribution</span>
                </div>
              </header>
              <div className="sys-panel-body sys-panel-body--flush">
                <FactorTable a={a} />
              </div>
            </section>
            <Drivers a={a} links={false} />
          </div>
        ) : null}
        {view === 'evidence' ? (
          <div className="cw-grid cw-grid--side">
            <Claims a={a} />
            <EvidenceCondition a={a} links={false} />
          </div>
        ) : null}
        {view === 'synthesis' ? (
          <Synthesis
            analysis={a}
            preview
            footer={<span>Point at a citation to see the fact behind it.</span>}
          />
        ) : null}
        {view === 'sources' && a.filings ? <Filings block={a.filings} recorded /> : null}
      </div>
      <p className="lp-tour__cap">{RECORDED_LABEL}.</p>
    </div>
  )
}
