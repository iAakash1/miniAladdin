/* Choosing a mode actually chooses one.

   After sign-in the mode selector showed three buttons that did nothing. The
   click handler was never the problem: it ran, sent the save, and navigated on
   success. What was wrong was around it. The preference store behind the save
   was unreachable (its hostname no longer resolved), the backend read that as
   "this account has never chosen" and so sent every account to the selector on
   every visit, and the save then failed as a bare 500 that the page described
   as a connection problem. And on the path that does succeed, the buttons were
   returned to rest the moment navigation began, so a destination that took a
   few seconds looked like a click that was ignored.

   These tests drive the flow with a fake save and a fake navigation and assert
   what it does: what is saved, where the reader goes, in what order, and what
   they are told when it fails. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import {
  classifySave, experienceHome, fetchCapabilities, FALLBACK_CAPABILITIES, needsModeChoice, saveExperienceMode,
  type Capabilities, type ExperienceMode, type SaveFailure, type SaveResult,
} from '../src/lib/capabilities'
import { CHOICE_MESSAGE, chooseMode, OPENING_PATIENCE_MS } from '../src/lib/experience-choice'

const SRC = join(__dirname, '..', 'src')
const MODES: Array<[ExperienceMode, string]> = [
  ['beginner', '/beginner'],
  ['intermediate', '/intermediate'],
  ['advanced', '/terminal/command'],
]

function harness(result: SaveResult = { ok: true }) {
  const calls: string[] = []
  return {
    calls,
    deps: {
      save: async (mode: ExperienceMode) => { calls.push(`save:${mode}`); return result },
      go: (path: string) => { calls.push(`go:${path}`) },
    },
  }
}

// ── the flow, for each of the three modes ────────────────────────────────────

for (const [mode, destination] of MODES) {
  test(`choosing ${mode}: it is saved once, then the reader goes to ${destination}`, async () => {
    const { calls, deps } = harness()
    const choice = await chooseMode(mode, deps)
    assert.deepEqual(choice, { ok: true, destination })
    assert.deepEqual(calls, [`save:${mode}`, `go:${destination}`], 'saved first, navigated second, each once')
  })
}

test('the destinations are the ones the application already uses', () => {
  for (const [mode, destination] of MODES) assert.equal(experienceHome(mode), destination)
})

const FAILURES: SaveFailure[] = ['signed-out', 'storage', 'network', 'failed']
for (const reason of FAILURES) {
  test(`a save that fails because of "${reason}" goes nowhere and says why`, async () => {
    const { calls, deps } = harness({ ok: false, reason })
    const choice = await chooseMode('beginner', deps)
    assert.equal(choice.ok, false)
    assert.deepEqual(calls, ['save:beginner'], 'sending someone into a mode the server did not keep strands them there')
    if (!choice.ok) {
      assert.equal(choice.reason, reason)
      assert.equal(choice.message, CHOICE_MESSAGE[reason])
    }
  })
}

test('each failure reads differently, because each asks for a different next step', () => {
  const messages = FAILURES.map((r) => CHOICE_MESSAGE[r])
  assert.equal(new Set(messages).size, messages.length)
  assert.match(CHOICE_MESSAGE['signed-out'], /sign in/i)
  assert.match(CHOICE_MESSAGE.storage, /storage/i)
  assert.doesNotMatch(CHOICE_MESSAGE.storage, /connection/i, 'a down store is not the reader\'s connection')
  assert.match(CHOICE_MESSAGE.network, /connection/i)
})

// ── what the server's answer means ───────────────────────────────────────────

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

test('a saved response is ok', async () => {
  assert.deepEqual(await classifySave(json(200, { ok: true })), { ok: true })
})

test('an ended session is signed-out, not a connection problem', async () => {
  assert.deepEqual(await classifySave(json(401, { detail: 'Sign in required.' })), { ok: false, reason: 'signed-out' })
})

test('an unreachable preference store is "storage", with or without a body', async () => {
  const detail = { code: 'PREFERENCES_UNAVAILABLE', message: 'x', retryable: true }
  assert.deepEqual(await classifySave(json(503, { detail })), { ok: false, reason: 'storage' })
  assert.deepEqual(await classifySave(new Response('', { status: 503 })), { ok: false, reason: 'storage' })
})

test('any other refusal is a plain failure, and a request that never went out is a network failure', async () => {
  assert.deepEqual(await classifySave(json(500, {})), { ok: false, reason: 'failed' })
  assert.deepEqual(await classifySave(json(422, {})), { ok: false, reason: 'failed' })
  assert.deepEqual(await classifySave(null), { ok: false, reason: 'network' })
})

// ── the request itself: the existing mechanism, the existing values ──────────

function withFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Response, run: () => Promise<void>) {
  const real = globalThis.fetch
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => handler(String(url), init ?? {})) as typeof fetch
  return run().finally(() => { globalThis.fetch = real })
}

for (const [mode] of MODES) {
  test(`saving ${mode} is a PATCH to /api/preferences carrying exactly that value`, async () => {
    let seen: { url: string; method?: string; body?: unknown } | null = null
    await withFetch((url, init) => {
      seen = { url, method: init.method, body: JSON.parse(String(init.body)) }
      return json(200, { ok: true })
    }, async () => {
      assert.deepEqual(await saveExperienceMode(mode), { ok: true })
    })
    assert.deepEqual(seen, { url: '/api/preferences', method: 'PATCH', body: { experience_mode: mode } })
  })
}

test('a save whose request throws is reported as a network failure, not swallowed', async () => {
  await withFetch(() => { throw new TypeError('fetch failed') }, async () => {
    assert.deepEqual(await saveExperienceMode('advanced'), { ok: false, reason: 'network' })
  })
})

test('a save refused by an unreachable store is reported as storage', async () => {
  await withFetch(() => json(503, { detail: { code: 'PREFERENCES_UNAVAILABLE', retryable: true } }), async () => {
    assert.deepEqual(await saveExperienceMode('intermediate'), { ok: false, reason: 'storage' })
  })
})

// ── who is asked ─────────────────────────────────────────────────────────────

const caps = (over: Partial<Capabilities>): Capabilities => ({ ...FALLBACK_CAPABILITIES, ...over })

test('only an account that never chose, on a service that can keep the answer, is asked', () => {
  assert.equal(needsModeChoice(caps({ experience_mode_chosen: false, preferences_available: true })), true)
  assert.equal(needsModeChoice(caps({ experience_mode_chosen: true, preferences_available: true })), false)
})

test('a service that cannot keep the answer does not ask, whatever it says about "chosen"', () => {
  assert.equal(needsModeChoice(caps({ experience_mode_chosen: false, preferences_available: false })), false)
  assert.equal(needsModeChoice(caps({ experience_mode_chosen: true, preferences_available: false })), false)
  assert.equal(needsModeChoice(null), false)
  assert.equal(needsModeChoice(FALLBACK_CAPABILITIES), false)
})

test('the capabilities reader keeps the new flag, and a backend that predates it is taken to have a store', async () => {
  const read = (body: unknown) => withFetch(() => json(200, body), async () => { out = await fetchCapabilities() })
  let out: Capabilities | null = null
  await read({ role: 'user', permissions: [], experience_mode: 'advanced', experience_mode_chosen: true, preferences_available: false })
  assert.equal(out!.preferences_available, false)
  await read({ role: 'user', permissions: [], experience_mode: 'advanced', experience_mode_chosen: false })
  assert.equal(out!.preferences_available, true)
  assert.equal(needsModeChoice(out), true)
})

// ── the wiring: one decision, no drift ───────────────────────────────────────

const read = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8')

test('the selector runs the tested flow and keeps its buttons busy until navigation ends', () => {
  const chooser = read('components', 'beginner', 'ExperienceChooser.tsx')
  assert.match(chooser, /chooseMode\(mode, \{\s*save: saveExperienceMode,/)
  assert.match(chooser, /router\.push\(path\)/)
  // after a successful save the phase is not reset: it stays "opening" until the page unmounts
  const from = chooser.indexOf('onChosen?.()')
  const afterSave = chooser.slice(from, chooser.indexOf('\n  }\n', from))
  assert.ok(afterSave.length > 0 && afterSave.length < 80, 'the success path of choose() should end at onChosen')
  assert.doesNotMatch(afterSave, /release\(\)|setPhase/)
  // a navigation that never completes releases the buttons and says so
  assert.match(chooser, /OPENING_PATIENCE_MS/)
  assert.ok(OPENING_PATIENCE_MS >= 5_000 && OPENING_PATIENCE_MS <= 60_000)
  // a second click cannot start a second save
  assert.match(chooser, /if \(busy\.current\) return/)
  // a failure is announced and can be retried
  assert.match(chooser, /role="alert"/)
})

test('the start page and the beginner home use the same test for "should this account be asked"', () => {
  for (const file of [['app', 'start', 'page.tsx'], ['app', 'beginner', 'page.tsx']]) {
    const text = read(...file)
    assert.match(text, /needsModeChoice\(/, `${file.join('/')} decides for itself`)
    assert.doesNotMatch(text, /!caps\.experience_mode_chosen/, `${file.join('/')} reads the raw flag`)
  }
})

test('a failure is brought into view, because on a phone it renders a screen below the button that was tapped', () => {
  const chooser = read('components', 'beginner', 'ExperienceChooser.tsx')
  assert.match(chooser, /alert\.current\?\.scrollIntoView\(\{ block: 'nearest' \}\)/)
  assert.match(chooser, /ref=\{alert\} className="xc__error"/)
})
