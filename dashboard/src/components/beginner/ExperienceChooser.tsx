'use client'

/**
 * The first screen a new account sees.
 *
 * Before this existed, a first-time user landed in the research terminal —
 * twenty-eight destinations, covariance matrices, calibration gates — which
 * is the right product for someone who came for it and the wrong one for
 * everybody else.
 *
 * The question is about how much detail the reader wants, not about how much
 * they know. Someone can understand markets perfectly well and still want the
 * short version, so the copy asks about detail and never labels the person.
 * The stored values are BEGINNER / INTERMEDIATE / ADVANCED. They describe
 * presentation density only and never imply role or entitlement.
 *
 * This is presentation only. Whichever is chosen, the same engine produces the
 * same verdict, the same confidence and the same risk for the same evidence —
 * the choice decides how much of that working is drawn.
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { type ExperienceMode, saveExperienceMode, type SaveFailure } from '@/lib/capabilities'
import { chooseMode, OPENING_PATIENCE_MS, OPENING_SLOW } from '@/lib/experience-choice'

const OPTIONS: Array<{
  mode: ExperienceMode
  name: string
  tagline: string
  body: string
  points: string[]
  cta: string
}> = [
  {
    mode: 'beginner',
    name: 'Simple',
    tagline: 'Just show me what matters.',
    body:
      'Clear model signals, risk explained in plain language, and the strongest '
      + 'current ideas — without the quantitative machinery underneath.',
    points: [
      'Buy / Hold / Sell, stated plainly',
      'Risk and confidence explained in a sentence',
      'Why the model likes it, and what makes it cautious',
      'Top Ranked Ideas and Trending',
      'Guided Explore by theme',
      'How complete and fresh the evidence is',
    ],
    cta: 'Use Simple Mode',
  },
  {
    mode: 'intermediate',
    name: 'Intermediate',
    tagline: 'Give me the analysis without the research-lab complexity.',
    body:
      'The same signal with factor scores, valuation, profitability, market '
      + 'evidence and portfolio context — without the full experiment archive.',
    points: [
      'Everything in Simple',
      'Factor, momentum and performance summaries',
      'Valuation, profitability and analyst evidence',
      'News, comparisons and evidence health',
      'Watchlist changes and portfolio insights',
      'A concise summary of the research checks',
    ],
    cta: 'Use Intermediate Mode',
  },
  {
    mode: 'advanced',
    name: 'Advanced',
    tagline: 'Show me the full research.',
    body:
      'The complete quantitative terminal: factor decomposition, risk '
      + 'analytics, provenance, evidence validation and model diagnostics.',
    points: [
      'Full factor decomposition and contributions',
      'Risk decomposition and macro regime gating',
      'Financial statements and reconciled fundamentals',
      'Evidence provenance and claim validation',
      'Agent pipeline and run traces',
      'Portfolio analytics, experiments and registries',
    ],
    cta: 'Use Advanced Mode',
  },
]

export default function ExperienceChooser({ onChosen }: { onChosen?: () => void }) {
  const router = useRouter()
  // `saving` while the server records the choice, `opening` from the moment
  // navigation begins. The router reports no completion, so `opening` is left
  // standing until this page unmounts. Clearing it straight after `push`
  // returned the buttons to rest while the destination loaded, which read as
  // a click that did nothing, and let it be clicked again.
  const [phase, setPhase] = useState<{ at: 'idle' } | { at: 'saving' | 'opening'; mode: ExperienceMode }>({ at: 'idle' })
  const [problem, setProblem] = useState<{ message: string; reason: SaveFailure | 'slow' } | null>(null)
  // A second click can land before the first has re-rendered the buttons disabled.
  const busy = useRef(false)
  const alert = useRef<HTMLParagraphElement>(null)

  function release() {
    busy.current = false
    setPhase({ at: 'idle' })
  }

  async function choose(mode: ExperienceMode) {
    if (busy.current) return
    busy.current = true
    setProblem(null)
    setPhase({ at: 'saving', mode })
    const choice = await chooseMode(mode, {
      save: saveExperienceMode,
      go: (path) => {
        setPhase({ at: 'opening', mode })
        router.push(path)
      },
    })
    if (!choice.ok) {
      // Deliberately not navigated. Sending someone into a mode the server did
      // not record strands them there and re-prompts on the next load.
      setProblem({ message: choice.message, reason: choice.reason })
      release()
      return
    }
    onChosen?.()
  }

  // The message sits below all three cards. On a phone they are stacked, so a
  // tap on the first one would fail with its explanation a screen or two away.
  useEffect(() => {
    if (problem) alert.current?.scrollIntoView({ block: 'nearest' })
  }, [problem])

  // Navigation that never finishes must not leave every button dead.
  const opening = phase.at === 'opening'
  useEffect(() => {
    if (!opening) return undefined
    const timer = window.setTimeout(() => {
      setProblem({ message: OPENING_SLOW, reason: 'slow' })
      release()
    }, OPENING_PATIENCE_MS)
    return () => window.clearTimeout(timer)
  }, [opening])

  const active = phase.at === 'idle' ? null : phase.mode
  const announcement = phase.at === 'saving' ? 'Saving your choice.' : phase.at === 'opening' ? 'Saved. Opening your workspace.' : ''

  return (
    <main id="main" className="xc">
      <div className="xc__inner">
        <p className="xc__brand">OMNISIGNAL</p>
        <h1 className="xc__title">How much detail would you like to see?</h1>
        <p className="xc__sub">
          Every mode gives you the same analysis. They differ in how much of the working
          is shown.
        </p>

        <div className="xc__grid">
          {OPTIONS.map((option) => (
            <section key={option.mode} className="xc__card">
              <h2 className="xc__name">{option.name}</h2>
              <p className="xc__tagline">{option.tagline}</p>
              <p className="xc__body">{option.body}</p>
              <ul className="xc__points">
                {option.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <button
                type="button"
                className="xc__cta"
                onClick={() => void choose(option.mode)}
                disabled={active !== null}
                aria-busy={active === option.mode || undefined}
              >
                {active === option.mode ? (phase.at === 'opening' ? 'Opening…' : 'Saving…') : option.cta}
              </button>
            </section>
          ))}
        </div>

        <p className="visually-hidden" role="status">{announcement}</p>
        {problem ? (
          <p ref={alert} className="xc__error" role="alert">
            {problem.message}
            {problem.reason === 'signed-out' ? (
              <>
                {' '}
                <Link href="/sign-in?redirect_url=%2Fstart" prefetch={false}>Sign in</Link>
              </>
            ) : null}
          </p>
        ) : null}

        <p className="xc__note">You can change this at any time.</p>
      </div>
    </main>
  )
}
