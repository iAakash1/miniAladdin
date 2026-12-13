import Link from 'next/link'

import { Panel } from '@/components/system'

import {
  FACTOR_FAMILY, FACTOR_GLOSSARY, FACTOR_NAMES, FAMILY_ORDER, FAMILY_TITLES,
  type FactorFamily, type FactorKey,
} from '@/lib/factorGlossary'

/* ============================================================
   Methodology — how a signal is made, written for a first-time reader.

   Static reference text: no ticker data and no requests. Every sentence
   was checked against the code it describes:
     the steps, confidence and risk   src/scoring/engine.py
     the data and its caching         src/providers/providers.py
     the written explanation          src/services/narrative_pipeline.py
     the per-company test             /api/backtest, shown on a company's
                                      Evidence tab (ModelValidation.tsx)

   Tunable numbers (weights, cut points) are left out on purpose, so the page
   does not go stale when one is retuned. Vendor names are left out too: the
   Providers page reads the live registry, and a typed copy here would drift
   from it.
   ============================================================ */

interface Step {
  title: string
  body: string
}

const STEPS: Step[] = [
  {
    title: 'Fetch the data',
    body: 'Prices, price history, company figures, news and economic data are fetched. Where a kind of data has backup sources, they are tried in a set order, so one failed source rarely stops the score.',
  },
  {
    title: 'Put figures on one scale',
    body: 'Each raw figure becomes a score on a shared scale. Returns are measured against the stock’s own day-to-day swings, and other figures against a reference level. Every score is capped, so one extreme reading cannot dominate.',
  },
  {
    title: 'Compute the factors',
    body: 'Up to 15 factors in five families: momentum, reversal, value and earnings, quality, and news. A factor whose input is missing is left out, never guessed.',
  },
  {
    title: 'Score each family',
    body: 'The factors in a family are averaged into one family score. Within momentum, the one-year trend counts most and the one-month move counts least.',
  },
  {
    title: 'Combine the families',
    body: 'The family scores are added into one score, each with its own weight. In a very volatile market, momentum counts less and short-term reversal counts more. Near an earnings report, news counts more.',
  },
  {
    title: 'Check market stress',
    body: 'A stress reading built from the yield curve, financial conditions, credit spreads and market volatility can shrink the momentum part of the score. It shrinks it by at most half, and only when momentum is positive. Value, quality and news are never shrunk.',
  },
  {
    title: 'Set confidence',
    body: 'Confidence starts at 100. Named doubts take points off: families that disagree, missing data, a nearby earnings report or Fed meeting, old data, the engine’s recent track record on this stock, a signal that keeps flipping, and unclear market stress. It never reaches 0 or 100, and each deduction is listed on the company page.',
  },
  {
    title: 'Score risk',
    body: 'Risk is a separate score from 0 to 100, so a Buy can carry high risk. It adds up nine weighted parts, and the company page shows each one.',
  },
  {
    title: 'Set the signal',
    body: 'Fixed cut points turn the final score into Strong Buy, Buy, Hold, Sell or Strong Sell. The score before the stress check is kept too, so you can see what market stress changed.',
  },
  {
    title: 'Write the explanation',
    body: 'An AI language model is given the finished scorecard and writes the explanation in words. Code then checks each part: it must cite evidence from this run, and its numbers must match that evidence. A part that fails is removed. If too little is left, or no model answers, the engine’s own short summary is shown instead. The AI cannot change a number.',
  },
]

interface Source {
  name: string
  kept: string
  use: string
  from: string
  fails: string
  missing: string
}

