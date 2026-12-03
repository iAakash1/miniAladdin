'use client'

/**
 * A written note, with a line drawn from every figure in it to the stored fact
 * it quotes, and on to the source that fact came from.
 *
 * The note is a real recorded run. As it comes into view each figure is checked
 * against its stored value, in the browser, and ticked; the count in the corner
 * is that check, not a decoration. Pointing at a line, or moving to its label
 * with the keyboard, lights the facts it stands on and quiets the rest.
 *
 * The threads are measured from the laid-out text, so they follow the wrapping
 * at any width. Below the two-column width there is no room for them: the facts
 * open underneath the line that quotes them instead.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import CompanyMark from '@/components/ui/CompanyMark'
import Tick from '@/components/ui/Tick'

import { FACTS, LINES, LINE_OF, MATCHED, SOURCES, agrees } from './noteData'
import { RECORDED_LABEL, recordedAnalysis as a } from './recordedRun'

interface Thread {
  fact: string
  line: number
  /** From the edge of the text to the fact. */
  curve: string
  /** From the figure in the sentence to the edge of the text. */
  lead: string
}

/** One tick is drawn every this many milliseconds. */
const TICK_EVERY = 80

const SOURCE_NAME = Object.fromEntries(SOURCES.map((s) => [s.key, s.name]))
const FACT = Object.fromEntries(FACTS.map((f) => [f.id, f]))

