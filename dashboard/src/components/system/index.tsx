/**
 * OmniSignal design system — React primitives.
 *
 * Every workspace composes from these. The rule they enforce together is the
 * one the audits kept proving matters: a number is never shown without its
 * unit, its status and a way to ask where it came from.
 *
 * `Value` is the centre of it. It refuses to render a bare number.
 */
'use client'

import { fmtSigned } from '@/lib/format'
import { useId, type ReactNode } from 'react'

import { useMetrics, type MetricRef } from './MetricContext'
import { STATE_LABEL, STATE_TITLE, plainWords, stateMeaningId, type ResearchState } from './state-meaning'
import { format, type Kind } from '@/lib/quantity'

/* ── research state ───────────────────────────────────────────────────────
   The product's vocabulary for trust. Deliberately separate from sign: one
   says where a number came from, the other says whether it is good news. */

export type Tone = 'pass' | 'fail' | 'warn' | 'info' | 'muted'

export type { ResearchState }

/**
 * A provenance state: a dot and a word.
 *
 * What the state *means* used to live only in `title`, which a touch screen
 * cannot show, a keyboard cannot reach, and a screen reader announces
 * unreliably - so "stale" and "blocked" were explained to the one input method
 * least likely to need it. The meaning now travels with the chip as an
 * accessible description: the generic definitions are one hidden block for the
 * whole page (`StateMeanings`, mounted once in the root layout) that every chip
 * points at, so nothing is repeated per chip; a caller-supplied explanation is
 * hidden inside its own chip. `title` stays as the mouse convenience, and the
 * handbook carries the visible key to the vocabulary (`StateKey`).
 *
 * The generic meaning describes the state's own word. A chip that carries a
 * different word ("Not an operator" drawn as blocked) points at nothing unless
 * its caller explains it, because "a research constraint prevents this" would
 * describe something else.
 */
export function Status({ state, label, title }: { state: ResearchState; label?: string; title?: string }) {
  const own = useId()
  const word = label === undefined ? STATE_LABEL[state] : plainWords(label)
  const generic = !title && word.trim().toLowerCase() === STATE_LABEL[state].toLowerCase()
  return (
    <span
      className="sys-status"
      data-state={state}
      title={title ?? (generic ? STATE_TITLE[state] : undefined)}
      aria-describedby={title ? own : generic ? stateMeaningId(state) : undefined}
    >
      {word}
      {title ? <span id={own} hidden>{title}</span> : null}
    </span>
  )
}

/** Text a chip can re-case: a string, or a run of strings and numbers. */
function chipText(children: ReactNode): string | null {
  if (typeof children === 'string') return children
  if (Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number')) {
    return children.join('')
  }
  return null
}

/**
 * A short conclusion or classification: "High risk", "3 of 8 gates",
 * "Simulation". Drawn like `Status`, a small mark and a plain word, in one of
 * five tones. It is not a provenance state: a number's origin is `Status`;
 * what the number concludes is `Badge`. Text in capitals or code form is put
 * into sentence case (see plainWords); `literal` keeps it exactly as written.
 */
export function Badge({
  tone = 'muted', title, large, literal, children,
}: {
  tone?: Tone
  title?: string
  /** The one hero chip on a page, e.g. the market regime. */
  large?: boolean
  /** Keep the text exactly as written: ids, source names, a person's own words. */
  literal?: boolean
  children: ReactNode
}) {
  const own = useId()
  const text = literal ? null : chipText(children)
  // Same rule as Status: an explanation that exists only as a hover title is
  // not an explanation for a touch screen, a keyboard or a screen reader.
  return (
    <span className={`sys-badge${large ? ' sys-badge--lg' : ''}`} data-tone={tone} title={title} aria-describedby={title ? own : undefined}>
      {text === null ? children : plainWords(text)}
      {title ? <span id={own} hidden>{title}</span> : null}
    </span>
  )
}

/* ── value ────────────────────────────────────────────────────────────────
   The single way a number reaches the screen. */