const SOURCES: Source[] = [
  {
    name: 'Market data',
    kept: 'Quotes kept 1 minute, price history 5 minutes',
    use: 'Live quotes and daily price history. Every price-based factor and the risk score use them.',
    from: 'Several vendors, asked in a set order. The latest price is also compared across up to three of them.',
    fails: 'The next vendor in the order is asked.',
    missing: 'A company needs at least 60 days of price history. With less, it is not scored.',
  },
  {
    name: 'Company figures',
    kept: 'Kept 1 hour',
    use: 'Company profiles, valuation ratios and analyst price targets. The value and earnings factors use them.',
    from: 'Several vendors, asked in a set order.',
    fails: 'The next vendor in the order is asked.',
    missing: 'Each factor needs only its own inputs. A missing analyst target does not stop earnings yield or forward vs trailing P/E from being scored.',
  },
  {
    name: 'News',
    kept: 'Kept 5 minutes',
    use: 'Recent headlines. The news sentiment factor and the written explanation use them.',
    from: 'Several news services. Up to three are asked at once, and the rest are kept in reserve. The same story from two services is counted once.',
    fails: 'A service kept in reserve is asked.',
    missing: 'With few headlines, sentiment is pulled toward neutral, so one headline moves the score much less than steady coverage does.',
  },
  {
    name: 'Economy',
    kept: 'Headline reading kept 15 minutes, single series 30 minutes',
    use: 'The yield curve, financial conditions, credit spreads and market volatility. The stress check and the risk score use them.',
    from: 'The headline reading comes from FRED. Some single series come from the agency that publishes them.',
    fails: 'The headline reading has no backup source. The stress check uses whichever inputs arrived.',
    missing: 'The stress check needs only one of its inputs. If none arrive, it falls back to an older, simpler reading.',
  },
  {
    name: 'Web search',
    kept: 'Kept 10 minutes',
    use: 'Extra web context for research. It is not used in the score.',
    from: 'One search service, with one backup.',
    fails: 'The backup service is asked.',
    missing: 'Nothing in the score changes.',
  },
]

const RISK_PARTS: Array<[string, string]> = [
  ['Measured against its own past', 'Downside moves, tail losses, drawdown, volatility, and how easily the stock trades.'],
  ['Measured another way', 'Beta to the market, moves the market does not explain, market stress, and how volatile its sector is.'],
  ['Near an event', 'Within an earnings or Fed meeting window, 5 points are added, up to 100.'],
]

const QUESTIONS: Array<{ q: string; a: string }> = [
  {
    q: 'Why does confidence change from day to day when the signal does not?',
    a: 'Confidence follows the doubts listed above: how complete and how recent the data is, how far the families agree, how close an earnings report or Fed meeting is, and the engine’s recent track record on this stock. Any of them can move while the signal stays the same.',
  },
  {
    q: 'Why did the signal change since the last run?',
    a: 'Because the factors moved: momentum faded or turned, an earnings surprise entered or left its window, an analyst target changed, or the news shifted. The company page shows which families moved and by how much. The signal follows from those numbers by fixed rules.',
  },
  {
    q: 'Why doesn’t the AI decide the signal?',
    a: 'A language model is not built to produce a reliable number, so it is never asked for one. The engine computes every score, confidence figure, risk figure and signal by fixed, testable rules. The AI only explains the finished scorecard in words. Its reply has no place to put a score, so it cannot change one.',
  },
  {
    q: 'How often is a stock scored again?',
    a: 'Each time you open or run an analysis, using current data, with short caching to stay within vendor limits. The per-company test on the Evidence tab is different: it replays history, scoring again once a week.',
  },
  {
    q: 'Why can value and momentum disagree?',
    a: 'Cheap-and-falling and expensive-and-rising are both common. Disagreement between families is real information, so it lowers confidence instead of being averaged away.',
  },
  {
    q: 'What happens when data sources disagree?',
    a: 'For each figure, sources are asked in a set order and the first good answer is used. A price quote is also checked against a second source. When sources give different values for the same figure, the company page marks it, and you can open it to see each value.',
  },
]

const LIMITS: string[] = [
  'The signal looks at one company at a time. It does not decide how to combine companies into a portfolio.',
  'The per-company test ignores trading costs, slippage, taxes and borrowing fees.',
  'Analyst targets and earnings forecasts tend to be too optimistic. Shrinking them when few analysts cover a stock reduces that bias but cannot remove it.',
  'News sentiment is only as good as the headline feeds and their automatic tone labels.',
  'Momentum factors react to a change in the market only after it shows in prices. They cannot see it coming.',
  'A method that tested well on one stock’s history is no promise about its future, or about any other stock.',
  'This is a research tool. It is not personal investment advice.',
]