export default function AuditNote() {
  const root = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(1)
  const [threads, setThreads] = useState<Thread[]>([])
  /** How many figures have been ticked. Null until the check has started. */
  const [checked, setChecked] = useState<number | null>(null)

  const measure = useCallback(() => {
    const el = body.current
    const facts = el?.querySelector<HTMLElement>('.trace__facts')
    const lines = el?.querySelector<HTMLElement>('.trace__lines')
    if (!el || !facts || !lines) return
    // The facts column is not drawn on a narrow screen, so there is nothing to join.
    if (!facts.offsetWidth) { setThreads([]); return }
    const box = el.getBoundingClientRect()
    const edge = lines.getBoundingClientRect().right - box.left + 10
    const next: Thread[] = []
    for (const quote of el.querySelectorAll<HTMLElement>('[data-quotes]')) {
      const id = quote.dataset.quotes ?? ''
      const row = el.querySelector<HTMLElement>(`[data-fact="${CSS.escape(id)}"]`)
      const rects = quote.getClientRects()
      const from = rects[rects.length - 1]
      if (!row || !from) continue
      const to = row.getBoundingClientRect()
      const y0 = Math.round(from.bottom - box.top) - 0.5
      const x1 = to.left - box.left - 4
      const y1 = Math.round(to.top + to.height / 2 - box.top) + 0.5
      const bend = (x1 - edge) * 0.55
      next.push({
        fact: id,
        line: LINE_OF[id],
        lead: `M${(from.right - box.left).toFixed(1)} ${y0}H${edge.toFixed(1)}`,
        curve: `M${edge.toFixed(1)} ${y0}C${(edge + bend).toFixed(1)} ${y0} ${(x1 - bend).toFixed(1)} ${y1} ${x1.toFixed(1)} ${y1}`,
      })
    }
    setThreads(next)
  }, [])

  useEffect(() => {
    const el = body.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // Text reflows once the faces arrive, and every thread starts at a word.
    document.fonts?.ready.then(measure).catch(() => {})
    return () => ro.disconnect()
  }, [measure])

  useEffect(() => {
    const el = root.current
    if (!el) return
    let timer = 0
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      io.disconnect()
      if (still) { setChecked(MATCHED); return }
      let n = 0
      timer = window.setInterval(() => {
        n += 1
        setChecked(n)
        if (n >= MATCHED) window.clearInterval(timer)
      }, TICK_EVERY)
    }, { threshold: 0.12 })
    io.observe(el)
    return () => { io.disconnect(); window.clearInterval(timer) }
  }, [])

  const order = [...threads].sort((x, y) => Number(x.line === active) - Number(y.line === active))
  const on = new Set(LINES[active]?.facts ?? [])

  return (
    <figure className="trace" ref={root} data-started={checked !== null ? '' : undefined} aria-label="A recorded research note for Apple, with every figure joined to its source">
      <header className="trace__head">
        <span className="trace__who">
          <CompanyMark ticker="AAPL" name="Apple Inc." size={28} />
          <b>Apple</b>
          <span>AAPL</span>
        </span>
        <dl className="trace__key">
          <div><dt>Signal</dt><dd data-tone="pos">{a.verdict}</dd></div>
          <div><dt>Confidence</dt><dd>{a.engineConfidence}<small> of 100</small></dd></div>
          <div><dt>Risk</dt><dd>{a.quant?.riskScore}<small> of 100</small></dd></div>
          <div><dt>Price at the run</dt><dd>${a.consensusPrice?.consensus.toFixed(2)}</dd></div>
        </dl>
        <p className="trace__count">
          <Tick />
          <span><b>{checked ?? MATCHED}</b> of {FACTS.length} figures match</span>
        </p>
      </header>

      <div className="trace__body" ref={body}>
        <svg className="trace__threads" aria-hidden="true" focusable="false">
          {order.map((t, i) => (
            <g key={t.fact} className="trace__thread" data-on={t.line === active ? '' : undefined} style={{ transitionDelay: `${i * 30}ms` }}>
              <path className="trace__curve" d={t.curve} pathLength={1} />
              <path className="trace__lead" d={t.lead} />
            </g>
          ))}
        </svg>

        <ol className="trace__lines">
          {LINES.map((line, i) => (
            <li
              key={line.key}
              className="trace__line ln"
              data-on={i === active ? '' : undefined}
              onPointerEnter={line.withheld ? undefined : () => setActive(i)}
              onPointerDown={line.withheld ? undefined : () => setActive(i)}
            >
              {line.withheld ? (
                <span className="trace__kind">{line.kind}</span>
              ) : (
                <button
                  type="button"
                  className="trace__kind"
                  aria-pressed={i === active}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                >
                  {line.kind}
                  <span className="sys-sr-only">: show what this line is based on</span>
                </button>
              )}
              {line.withheld ? (
                <p className="trace__cut">
                  <span className="trace__bar" aria-hidden />
                  <span>Withheld. It failed the check against the facts, so it isn’t shown.</span>
                </p>
              ) : (
                <div className="trace__say">
                  <p>
                    {line.pieces.map((p, k) => (p.fact
                      ? <span key={k} className="trace__q" data-quotes={p.fact}>{p.text}</span>
                      : <span key={k}>{p.text}</span>))}
                  </p>
                  <ul className="trace__under" aria-label="Based on">
                    {line.facts.map((id) => (
                      <li key={id}>
                        <span>{FACT[id].label}</span>
                        <b>{FACT[id].value}</b>
                        {agrees(id) ? <Tick /> : null}
                        <i>{SOURCE_NAME[FACT[id].source]}</i>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ol>

        <div className="trace__facts" role="group" aria-label="The stored facts, by source">
          {SOURCES.map((src) => {
            const rows = FACTS.filter((f) => f.source === src.key)
            return (
              <div key={src.key} className="trace__group" data-on={rows.some((f) => on.has(f.id)) ? '' : undefined}>
                <dl>
                  {rows.map((f) => (
                    <div
                      key={f.id}
                      className="trace__fact"
                      data-fact={f.id}
                      data-on={on.has(f.id) ? '' : undefined}
                      data-ticked={checked !== null && FACTS.indexOf(f) < checked ? '' : undefined}
                      onPointerEnter={() => setActive(LINE_OF[f.id])}
                    >
                      <dt>{f.label}</dt>
                      <dd>{f.value}{agrees(f.id) ? <Tick /> : null}</dd>
                    </div>
                  ))}
                </dl>
                <p className="trace__src"><b>{src.name}</b><span>{src.note}</span></p>
              </div>
            )
          })}
        </div>
      </div>

      <figcaption className="trace__foot">
        <span>{RECORDED_LABEL}. Not live prices and not advice.</span>
        <span className="trace__legend"><Tick /> the figure matches the stored fact</span>
        <span className="trace__legend"><i className="trace__hatch" aria-hidden /> withheld</span>
      </figcaption>
    </figure>
  )
}
