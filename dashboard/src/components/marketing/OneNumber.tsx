/**
 * One number, followed down until only daily prices are left.
 *
 * Set like a page of working papers: each step on its own ruled rows, the
 * column ruled off and added up, and an auditor's mark where the answer comes
 * to what the run stored. A thin line runs from the figure in the note to the
 * prices at the bottom. It is drawn as the reader scrolls where the browser can
 * do that in CSS alone, and is simply there everywhere else.
 */

import Tick from '@/components/ui/Tick'
import { fmtSigned } from '@/lib/format'

import {
  AVERAGE, AVERAGE_AGREES, CHANGE, COUNT_SUM, DAYS, DAYS_FOR_12_MONTHS, PARTS, PRODUCT_SUM,
  SCORE, SHORT_BY, SINGLE_SOURCE, SQUASH_AGREES, SQUASHED, STORED, TIMES, WINDOW,
} from './numberData'

/** A typographic minus, and a half as a half. */
const n = (v: number, digits: number) => v.toFixed(digits).replace('-', '−')
const counts = (v: number) => (v === 0.5 ? '½' : String(v))

/** One mark per trading day; the last `window` of them are the ones that were read. */
function DayRule() {
  const step = 4
  const width = DAYS_FOR_12_MONTHS * step
  const days = (from: number, to: number, top: number) => {
    let d = ''
    for (let i = from; i < to; i++) d += `M${i * step + 0.5} ${top}V24`
    return d
  }
  return (
    <svg
      className="one__days" viewBox={`0 0 ${width} 25`} preserveAspectRatio="none"
      role="img" aria-label={`${DAYS} daily prices. The last ${WINDOW} set the change being scored; all of them set the usual size of a move.`}
    >
      <path className="one__day" d={days(SHORT_BY, DAYS_FOR_12_MONTHS - WINDOW, 10)} />
      <path className="one__day one__day--read" d={days(DAYS_FOR_12_MONTHS - WINDOW, DAYS_FOR_12_MONTHS, 1)} />
    </svg>
  )
}

export default function OneNumber() {
  return (
    <div className="one">
      <div className="one__thread" aria-hidden />

      <div className="one__step">
        <div className="one__say ln">
          <h3>The note quotes it.</h3>
          <p>Momentum is one of five groups of measurements behind the score.</p>
        </div>
        <div className="one__work">
          <p className="one__quote">
            …is driven by momentum <span className="one__figure">{STORED.toFixed(4)}</span> and quality…
          </p>
        </div>
      </div>

      <div className="one__step">
        <div className="one__say ln">
          <h3>It is an average.</h3>
          <p>Five measurements, each scored from −1 to 1. The shortest one counts half.</p>
        </div>
        <div className="one__work">
          <table className="calc">
            <thead>
              <tr>
                <th scope="col">Measurement</th>
                <th scope="col">Score</th>
                <th scope="col">Counts</th>
                <th scope="col">Score × counts</th>
              </tr>
            </thead>
            <tbody>
              {PARTS.map((p) => (
                <tr key={p.key} data-on={p.key === 'r63' ? '' : undefined}>
                  <th scope="row">{p.label}</th>
                  <td>{n(p.score, 4)}</td>
                  <td>{counts(p.counts)}</td>
                  <td>{n(p.product, 4)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="calc__sub">
                <th scope="row">Added up</th>
                <td />
                <td>{COUNT_SUM}</td>
                <td>{n(PRODUCT_SUM, 4)}</td>
              </tr>
              <tr className="calc__total">
                <th scope="row">
                  {n(PRODUCT_SUM, 4)} ÷ {COUNT_SUM}
                  {AVERAGE_AGREES ? <span className="calc__mark"><Tick kind="added" /> the same as the run stored</span> : null}
                </th>
                <td />
                <td />
                <td>{n(AVERAGE, 4)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="one__step">
        <div className="one__say ln">
          <h3>Take the first score.</h3>
          <p>A price change is compared with how much this share usually moves.</p>
        </div>
        <div className="one__work">
          <dl className="one__sum">
            <div>
              <dt>Change over {WINDOW} trading days</dt>
              <dd>{fmtSigned(CHANGE * 100, 2)}%</dd>
            </div>
            <div>
              <dt>Compared with a usual {WINDOW}-day move</dt>
              <dd>{TIMES.toFixed(3)}×</dd>
            </div>
            <div className="one__sum-total">
              <dt>
                Put on a scale from −1 to 1 <small>tanh({TIMES.toFixed(3)} ÷ 2)</small>
                {SQUASH_AGREES ? <span className="calc__mark"><Tick /> stored as {SCORE.toFixed(4)}</span> : null}
              </dt>
              <dd>{SQUASHED.toFixed(3)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="one__step">
        <div className="one__say ln">
          <h3>Below that, only prices.</h3>
          <p>{DAYS} daily prices from Yahoo Finance, one mark each. The last {WINDOW} set the change being scored, and all of them set how big a move is usual.</p>
        </div>
        <div className="one__work">
          <DayRule />
          <ul className="one__notes">
            <li>
              <Tick kind="missing" />
              <span><b>12-month momentum was left out.</b> It needs {DAYS_FOR_12_MONTHS} prices and this run had {DAYS}. It was not guessed, and it does not count as zero.</span>
            </li>
            {SINGLE_SOURCE ? (
              <li>
                <Tick kind="missing" />
                <span><b>One source only.</b> No second source returned a price history, so there was nothing to check this one against. The run says so.</span>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
    </div>
  )
}
