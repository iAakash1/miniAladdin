/* A page drawn on the server cannot read a plain value out of a browser file.

   `export const FREE_DAILY_LIMIT = 5` in a 'use client' file does not arrive in
   a server page as 5. It arrives as a stand-in function, and printing it prints
   an error message: the price table once read “function() { throw new Error(…”
   where the number of free runs should have been, and the score's cut points
   turned into NaN the same way. Types and components are fine; values and plain
   functions are not, so those belong in a file without the directive. */

import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import test from 'node:test'

const SRC = join(__dirname, '..', 'src')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

const text = new Map<string, string>()
const read = (f: string) => {
  if (!text.has(f)) text.set(f, readFileSync(f, 'utf8'))
  return text.get(f)!
}
const isClient = (f: string) => /^\s*(?:(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)\s*)*['"]use client['"]/.test(read(f))

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null
  if (!base) return null
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && statSync(c).isFile()) return c
  }
  return null
}

/** The named values a file imports, with types left out. */
function imports(f: string): Array<{ spec: string; names: string[] }> {
  return [...read(f).matchAll(/^(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]/gm)].map((m) => ({
    spec: m[3],
    names: m[1] ? [] : (/\{([\s\S]*)\}/.exec(m[2])?.[1] ?? '')
      .split(',').map((n) => n.trim()).filter((n) => n && !n.startsWith('type '))
      .map((n) => n.split(/\s+as\s+/)[0]),
  }))
}

test('no server file imports a plain value from a browser file', () => {
  const entry = /[\\/](page|layout|template|loading|not-found|route|sitemap|robots|default)\.tsx?$/
  const queue = walk(join(SRC, 'app')).filter((f) => entry.test(f) && !isClient(f))
  assert.ok(queue.length > 20, 'found no server pages')
  const seen = new Set(queue)
  const wrong: string[] = []
  while (queue.length) {
    const f = queue.pop()!
    for (const { spec, names } of imports(f)) {
      const to = resolve(f, spec)
      if (!to) continue
      if (!isClient(to)) {
        if (!seen.has(to)) { seen.add(to); queue.push(to) }
        continue
      }
      // A component or a type starts with a capital and has a small letter in it.
      for (const n of names) if (!/^[A-Z].*[a-z]/.test(n)) wrong.push(`${relative(SRC, f)} takes ${n} from ${relative(SRC, to)}`)
    }
  }
  assert.deepEqual(wrong.sort(), [])
})
