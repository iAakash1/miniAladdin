'use client'

import Link from 'next/link'

import { Panel, StateBlock, Value } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import SymbolSpark from '@/components/visual/SymbolSpark'
import { age } from '@/components/company/derive'
import { useQuotes } from '@/lib/use-quotes'
import { useResearchHistory } from '@/lib/use-research-history'
import { useWatchedSymbols, useWatchlists, useWatchlistsStatus } from '@/lib/watchlists'

const MANAGE = <Link className="sys-meta sys-meta--strong" href="/terminal/portfolio">Manage lists →</Link>

/** The names the account follows, with price, trend and last research state. */
export default function Watchlist({ limit = 10 }: { limit?: number }) {
  const lists = useWatchlists()
  const status = useWatchlistsStatus()
  const symbols = useWatchedSymbols().slice(0, limit)
  const { quotes, error, at: quotedAt } = useQuotes(symbols)
  const research = useResearchHistory()

  if (status === 'idle' || status === 'loading') {
    return <Panel title="Watchlist" actions={MANAGE}><StateBlock state="waking" title="Loading your watchlists" /></Panel>
  }
  if (status === 'error' || status === 'unauthenticated') {
    return (
      <Panel title="Watchlist" actions={MANAGE}>
        <StateBlock state="unavailable" title="Watchlists could not be loaded" detail="The server did not answer. Your lists are saved there and are safe." />
      </Panel>
    )
  }
  if (!symbols.length) {
    return (
      <Panel title="Watchlist" actions={MANAGE}>
        <p className="sys-empty">
          No companies yet. Open any company and press <kbd className="sys-kbd">Watch</kbd>. Lists are saved to your account.
        </p>
      </Panel>
    )
  }

  const names = watchedCount(lists)
  return (
    <Panel
      title="Watchlist"
      subtitle={`${lists.length} list${lists.length === 1 ? '' : 's'} · ${names} ${names === 1 ? 'company' : 'companies'}`}
      actions={MANAGE}
      flush
    >
      {error ? <p className="home-warn">Prices could not be refreshed. These are from the last good update.</p> : null}
      <div className="sys-scroll-x">
        <table className="sys-table home-wl__t">
          <thead>
            <tr>
              <th scope="col">Company</th>
              <th scope="col" className="num">Last</th>
              <th scope="col" className="num">1D</th>
              <th scope="col" className="num">1W</th>
              <th scope="col" className="home-wl__trend">3 months</th>
              <th scope="col">Last research</th>
            </tr>
          </thead>
          <tbody>
            {symbols.map((s) => {
              const q = quotes[s]
              const run = research.latest(s)
              return (
                <tr key={s}>
                  <td><CompanyIdentity symbol={s} name={run?.company_name} size="sm" href={`/company/${encodeURIComponent(s)}`} /></td>
                  <td className="num"><Value value={q?.price ?? null} kind="currency" /></td>
                  <td className="num"><Value value={q?.change_1d ?? null} kind="percent" digits={2} signed tone /></td>
                  <td className="num"><Value value={q?.change_1w ?? null} kind="percent" digits={2} signed tone /></td>
                  <td className="home-wl__trend"><SymbolSpark values={q?.closes ?? (quotedAt ? [] : undefined)} width={84} height={20} /></td>
                  {/* The signal and how old it is. The confidence behind it is
                      in the cell's title, since a bare number here had no label. */}
                  <td title={run && run.confidence !== null ? `Confidence ${run.confidence}` : undefined}>
                    {run ? (
                      <span className="home-run">
                        <SignalWord signal={plainWords(run.verdict)} />
                        <span className="home-run__t">{age(run.created_at)}</span>
                      </span>
                    ) : research.status === 'ready' ? <span className="home-dim">not researched</span>
                      /* Absence is only known once the record has been read. */
                      : research.status === 'loading' ? <span className="home-dim">reading…</span>
                        : <span className="home-dim" title="The research record could not be read">record unavailable</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function watchedCount(lists: Array<{ tickers: string[] }>): number {
  return new Set(lists.flatMap((l) => l.tickers)).size
}
