import { Panel } from './index'
import { STATE_LABEL, STATE_ORDER, STATE_TITLE } from './state-meaning'

/**
 * The visible key to the research states: the same words the chips carry, for
 * a reader on a touch screen or a keyboard who cannot hover. Linked from the
 * footer of every workspace (`/terminal/handbook#states`) so it is one tap or
 * one Tab away from any chip, and compact: a word and a sentence per state.
 */
export default function StateKey() {
  return (
    <div id="states">
      <Panel title="Key to states">
        <dl className="state-key__list">
          {STATE_ORDER.map((state) => (
            <div key={state} className="state-key__row">
              <dt><span className="sys-status" data-state={state}>{STATE_LABEL[state]}</span></dt>
              <dd>{STATE_TITLE[state]}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  )
}
