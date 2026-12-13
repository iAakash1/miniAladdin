'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { fetchMacroClient } from '@/lib/api'
import { type Observed, failed, observed } from '@/lib/observation'
import { summarize, type VendorSnapshot } from '@/lib/providerHealth'
import { readResource } from '@/lib/resource'
import type { Macro } from '@/lib/types'
import { sourceName } from '@/lib/sources'

type Tone = 'pos' | 'warn' | 'neg' | 'muted' | 'info'

/**
 * A polled read. A failed refresh never keeps the old value in the place a
 * current one would sit: it becomes `last-observed`, carrying the time it was
 * actually read, and the bar says so.
 */
function useRead<T>(load: () => Promise<T>, every: number): Observed<T> | null {
  const [read, setRead] = useState<Observed<T> | null>(null)
  useEffect(() => {
    let alive = true
    const run = () => {
      load()
        .then((value) => { if (alive) setRead(observed(value)) })
        .catch((e: Error) => { if (alive) setRead((prev) => failed(prev, e.message)) })
    }
    run()
    const timer = window.setInterval(run, every)
    return () => { alive = false; window.clearInterval(timer) }
  }, [load, every])
  return read
}

function clock(at: string | null): string {
  if (!at) return ''
  const d = new Date(at)
  // UTC, like every other timestamp in the product; a bare "14:32" does not say whose clock.
  return Number.isNaN(d.getTime()) ? '' : `${d.toISOString().slice(11, 16)} UTC`
}

/** The fact for a read that is not current, or null when it is. */
function notCurrent<T>(read: Observed<T> | null, render: (v: T) => string): { tone: Tone; value: string } | null {
  if (!read) return { tone: 'muted', value: 'Checking…' }
  if (read.state === 'observed') return null
  if (read.state === 'last-observed' && read.value !== null) {
    return { tone: 'muted', value: `Not available · last seen ${render(read.value)}, ${clock(read.at)}` }
  }
  return { tone: 'muted', value: 'Not available' }
}

const loadProviders = () =>
  readResource<{ providers?: Record<string, VendorSnapshot[]> }>('/api/providers/health', 'snapshot')
const loadMacro = () => fetchMacroClient().then((m) => {
  if (!m) throw new Error('macro unavailable')
  return m
})

/** The economy in the same words Home uses. The engine's own scale has three steps. */
const ECONOMY: Record<string, string> = { STABLE: 'Stable', ELEVATED: 'Elevated risk', CRITICAL: 'High risk' }

function Fact({ tone, label, value, href, title }: {
  tone: Tone
  label: string
  value: string
  href?: string
  title?: string
}) {
  const body = (
    <>
      <span className="dot" data-tone={tone} aria-hidden />
      <span className="status-fact__label">{label}</span>
      <span className="status-fact__value">{value}</span>
    </>
  )
  return href ? (
    <Link href={href} className="status-fact" title={title}>{body}</Link>
  ) : (
    <span className="status-fact" title={title}>{body}</span>
  )
}

/**
 * The same two facts on every page, in plain words: whether the data sources
 * are answering, and the state of the economy that the signals take into
 * account. Detail lives on the pages they link to. A page's own facts belong
 * on that page, so the bar never changes shape from one page to the next.
 */
export default function StatusBar() {
  const providers = useRead(loadProviders, 60_000)
  const macro = useRead<Macro>(loadMacro, 300_000)

  const providerLine = (p: { providers?: Record<string, VendorSnapshot[]> }) => {
    const sm = p.providers ? summarize(p.providers) : null
    if (!sm) return null
    const unset = sm.vendors - sm.configured
    const parts = [
      sm.failing ? `${sm.failing} not answering` : null,
      unset ? `${unset} not set up` : null,
    ].filter(Boolean)
    return {
      tone: (sm.failing ? 'neg' : unset || sm.constrained ? 'warn' : 'pos') as Tone,
      value: parts.length ? parts.join(' · ') : 'All answering',
    }
  }
  const p = providers?.state === 'observed' ? providers.value : null
  const providerFact = notCurrent(providers, (v) => providerLine(v)?.value ?? 'none')
    ?? (p ? providerLine(p) : null)
    ?? { tone: 'muted' as Tone, value: 'Not available' }

  const macroLine = (m: Macro) => ECONOMY[m.status] ?? 'Not available'
  const m = macro?.state === 'observed' ? macro.value : null
  const macroFact = notCurrent(macro, macroLine) ?? (
    !m || !ECONOMY[m.status]
      ? { tone: 'muted' as Tone, value: 'Not available' }
      : {
        tone: (m.stale ? 'warn' : ECONOMY[m.status] === 'Stable' ? 'pos' : 'warn') as Tone,
        value: `${macroLine(m)}${m.stale ? ' · data delayed' : ''}`,
      })

  // The build is kept on the element for anyone checking which version is
  // live, and not printed: it means nothing to a reader.
  const build = (process.env.NEXT_PUBLIC_BUILD_SHA ?? 'unknown').slice(0, 7)

  return (
    <footer className="shell-status" aria-label="System status" data-build={build}>
      <Fact label="Data sources" href="/terminal/providers" {...providerFact}
        title="Whether the market and company data services this site reads from are answering" />
      <Fact label="Economy" href="/terminal/market" {...macroFact}
        title={`Read from interest rates, inflation and the yield curve${m?.source ? ` (${sourceName(m.source)})` : ''}. Every signal takes it into account.`} />
      <Link href="/terminal/handbook#states" className="status-fact status-key-link">Key to states</Link>
    </footer>
  )
}
