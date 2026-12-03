import Link from 'next/link'
import type { Metadata } from 'next'

import { FAMILY_LABEL, FAMILY_ORDER, factorName } from '@/components/company/derive'
import Atmosphere from '@/components/marketing/Atmosphere'
import AuditNote from '@/components/marketing/AuditNote'
import { HEADLINE } from '@/components/marketing/noteData'
import LeftOut from '@/components/marketing/LeftOut'
import LiveMacro from '@/components/marketing/LiveMacro'
import OneNumber from '@/components/marketing/OneNumber'
import ProductTour from '@/components/marketing/ProductTour'
import WeightRule from '@/components/marketing/WeightRule'
import { RECORDED_LABEL, recordedAnalysis as run } from '@/components/marketing/recordedRun'
import MarketNews from '@/components/terminal/home/MarketNews'
import ScoreWalk from '@/components/visual/ScoreWalk'
import { FREE_DAILY_LIMIT } from '@/lib/usage'

export const metadata: Metadata = {
  // Inherits the root default title; the template would double the brand here.
  description:
    'Stock research you can check. Fixed rules set every signal, every number links to its source, and an AI explains the result but never decides it.',
  alternates: { canonical: '/' },
}

/** The run's measurements, in the order the families are weighted. */
const STEPS = FAMILY_ORDER.flatMap((family) =>
  (run.quant?.factors ?? [])
    .filter((f) => f.family === family)
    .map((f, i) => ({ key: f.name, label: factorName(f.name), note: i === 0 ? FAMILY_LABEL[family] : undefined, value: f.contribution })))

/* A row's two cells, in the order of the columns above it. */
const PLANS: Array<[what: string, free: string, pro: string]> = [
  ['Research runs', `${FREE_DAILY_LIMIT} a day`, 'No limit'],
  ['Signal, evidence and explanation', 'Included', 'Included'],
  ['Price charts', 'Three months', 'One month to five years'],
  ['Economic readings', 'Included', 'Included'],
  ['News', 'Headlines', 'Headlines and full articles'],
]

const FAQ = [
  {
    q: 'Does an AI decide the signal?',
    a: 'No. Fixed rules set the signal, the confidence and the risk level. The same inputs always give the same answer. An AI writes the explanation afterwards, and it must name the facts it uses. A passage that names none, or quotes a number that isn’t one of them, is kept back. The page tells you which passages were kept back and which AI wrote the rest.',
  },
  {
    q: 'Where does the data come from?',
    a: 'Prices, company figures and news come from market-data companies. Filings come from the SEC. Economic readings come from FRED, the St. Louis Fed’s database. Every run lists who answered, who didn’t, and what is missing. A missing number is never filled with a guess.',
  },
  {
    q: 'Is this investment advice?',
    a: 'No. OmniSignal is a research and learning tool. It turns public data into a report you can check and repeat. It doesn’t know your situation, and a signal is a summary of evidence, not a recommendation. Your decisions stay yours.',
  },
  {
    q: 'Is Pro a subscription?',
    a: 'No. Pro is one ₹100 payment through Razorpay. Nothing renews and there is nothing to cancel.',
  },
]