export interface ValueProps {
  value: number | string | null | undefined
  /**
   * What kind of quantity this is. Decides precision, sign handling, unit and
   * whether the sign carries meaning — so an information coefficient looks the
   * same on every screen instead of carrying three decimals here and five
   * there, which implies a precision the estimate does not have.
   */
  kind?: Kind
  /** Rendered small after the number. Overrides the kind's own unit. */
  unit?: string
  /** Overrides the kind's precision. For a headline figure, not an opt-out. */
  digits?: number
  /** Prefix a + on positives. For figures where direction is the point. */
  signed?: boolean
  /** Colour by sign. Off by default: most numbers are not good or bad. */
  tone?: boolean
  /** Shown on hover — method, frequency, period, source. */
  title?: string
  /** Handbook key. Makes the figure inspectable. */
  measure?: string
  /** Full reference, when the caller knows more than the handbook does. */
  inspect?: MetricRef
}

export function Value({
  value, kind, unit, digits, signed, tone, title, measure, inspect,
}: ValueProps) {
  const metrics = useMetrics()

  // One formatter for every figure in the product. A component that reaches
  // for toFixed is a component that will disagree with its neighbour.
  // A figure that does not say what kind it is gets no sign and no colour
  // unless the caller asks: a "+" or a green on a count, a share or a size
  // claims a direction the figure does not have.
  const q = format(value, kind ?? 'ratio', {
    digits,
    signed: signed ?? (kind ? undefined : false),
    unit,
    tone: tone ?? (kind ? undefined : false),
  })

  if (q.absent) {
    // An em dash, never a zero. The audits found three places where invalid
    // mathematics rendered as 0.0 and read as a real measurement.
    return <span className="sys-num sys-null" title={title ?? 'no value'}>—</span>
  }

  const numeric = typeof value === 'number'
  // A figure that rounds to zero is shown unsigned, so it is not coloured
  // either: a green 0.000 would claim a direction the figure does not show.
  const rounded = /^[-+]?0(\.0+)?$/.test(q.text)
  const cls = q.tone && numeric && !rounded
    ? value > 0 ? 'sys-pos' : value < 0 ? 'sys-neg' : ''
    : ''

  const body = (
    <>
      {q.text}
      {/* A percent or a multiple belongs to its figure; a word unit stands apart. */}
      {q.unit ? <span className="u sys-unit" data-hug={q.unit === '%' || q.unit === '×' ? '' : undefined}>{q.unit}</span> : null}
    </>
  )

  // A figure that declares what it is becomes a control: the definition, the
  // method, the unit and what would make it wrong are one click away, and the
  // hover carries the one-line purpose so the common case needs no click.
  if (measure || inspect) {
    const ref: MetricRef = inspect ?? { measure, label: title ?? measure ?? 'value', display: q.text, unit: q.unit }
    const purpose = metrics.summary(ref.measure)
    return (
      <button
        type="button"
        className={`sys-num sys-num--live ${cls}`}
        title={purpose ? `${purpose}\n\nClick for method, source and failure conditions.` : title}
        onClick={(e) => { e.stopPropagation(); metrics.inspect({ ...ref, display: q.text, unit: q.unit ?? ref.unit }) }}
      >
        {body}
      </button>
    )
  }

  return <span className={`sys-num ${cls}`} title={title}>{body}</span>
}

/**
 * Anything on screen, made answerable.
 *
 * `Value` can already open the inspector, but only for figures it renders
 * itself and only where the engine defines a handbook measure. Many numbers
 * here are neither — a headcount merged from three vendors, a market
 * capitalisation, a filing date — and those are exactly the ones where "where
 * did this come from" is worth asking.
 *
 * So this wraps any node and gives it the same interaction: the same drawer,
 * the same sections, the same order. One provenance interaction for the whole
 * product rather than a bespoke metadata popover per surface, which is how a
 * terminal ends up with four different answers to one question.
 */
export function Inspectable({
  refValue, children,
}: { refValue: MetricRef; children: ReactNode }) {
  const metrics = useMetrics()
  const disputed = Boolean(refValue.conflict?.observations?.length)
  return (
    <button
      type="button"
      className={`sys-inspectable${disputed ? ' sys-inspectable--disputed' : ''}`}
      onClick={(e) => { e.stopPropagation(); metrics.inspect(refValue) }}
      title={disputed
        ? 'Vendors disagree about this figure — open to see their observations'
        : 'Where this came from'}
    >
      {children}
      {/* Marked on the surface, not only inside the drawer: a reader who never
          clicks still needs to know the number is contested. */}
      {disputed ? <span className="sys-inspectable__flag" aria-hidden>±</span> : null}
    </button>
  )
}

/* ── panel ────────────────────────────────────────────────────────────── */

