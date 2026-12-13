'use client'

/**
 * Workspace — the room you work in, not a list of links.
 *
 * The previous version was a table of session titles above four navigation
 * tiles. It answered "what investigations exist?" and nothing else, which is
 * why it read as a placeholder: the page carried no evidence that any work
 * had happened, so there was no reason to return to it.
 *
 * Rebuilt around a different premise — **an investigation is a body of work,
 * and the page should show the work.** Each session already stores pinned
 * entities, collections, snapshots, notes and an activity log; none of it was
 * ever surfaced. Every card now renders that substance, so the page answers
 * the question a researcher actually has on returning: *what was I doing, how
 * far did I get, and where do I pick it up?*
 *
 * Three things carry the redesign:
 *
 * **A continue rail.** The most recent investigation gets a full-width resume
 * card with its own state summary. Coming back to research is the dominant
 * action, and it deserves more than being row one of a table.
 *
 * **Substance on every card.** Pins, notes, snapshots and the last action,
 * read straight from the session's stored workspace state. A card with
 * nothing in it says so plainly rather than rendering empty chrome.
 *
 * **Search that shows matches in context.** The old version listed matching
 * note IDs. This shows the matched line with the query highlighted, because
 * finding a note you half-remember is the whole reason to search notes.
 */

import CompanyMark from '@/components/ui/CompanyMark'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Panel, StateBlock } from '@/components/system'
import { TableSkeleton, Toolbar, ToolbarGroup, ToolbarSpacer } from '@/components/system/composition'
import ConfirmButton from '@/components/ui/ConfirmButton'
import { StatusPill } from '@/components/ui/DataMarks'
import { timeAgo } from '@/lib/format'
import {
  createSession,
  deleteSession,
  listSessions,
  openSession,
  searchSessions,
  type ResearchSession,
  type SessionNote,
  type SessionSummary,
} from '@/lib/sessions'

/* ── session substance ────────────────────────────────────────────────────── */

/**
 * An investigation's contents, kept *typed*.
 *
 * The previous version reduced everything to four counts, which made a note
 * and a company indistinguishable — the exact flattening that made the old
 * graph meaningless. A note is prose, a company is an entity, a snapshot is
 * a saved state, and each is rendered as what it is.
 */
interface Substance {
  entities: string[]
  notes: SessionNote[]
  snapshots: Array<{ id: string; label: string; at: string }>
  collections: Array<{ name: string; entity_ids: string[] }>
  activity: Array<{ at: string; action: string; detail: string }>
  thesis: string | null
}

function readSubstance(session: ResearchSession): Substance {
  const state = session.workspace_state
  return {
    entities: state?.symbols ?? [],
    notes: session.notes ?? [],
    snapshots: state?.snapshots ?? [],
    collections: state?.collections ?? [],
    activity: state?.activity ?? [],
    // The first pinned note: the thing the researcher chose to keep at the
    // top of their own investigation. Shown as what it is, a pinned note.
    thesis: (session.notes ?? []).find((n) => n.pinned)?.body ?? null,
  }
}

const EMPTY: Substance = {
  entities: [], notes: [], snapshots: [], collections: [], activity: [], thesis: null,
}

function isEmpty(s: Substance) {
  return s.entities.length + s.notes.length + s.snapshots.length + s.collections.length === 0
}

/**
 * How far along an investigation is, from what it actually contains.
 *
 * Not a stored field and not a guess: an investigation with nothing in it is
 * empty, one with entities but nothing written is a scan, and one carrying
 * notes or snapshots is work in progress. The three states are exactly the
 * three shapes the substance can take, so this reports the record rather
 * than scoring it.
 */
function stage(s: Substance | null): { tone: 'muted' | 'accent' | 'pos'; label: string } {
  // Contents that were not read (still loading, past the cards that are
  // hydrated, or the read failed) are not contents that are absent.
  if (s === null) return { tone: 'muted', label: 'Not loaded' }
  if (isEmpty(s)) return { tone: 'muted', label: 'Empty' }
  if (s.notes.length || s.snapshots.length) return { tone: 'pos', label: 'In progress' }
  return { tone: 'accent', label: 'Scoped' }
}