export default function LandingPage() {
  const q = run.quant

  return (
    <div className="lp">
      {/* ── the headline, written on ruled lines ─────────────────────── */}
      <section className="lp-hero">
        <div className="lp-sheet lp-hero__grid">
          <h1 className="lp-title">
            {HEADLINE.map((line, i) => (
              <span key={line} className="lp-title__line ln">
                {i === HEADLINE.length - 1 ? <em>{line}</em> : <>{line} </>}
              </span>
            ))}
          </h1>
          <div className="lp-notes">
            <p>Fixed rules score every company.<br /> No AI decides the signal.</p>
            <p>Every number links to its source.<br /> Gaps stay visible.</p>
            <p className="lp-cta">
              <Link href="/start" prefetch={false} className="lp-btn lp-btn--primary">
                Open the terminal<span className="lp-btn__arrow" aria-hidden>→</span>
              </Link>
              <small>{FREE_DAILY_LIMIT} free runs a day. No card needed.</small>
            </p>
          </div>
        </div>
      </section>

      <div className="lp-sheet">
        <AuditNote />
      </div>

      <LiveMacro />

      {/* ── one number, traced ───────────────────────────────────────── */}
      <section id="how" className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">Follow one number <em>all the way down.</em></h2>
            <p>The note above says momentum is 0.4005. Here is every step behind it, until only daily prices are left.</p>
          </header>
          <OneNumber />
        </div>
      </section>

      {/* ── the score ────────────────────────────────────────────────── */}
      <section id="methodology" className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">Fourteen measurements. <em>One score.</em></h2>
            <p>
              Each measurement pushes the score up or down. Where it stops decides the signal. The rules are the
              same for every company, and no AI takes part.
            </p>
          </header>
          <WeightRule />
          <div className="lp-walk" data-reveal>
            <ScoreWalk
              steps={STEPS}
              total={q?.rawScore ?? 0}
              verdict={run.verdict}
              label={`How ${STEPS.length} measurements add up to Apple’s score`}
              numbered
            />
          </div>
          <p className="lp-note">
            {RECORDED_LABEL}. Momentum was scaled by {q?.macroGate.toFixed(2)} for the state of the economy; no other group is.
          </p>
        </div>
      </section>

      {/* ── what is missing ──────────────────────────────────────────── */}
      <section className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">What it doesn’t know, <em>it says.</em></h2>
            <p>The same run, the other way round: what it asked for and didn’t get, and what it wrote and then kept back.</p>
          </header>
          <LeftOut />
        </div>
      </section>

      {/* ── the terminal ─────────────────────────────────────────────── */}
      <section id="product" className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">The same evidence, <em>in the terminal.</em></h2>
            <p>These are the terminal’s own panels, showing the same run. Nothing here is a mock-up.</p>
          </header>
          <ProductTour />
        </div>
      </section>

      {/* ── news ─────────────────────────────────────────────────────── */}
      <section id="news" className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">Market news, <em>with its sources.</em></h2>
          </header>
          <MarketNews count={5} />
        </div>
      </section>

      {/* ── pricing ──────────────────────────────────────────────────── */}
      <section id="pricing" className="lp-section">
        <div className="lp-sheet">
          <header className="lp-head">
            <h2 className="lp-h2">Free every day. <em>Pro is one payment.</em></h2>
          </header>
          <table className="lp-plans">
            <thead>
              <tr>
                <th scope="col"><span className="sys-sr-only">What you get</span></th>
                <th scope="col">Free</th>
                <th scope="col">Pro</th>
              </tr>
            </thead>
            <tbody>
              {PLANS.map(([what, free, pro]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td data-plan="Free">{free}</td>
                  <td data-plan="Pro">{pro}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Price</th>
                <td data-plan="Free"><b>₹0</b></td>
                <td data-plan="Pro"><b>₹100</b><small>once</small></td>
              </tr>
              <tr className="lp-plans__go">
                <td />
                <td><Link href="/sign-up" className="lp-btn">Start free</Link></td>
                <td><Link href="/start" prefetch={false} className="lp-btn">Go Pro in the terminal</Link></td>
              </tr>
            </tfoot>
          </table>
          <p className="lp-note">Paid through Razorpay. One payment, and it doesn’t renew.</p>
        </div>
      </section>

      {/* ── questions ────────────────────────────────────────────────── */}
      <section className="lp-section">
        <div className="lp-sheet lp-faq">
          <h2 className="lp-h2">Questions</h2>
          <div className="lp-faq__list">
            {FAQ.map((item) => (
              <details key={item.q} className="lp-faq__item ln">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── the last two lines ───────────────────────────────────────── */}
      <section className="lp-final">
        <div className="lp-sheet">
          <h2 className="lp-title">
            <span className="lp-title__line ln">Open a company. </span>
            <span className="lp-title__line ln"><em>Read the evidence.</em></span>
          </h2>
          <Link href="/start" prefetch={false} className="lp-btn lp-btn--primary">
            Open the terminal<span className="lp-btn__arrow" aria-hidden>→</span>
          </Link>
        </div>
      </section>
      <Atmosphere />
    </div>
  )
}