export interface PanelProvenance {
  /** Where the panel's numbers came from. Rendered in the footer. */
  source?: string | null
  /** The date the data describes. */
  asOf?: string | null
  /** When it was fetched. Different from asOf, and the difference matters. */
  retrievedAt?: string | null
}

export function Panel({
  title, subtitle, actions, state, badge, badgeTone = 'muted',
  children, flush = false, seam = false, source, asOf, retrievedAt,
}: PanelProvenance & {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** Research state. Drives the hairline along the panel's top edge. */
  state?: ResearchState
  /** Continue from the rule directly above instead of starting a new edge.
   *  For a panel that is part of the object above it, not the next one down. */
  seam?: boolean
  /** Free text for a verdict a research state cannot express — "NOT SELECTED",
   *  "3 OF 8 GATES". Sits beside the state rather than replacing it. */
  badge?: string
  badgeTone?: Tone
  children: ReactNode
  flush?: boolean
}) {
  // A panel that names its source in a footer answers "where did this come
  // from" without the reader leaving it, which is the cheapest provenance
  // there is and the reason it is on the panel rather than in a drawer.
  const hasFooter = Boolean(source || asOf || retrievedAt)
  return (
    <section className={`sys-panel${seam ? ' sys-panel--seam' : ''}`} data-state={state}>
      <header className="sys-panel-head">
        <div className="sys-panel-head__title">
          <h2 className="sys-panel-title">{title}</h2>
          {subtitle ? <span className="sys-panel-sub">{subtitle}</span> : null}
        </div>
        <div className="sys-panel-head__end">
          {badge ? <Badge tone={badgeTone}>{badge}</Badge> : null}
          {/* The expected case says nothing; only a state that changes how
              the panel should be read is shown. Recorded is the expected case
              of the research pages, where every panel reads a stored artifact,
              and a chip saying so on each one is the same word down the page. */}
          {state && state !== 'live' && state !== 'waking' && state !== 'recorded' ? <Status state={state} /> : null}
          {actions}
        </div>
      </header>
      <div className={`sys-panel-body${flush ? ' sys-panel-body--flush' : ''}`}>{children}</div>
      {hasFooter ? (
        <footer className="sys-panel-foot">
          {source ? <span>source <b>{source}</b></span> : null}
          {asOf ? <span>as of <b>{asOf}</b></span> : null}
          {retrievedAt ? <span>retrieved <b>{retrievedAt}</b></span> : null}
        </footer>
      ) : null}
    </section>
  )
}

/** The standard workspace grid. Replaces per-page inline grid styles. */
export function Grid({
  children, variant,
}: {
  children: ReactNode
  variant?: 'wide' | 'halves'
}) {
  return (
    <div className={`sys-grid${variant ? ` sys-grid--${variant}` : ''}`}>{children}</div>
  )
}

/* ── metric strip ───────────────────────────────────────────────────────
   The replacement for a grid of cards. */

export interface StripMetric {
  label: string
  value: number | string | null | undefined
  /** Quantity kind. Decides precision and unit; see lib/quantity. */
  kind?: Kind
  unit?: string
  digits?: number
  signed?: boolean
  tone?: boolean
  title?: string
  /** Handbook key. Renders the badge that opens how this number is computed. */
  method?: string
  /** One quiet line under the figure: what it is out of, or what it counts. */
  sub?: string
}

/** `spaced` sets the strip a gap below whatever comes before it in the panel,
    so a caller never wraps it in a box for its margin, which would keep it
    from reaching the panel's edges. */
export function Strip({ metrics, spaced }: { metrics: StripMetric[]; spaced?: boolean }) {
  // An empty strip would still draw its border, as a sliver of a box.
  if (!metrics.length) return null
  return (
    <div className={spaced ? 'sys-strip sys-strip--spaced' : 'sys-strip'}>
      {metrics.map((m) => (
        <div className="sys-strip-item" key={m.label}>
          <span className="k" title={m.label}>{m.label}</span>
          {/* The full value on hover, since a long text value is clipped to
              keep it out of the cell beside it. */}
          <span className="v" title={typeof m.value === 'string' ? m.value : undefined}>
            <Value
              value={m.value} kind={m.kind} unit={m.unit} digits={m.digits}
              signed={m.signed} tone={m.tone} title={m.title}
              measure={m.method}
              inspect={m.method ? { measure: m.method, label: m.label, display: '', unit: m.unit, note: m.title } : undefined}
            />
            {/* The badge that turns a figure into something you can ask about.
                Hidden until the strip is hovered, so a row of metrics reads as
                figures rather than as a row of controls. */}
            {m.method ? (
              <a
                className="sys-method"
                href={`/terminal/handbook?measure=${encodeURIComponent(m.method)}`}
                title={`How ${m.label} is computed, and what makes it fail`}
                aria-label={`Methodology for ${m.label}`}
              >
                ƒ
              </a>
            ) : null}
          </span>
          {m.sub ? <span className="sub">{m.sub}</span> : null}
        </div>
      ))}
    </div>
  )
}