function factorsIn(family: FactorFamily): FactorKey[] {
  return (Object.keys(FACTOR_GLOSSARY) as FactorKey[]).filter((key) => FACTOR_FAMILY[key] === family)
}

function FactorRow({ id }: { id: FactorKey }) {
  const entry = FACTOR_GLOSSARY[id]
  const more: Array<[string, string | undefined]> = [
    ['Formula', entry.formula],
    ['How to read it', entry.interpretation],
    ['Where it enters the score', entry.entersScore],
    ['Limits', entry.limitations],
    ['Research', entry.references.join(' · ')],
  ]
  return (
    <li>
      <span className="meth-rows__name">{FACTOR_NAMES[id] ?? entry.label}</span>
      <div className="meth-rows__text">
        <p>{entry.short}</p>
        <details className="meth-more">
          <summary>How it is computed</summary>
          <dl>
            {more.filter(([, text]) => text).map(([label, text]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </li>
  )
}

export default function MethodologyView() {
  return (
    <>
      <Panel title="How a signal is made">
        <p className="meth-intro">
          Every company goes through the same steps, in the same order. Nothing in them is
          written for one company.
        </p>
        <ol className="meth-rows meth-steps" role="list" aria-label="How a signal is made, in order">
          {STEPS.map((step) => (
            <li key={step.title}>
              <span className="meth-rows__name">{step.title}</span>
              <p className="meth-rows__text">{step.body}</p>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="Where the data comes from">
        <p className="meth-intro">
          Five kinds of data. Each answer is kept for a short time, to stay fast and inside
          vendor limits.{' '}
          <Link href="/terminal/providers">Providers</Link> lists every vendor, and which ones
          answered recently.
        </p>
        <ul className="meth-rows" role="list">
          {SOURCES.map((s) => (
            <li key={s.name}>
              <span className="meth-rows__name">
                {s.name}
                <small>{s.kept}</small>
              </span>
              <div className="meth-rows__text">
                <p>{s.use}</p>
                <p><b>Sources:</b> {s.from}</p>
                <p><b>If one fails:</b> {s.fails}</p>
                <p><b>If data is missing:</b> {s.missing}</p>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="The factors">
        <p className="meth-intro">
          15 factors in five families, each one computed by the engine today. Open a factor to
          see its formula and the research behind it.
        </p>
        {FAMILY_ORDER.map((family) => (
          <section key={family} className="meth-family" aria-labelledby={`meth-family-${family}`}>
            <p id={`meth-family-${family}`} className="sys-label meth-family__name">{FAMILY_TITLES[family]}</p>
            <ul className="meth-rows" role="list">
              {factorsIn(family).map((key) => <FactorRow key={key} id={key} />)}
            </ul>
          </section>
        ))}
      </Panel>

      <Panel title="What makes up risk">
        <p className="meth-intro">
          Nine parts, each scored from 0 to 100 and given a weight. The weighted parts add up
          to the risk score.
        </p>
        <ul className="meth-rows" role="list">
          {RISK_PARTS.map(([name, text]) => (
            <li key={name}>
              <span className="meth-rows__name">{name}</span>
              <p className="meth-rows__text">{text}</p>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="How the method is tested">
        <p className="meth-intro">
          The engine is replayed over a company’s past prices, using only what was known on each
          date, to see whether higher scores came before higher returns. It is compared with a
          simple rule that needs no engine: buy when the past year’s return, skipping the last
          month, is positive. The Evidence tab on a company page runs this test for that company
          when you ask, and shows the result with its warnings.
        </p>
      </Panel>

      <Panel title="Questions">
        <div className="meth-qa">
          {QUESTIONS.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </Panel>

      <Panel title="What it cannot do">
        <ul className="meth-limits" role="list">
          {LIMITS.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </Panel>
    </>
  )
}
