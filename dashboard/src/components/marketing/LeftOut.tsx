/**
 * What the recorded run asked for and did not get, and what it wrote and then
 * kept back. Both lists are the run's own record of itself.
 */

import Tick from '@/components/ui/Tick'

import { SINGLE_SOURCE } from './numberData'
import { recordedAnalysis as a } from './recordedRun'

const VENDOR: Record<string, string> = {
  yfinance: 'Yahoo Finance', alpha_vantage: 'Alpha Vantage', sec: 'SEC EDGAR', fred: 'FRED',
}
const vendors = (source: string | null) =>
  (source ?? '').split(',').map((v) => v.trim()).filter(Boolean).map((v) => VENDOR[v] ?? v).join(', ')

/** Plain names for what a run asks for. The run's own labels are shorter. */
const ASKED: Record<string, string> = {
  'Daily price history': 'Daily prices',
  'Company profile': 'Company details',
  'Consensus quote': 'Latest price',
  'Reported statements': 'Company accounts',
  'Series integrity': 'A second price history, to compare',
  'Ownership & short interest': 'Who owns it, and who bets against it',
  'Price targets': 'Price targets from several sources',
  'Analyst targets': 'Average analyst target',
  'Point-in-time filings': 'Filings as they were first published',
  'XBRL reported facts': 'Figures tagged in the filings',
  'News & headlines': 'News headlines',
  'Street & insider activity': 'Analyst and insider activity',
  'SPY benchmark series': 'S&P 500 prices, to compare',
}

/** Plain names for the passages the writer is asked for. */
const PASSAGE: Record<string, string> = {
  executive_summary: 'Opening summary',
  investment_thesis: 'Investment case',
  bear_case: 'Bear case',
  value_impact: 'What value adds or takes away',
  macro_reasoning: 'What the economy means for it',
  top_negative_narrative: 'Strongest story against it',
  market_outlook: 'Market outlook',
  'key_catalysts.2': 'A third thing that could help',
  'things_to_watch.0': 'One of the things to watch',
}
const passage = (key: string) => PASSAGE[key] ?? key.replace(/[_.]/g, ' ')

/** `…replaced_by_engine` records what took the summary's place, not another cut. */
export const WITHHELD = (a.ai?.validation?.droppedSections ?? []).filter((d) => !d.endsWith('.replaced_by_engine'))
export const INPUTS = a.provenance?.inputs ?? []
const ANSWERED = INPUTS.filter((i) => i.health === 'ok').length

export default function LeftOut() {
  return (
    <div className="left">
      <div className="left__col">
        <h3 className="left__title">Asked for</h3>
        <p className="left__count"><b>{ANSWERED}</b> of {INPUTS.length} answered</p>
        <ul className="left__list">
          {INPUTS.map((i) => (
            <li key={i.label} className="left__row ln" data-missing={i.health === 'ok' ? undefined : ''}>
              {i.health === 'ok' ? null : <Tick kind="missing" />}
              <span>{ASKED[i.label] ?? i.label}</span>
              <small>
                {i.health !== 'ok' ? 'No answer. Nothing was put in its place.'
                  : `${vendors(i.source)}${i.label === 'Series integrity' && SINGLE_SOURCE ? ' only' : ''}`}
              </small>
              <span className="sys-sr-only">{i.health === 'ok' ? 'answered' : 'missing'}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="left__col">
        <h3 className="left__title">Written, then kept back</h3>
        <p className="left__count"><b>{WITHHELD.length}</b> passages failed the check</p>
        <ul className="left__list">
          {WITHHELD.map((d) => (
            <li key={d} className="left__row left__row--cut">
              <span>{passage(d)}</span>
              <span className="left__bar" aria-hidden />
              <span className="sys-sr-only">withheld</span>
            </li>
          ))}
        </ul>
        <p className="left__note">
          An AI writes the explanation. A passage is kept only if it names the facts it uses and every
          number in it is one of them. These did not pass, so nobody sees them.
        </p>
      </div>
    </div>
  )
}