/** What an investigation holds, as words: "2 notes · 1 snapshot". */
function countWords(substance: Substance): string {
  const entries = [
    ['company', 'companies', substance.entities.length],
    ['note', 'notes', substance.notes.length],
    ['snapshot', 'snapshots', substance.snapshots.length],
    ['collection', 'collections', substance.collections.length],
  ] as const
  return entries
    .filter(([, , n]) => n > 0)
    .map(([one, many, n]) => `${n} ${n === 1 ? one : many}`)
    .join(' · ')
}

function Counts({ substance }: { substance: Substance }) {
  const words = countWords(substance)
  return words ? <p className="sys-meta" style={{ margin: 0 }}>{words}</p> : null
}

/** A long cell is clipped to one line; its full text is the cell's title. */
const CLIP = { maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

function Symbols({ symbols }: { symbols: string[] }) {
  if (!symbols.length) return null
  return (
    <span className="ws-symbols">
      {symbols.slice(0, 6).map((s) => (
        <span key={s} className="ws-symbols__item">
          <CompanyMark ticker={s} size={14} />
          {s}
        </span>
      ))}
      {symbols.length > 6 && <span className="ws-symbols__more">+{symbols.length - 6}</span>}
    </span>
  )
}

/* ── typed object rendering ───────────────────────────────────────────────── */

/**
 * A note looks like prose. A company looks like an entity. A snapshot looks
 * like a saved state. Rendering all three as identical cards is what made
 * the old workspace read as "arbitrary objects in a graph".
 */
function ThesisBlock({ thesis }: { thesis: string }) {
  return (
    <div className="ws-thesis">
      <span className="ws-thesis__tag">Pinned note</span>
      <p className="ws-thesis__body">{thesis}</p>
    </div>
  )
}

function NoteList({ notes }: { notes: SessionNote[] }) {
  if (!notes.length) return null
  return (
    <ul className="ws-notes">
      {notes.slice(0, 3).map((note) => (
        <li key={note.id} className="ws-note">
          {note.pinned && <span className="ws-note__pin" role="img" aria-label="Pinned">◆</span>}
          <span className="ws-note__body">{note.body.slice(0, 120)}</span>
          {note.refs.length > 0 && (
            <span className="ws-note__refs">
              {note.refs.slice(0, 3).map((r) => r.label ?? r.id).join(' · ')}
            </span>
          )}
        </li>
      ))}
      {notes.length > 3 && <li className="ws-note ws-note--more">+{notes.length - 3} more</li>}
    </ul>
  )
}

function ActivityTrail({ activity }: { activity: Substance['activity'] }) {
  if (!activity.length) return null
  return (
    <ol className="ws-trail">
      {activity.slice(-4).reverse().map((event, index) => (
        <li key={`${event.at}-${index}`} className="ws-trail__item">
          <span className="ws-trail__action">{event.action}</span>
          <span className="ws-trail__detail">{event.detail}</span>
          <span className="ws-trail__when">{timeAgo(event.at)}</span>
        </li>
      ))}
    </ol>
  )
}

/* ── search with context ──────────────────────────────────────────────────── */

/** Shows the matched line with the term marked, rather than the fact that a
 *  match exists — you search notes to find the one you half-remember. */
function Excerpt({ body, term }: { body: string; term: string }) {
  const index = body.toLowerCase().indexOf(term.toLowerCase())
  if (index === -1) return <>{body.slice(0, 140)}</>
  const start = Math.max(0, index - 45)
  return (
    <>
      {start > 0 && '…'}
      {body.slice(start, index)}
      <mark className="ws-mark">{body.slice(index, index + term.length)}</mark>
      {body.slice(index + term.length, index + term.length + 70)}
      {body.length > index + term.length + 70 && '…'}
    </>
  )
}

/* ── view ─────────────────────────────────────────────────────────────────── */

export default function SessionsView() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null)
  /* `null` is a session whose contents could not be read; a missing key is one
     that was not asked for. Neither is an empty investigation. */
  const [detail, setDetail] = useState<Record<string, Substance | null>>({})
  const [failed, setFailed] = useState(false)
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ sessions: SessionSummary[]; notes: SessionNote[] } | null>(null)
  // A search that failed is its own state. It used to leave `hits` null, which
  // the screen reads as "still searching", so a failure looked like an endless wait.
  const [searchFailed, setSearchFailed] = useState(false)

  const refresh = useCallback(() => {
    listSessions()
      .then(async (list) => {
        setSessions(list)
        setFailed(false)
        // Hydrate substance for the cards actually on screen. Sessions are
        // few and the payloads small; loading them is what turns a list of
        // titles into evidence that work happened.
        const loaded = await Promise.all(
          list.slice(0, 12).map(async (s) => {
            const full = await openSession(s.id).catch(() => null)
            return [s.id, full ? readSubstance(full) : null] as const
          }),
        )
        setDetail(Object.fromEntries(loaded))
      })
      .catch(() => setFailed(true))
  }, [])

  useEffect(() => { refresh() }, [refresh])

  useEffect(() => {
    const term = query.trim()
    if (!term) return
    // `alive` is what keeps answers in order: type "ab", then "abc", and the
    // reply for "ab" may land after the reply for "abc". Without the guard it
    // overwrote the newer one, and the list showed matches for words the box no
    // longer held.
    let alive = true
    const timer = setTimeout(() => {
      setSearchFailed(false)
      searchSessions(term)
        .then((found) => { if (alive) setHits(found) })
        .catch(() => { if (alive) { setHits(null); setSearchFailed(true) } })
    }, 250)
    return () => { alive = false; clearTimeout(timer) }
  }, [query])

  const searching = query.trim().length > 0
  const [resume, ...rest] = sessions ?? []
  const resumeRead = resume ? detail[resume.id] ?? null : null
  const resumeSubstance = resumeRead ?? EMPTY

  const start = async () => {
    const created = await createSession(title.trim() || 'New investigation')
    if (created) { setTitle(''); refresh() }
  }

  const matchCount = useMemo(
    () => (hits ? hits.sessions.length + hits.notes.length : 0),
    [hits],
  )

  // Search looks through what you wrote, so it is offered once there is
  // something to search, or while a search is still in the box.
  const showSearch = searching || Boolean(sessions && sessions.length > 0)
  const graphHref = (id: string) => `/terminal/graph?session=${id}`

  return (
    <>
      <Toolbar>
        <ToolbarGroup>
          <label htmlFor="new-session" className="visually-hidden">New investigation title</label>
          <input id="new-session" className="sys-input" style={{ width: 260 }} value={title}
                 placeholder="Name a new investigation…"
                 onChange={(e) => setTitle(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter') void start() }} />
          <button type="button" className="sys-btn sys-btn--primary" onClick={() => void start()}>
            Start
          </button>
        </ToolbarGroup>
        {showSearch && (
          <>
            <ToolbarSpacer />
            <ToolbarGroup>
              <label htmlFor="session-search" className="visually-hidden">Search investigations and notes</label>
              <input id="session-search" className="sys-input" style={{ width: 260 }} type="search" value={query}
                     placeholder="Search everything you have written…"
                     onChange={(e) => setQuery(e.target.value)} />
              {query && (
                <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" aria-label="Clear search"
                        onClick={() => setQuery('')}>
                  Clear
                </button>
              )}
            </ToolbarGroup>
          </>
        )}
      </Toolbar>

      {searching && (
        <Panel
          title="Search results"
          subtitle={searchFailed ? 'Search unavailable'
            : hits ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : 'Searching…'}
          flush={Boolean(hits && matchCount > 0 && !searchFailed)}
        >
          {searchFailed ? (
            <p className="sys-empty" role="status">
              Search is not working right now. Your investigations are unaffected: clear the box to see them again.
            </p>
          ) : !hits ? (
            <p className="sys-empty" role="status">Searching…</p>
          ) : matchCount === 0 ? (
            <p className="sys-empty">
              Nothing matches “{query.trim()}”. Notes are searched in full, so try a word you
              know you wrote.
            </p>
          ) : (
            <div className="sys-scroll-x">
              <table className="sys-table">
                <caption className="visually-hidden">Search results</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 120 }}>Kind</th>
                    <th scope="col">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {hits.notes.map((note) => (
                    <tr key={note.id}>
                      <td className="sys-meta">Note</td>
                      <td style={CLIP} title={note.body}>
                        <Link href={graphHref(note.session_id)} className="ws-link">
                          <Excerpt body={note.body} term={query.trim()} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {hits.sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="sys-meta">Investigation</td>
                      <td style={CLIP} title={s.title}>
                        <Link href={graphHref(s.id)} className="ws-link">{s.title}</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {!searching && (
        failed ? (
          <StateBlock
            state="unavailable"
            title="Your investigations could not be loaded"
            detail="They are safe on the server. Try again in a moment."
          >
            <div>
              <button type="button" className="sys-btn" onClick={refresh}>Try again</button>
            </div>
          </StateBlock>
        ) : sessions === null ? (
          <Panel title="Investigations">
            <TableSkeleton rows={3} columns={4} />
          </Panel>
        ) : sessions.length === 0 ? (
          <Panel title="Investigations">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--d-2)' }}>
              <p className="sys-empty">
                No investigations yet. Name one above, or open the knowledge graph and choose
                “Start investigation”. Every company you pin, every snapshot you take and every
                note you write is then kept here.
              </p>
              <Link href="/terminal/graph" className="sys-btn">
                Open the graph
              </Link>
            </div>
          </Panel>
        ) : (
          <>
            {/* Continue where you left off: the most recent investigation,
                with what it holds. */}
            <Panel
              title="Most recent"
              subtitle={`Last opened ${timeAgo(resume.last_opened_at)}`}
              actions={
                <>
                  <StatusPill {...stage(resumeRead)} />
                  <Link href={graphHref(resume.id)} className="sys-meta sys-meta--strong">
                    Continue where you left off →
                  </Link>
                </>
              }
            >
              <div className="ws-resume">
                <Link href={graphHref(resume.id)} className="ws-resume__title">{resume.title}</Link>
                {resume.description && <p className="sys-empty">{resume.description}</p>}
                {resumeSubstance.thesis && <ThesisBlock thesis={resumeSubstance.thesis} />}
                <Symbols symbols={resumeSubstance.entities} />
                <NoteList notes={resumeSubstance.notes} />
                <Counts substance={resumeSubstance} />
                <ActivityTrail activity={resumeSubstance.activity} />
              </div>
            </Panel>

            {rest.length > 0 && (
              <Panel title="Other investigations" subtitle={`${rest.length}`} flush>
                <div className="sys-scroll-x">
                  <table className="sys-table">
                    <caption className="visually-hidden">Other investigations</caption>
                    <thead>
                      <tr>
                        <th scope="col">Investigation</th>
                        <th scope="col">Companies</th>
                        <th scope="col">Contents</th>
                        <th scope="col">Stage</th>
                        <th scope="col">Last opened</th>
                        <th scope="col"><span className="visually-hidden">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rest.map((s) => {
                        const read = detail[s.id] ?? null
                        const substance = read ?? EMPTY
                        const about = [s.description, s.tags.join(' · ')].filter(Boolean).join(' · ')
                        return (
                          <tr key={s.id}>
                            <td style={CLIP} title={about || s.title}>
                              <Link href={graphHref(s.id)} className="ws-link">{s.title}</Link>
                              {s.tags.length ? <span className="sys-meta">{` · ${s.tags.join(' · ')}`}</span> : null}
                            </td>
                            <td className="sys-meta">
                              {substance.entities.length
                                ? `${substance.entities.slice(0, 4).join(', ')}${substance.entities.length > 4 ? ` +${substance.entities.length - 4}` : ''}`
                                : '—'}
                            </td>
                            <td className="sys-meta">
                              {read === null
                                ? 'Contents not loaded. Open it to read them.'
                                : isEmpty(substance)
                                  ? 'Nothing saved yet. Open it to begin.'
                                  : countWords(substance)}
                            </td>
                            <td><StatusPill {...stage(read)} /></td>
                            <td className="sys-meta" style={{ whiteSpace: 'nowrap' }}>{timeAgo(s.last_opened_at)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <ConfirmButton
                                className="sys-btn sys-btn--ghost sys-btn--xs"
                                description={`Delete investigation ${s.title}`}
                                confirmLabel="Delete?"
                                onConfirm={() => deleteSession(s.id)}
                                onDone={refresh}
                              >
                                Delete
                              </ConfirmButton>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
          </>
        )
      )}
    </>
  )
}