/* ── state block ────────────────────────────────────────────────────────
   Empty, error and data-gated states. §29 and §30: never "coming soon",
   never a silent zero. A gated capability says what it needs. */

/**
 * A section that has nothing in it yet, stated as a line.
 *
 * A bordered rectangle containing an apology is the most expensive way a
 * product can say "nothing here". It costs a card's worth of space, it draws
 * the eye first because it is a box, and it makes a new reader's first screen
 * look broken rather than empty.
 *
 * Absence is information and belongs in the hierarchy at the weight it
 * deserves: the section keeps its name, because the name says what would be
 * here, and one sentence says why it is not and what fills it.
 *
 * StateBlock is still right where absence is an event — a provider refused, a
 * request failed. This is for absence that is simply the starting condition.
 */
export function EmptyLine({
  label, children,
}: { label: string; children: ReactNode }) {
  return (
    <section className="emptyline">
      <h2 className="emptyline__k">{label}</h2>
      <p className="emptyline__v">{children}</p>
    </section>
  )
}

export function StateBlock({
  state, title, detail, requires, coverage, children,
}: {
  state: ResearchState
  title: string
  detail?: string
  /** For a data-gated capability: exactly what is missing. */
  requires?: string[]
  /** What the current data actually covers. */
  coverage?: string
  /** Further explanation. A blocked state usually needs more than one line. */
  children?: ReactNode
}) {
  // Loading is one quiet line over the shape of what is coming.
  if (state === 'waking') {
    return (
      <div className="sys-loading" role="status" aria-live="polite">
        <span className="sys-loading__line">{title}</span>
        <span className="sys-skeleton" style={{ height: 8, width: '64%' }} />
        <span className="sys-skeleton" style={{ height: 8, width: '41%' }} />
      </div>
    )
  }
  return (
    <div className="sys-state" data-state={state}>
      <div className="sys-state__head">
        <Status state={state} />
        <span className="sys-state__title">{title}</span>
      </div>
      {detail ? <p className="sys-state__detail">{detail}</p> : null}
      {requires?.length ? (
        <div className="sys-state__block">
          <div className="sys-label">Required</div>
          <ul>{requires.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      ) : null}
      {coverage ? (
        <div className="sys-state__block">
          <div className="sys-label">Current coverage</div>
          <div className="sys-meta">{coverage}</div>
        </div>
      ) : null}
      {children ? <div className="sys-state__block">{children}</div> : null}
      {requires?.length ? (
        <p className="sys-state__foot">No synthetic values are shown in place of the missing data.</p>
      ) : null}
    </div>
  )
}

/* ── table ──────────────────────────────────────────────────────────────── */

export interface Column<T> {
  key: string
  header: string
  /** Unit qualifier shown under the header, e.g. "bps", "ann.", "21d". */
  unit?: string
  numeric?: boolean
  width?: string
  render: (row: T) => ReactNode
}

export function Table<T>({
  columns, rows, rowKey, density = 'normal', onSelect, selectedKey, empty,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  density?: 'compact' | 'normal' | 'relaxed'
  onSelect?: (row: T) => void
  selectedKey?: string
  empty?: ReactNode
}) {
  if (!rows.length) {
    return <>{empty ?? <StateBlock state="unavailable" title="No rows" />}</>
  }
  const cls = `sys-table${density === 'compact' ? ' sys-table--compact' : density === 'relaxed' ? ' sys-table--relaxed' : ''}`
  return (
    <div className="sys-scroll-x">
      <table className={cls}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? 'num' : undefined} style={c.width ? { width: c.width } : undefined} scope="col">
                {c.header}
                {c.unit ? <span className="unit">{c.unit}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row)
            return (
              <tr
                key={key}
                data-selected={selectedKey === key}
                onClick={onSelect ? () => onSelect(row) : undefined}
                onKeyDown={onSelect ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(row) } } : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-current={onSelect && selectedKey === key ? 'true' : undefined}
                style={onSelect ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={c.numeric ? 'num' : undefined}>{c.render(row)}</td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* ── provenance ─────────────────────────────────────────────────────────
   §24 of the product brief: every important number answers where it came
   from. Rendered as a chain because that is what it is. */

export interface ProvenanceStep {
  label: string
  value: string
  href?: string
}

export function Provenance({ steps }: { steps: ProvenanceStep[] }) {
  if (!steps.length) return null
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {steps.map((s, i) => (
        <li
          key={s.label}
          style={{
            display: 'grid',
            gridTemplateColumns: '14px 1fr',
            gap: 'var(--d-2)',
            paddingBottom: i === steps.length - 1 ? 0 : 'var(--d-2)',
          }}
        >
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
            <span style={{ width: 5, height: 5, background: 'var(--ink-faint)', marginTop: 4, flex: 'none' }} />
            {i < steps.length - 1 ? (
              <span style={{ position: 'absolute', top: 12, bottom: -4, width: 1, background: 'var(--rule)' }} />
            ) : null}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="sys-label">{s.label}</div>
            <div className="sys-meta" style={{ color: 'var(--ink)', wordBreak: 'break-word' }}>
              {s.href ? <a href={s.href} style={{ color: 'inherit' }}>{s.value}</a> : s.value}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

/* ── section ────────────────────────────────────────────────────────────── */

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sys-section">
      <div className="sys-label">{title}</div>
      {children}
    </div>
  )
}

/* ── metric ─────────────────────────────────────────────────────────────
   One figure with its method stated beneath it, for the places where a single
   number carries a whole argument — a verdict, a gate outcome, a headline
   statistic. A methodology the reader has to hunt for is one they will not
   read.

   The strip's hover badge is right everywhere else: twenty figures each with a
   line of prose underneath is unreadable. Density decides which is correct. */

export function Metric({
  label, value, unit, method, tone = 'muted', lead = false,
}: {
  label: string
  /**
   * Prefer passing a <Value>, so precision comes from the quantity's kind
   * rather than from this call site. A plain string is still accepted for
   * things that are not quantities — an identifier, a date, a model key — but
   * a number formatted by the caller is how two screens end up quoting the
   * same statistic to different precision.
   */
  value: ReactNode
  unit?: string
  method?: string
  tone?: Tone
  lead?: boolean
}) {
  return (
    <div className={`sys-metric${lead ? ' sys-metric--lead' : ''}`} data-tone={tone}>
      <span className="sys-metric__label">{label}</span>
      <span className="sys-metric__value">
        {value}
        {unit ? <em className="sys-metric__unit">{unit}</em> : null}
      </span>
      {method ? <span className="sys-metric__method">{method}</span> : null}
    </div>
  )
}

export function MetricGrid({ children }: { children: ReactNode }) {
  return <div className="sys-metrics">{children}</div>
}

/** Formatting helpers the metric callers share. */
export const dash = (v: unknown): string =>
  v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? '—' : String(v)

export function signed(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  return `${fmtSigned(v, digits)}`
}

/* ── prose ──────────────────────────────────────────────────────────────
   Explanatory text inside a panel, with a reading measure.

   This product argues with the reader in a lot of places — why a gate is
   unmet, why a zero-fill is not conservative, why a curve is not an equity
   curve. Those arguments were being written as inline styles, thirty-eight
   copies of the same declaration, which is how a paragraph ends up at a
   different size on the screen that most needs it read.

   A caution paragraph gets a rule rather than a coloured background. A block
   of colour behind text is read once and then ignored; a rule beside it stays
   legible for eight hours. */

export function Prose({
  children, size = 'body', tone, caution = false,
}: {
  children: ReactNode
  size?: 'body' | 'tight' | 'fine'
  tone?: 'strong'
  /** For a paragraph the reader must not skip. */
  caution?: boolean
}) {
  const classes = [
    'sys-prose',
    size !== 'body' ? `sys-prose--${size}` : '',
    tone === 'strong' ? 'sys-prose--strong' : '',
    caution ? 'sys-prose--caution' : '',
  ].filter(Boolean).join(' ')
  return <p className={classes}>{children}</p>
}
