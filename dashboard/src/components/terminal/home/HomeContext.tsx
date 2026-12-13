import { Shortcut } from '@/components/system/Shortcut'
import { Panel } from '@/components/system'

const LIVES: [string, string][] = [
  ['Market and sectors', 'market data providers, through our server'],
  ['Watchlist', 'your account, the same on every device'],
  ['Paper account', 'the broker’s paper trading account'],
  ['Ranked companies', 'a saved ranking of the companies the screener covers'],
  ['Market news', 'public news feeds'],
]

export default function HomeContext() {
  return (
    <>
      <Panel title="Where each section comes from">
        <ul className="objidx">
          {LIVES.map(([k, where]) => (
            <li className="objidx__row" key={k}>
              <span className="objidx__k">{k}</span>
              <span className="objidx__v">{where}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Keys">
        <ul className="objidx">
          {[
            [<><Shortcut k="K" /> or /</>, 'Search companies and commands'],
            ['g c', 'Reopen the last company'],
            ['?', 'Every shortcut'],
          ].map(([keys, what]) => (
            <li className="objidx__row" key={String(what)}>
              <span className="objidx__k">{what}</span>
              <kbd className="sys-kbd">{keys}</kbd>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}
