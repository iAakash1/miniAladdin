/*
 * What choosing a mode does, apart from how it is drawn.
 *
 * Save the choice with the existing preference endpoint, and only once the
 * server has recorded it, go to the mode's home. The order matters: sending
 * someone into a mode the server did not keep strands them there and asks them
 * again on the next load. Kept as plain functions of their dependencies so the
 * flow can be tested directly, with a fake save and a fake navigation.
 */

import { experienceHome, type ExperienceMode, type SaveFailure, type SaveResult } from '@/lib/capabilities'

export const CHOICE_MESSAGE: Record<SaveFailure, string> = {
  'signed-out': 'Your session has ended, so your choice could not be saved. Sign in again to continue.',
  storage: 'Preference storage is unavailable right now, so your choice could not be saved. Nothing was changed. Try again in a moment.',
  network: 'The request did not reach the server, so nothing was changed. Check your connection and try again.',
  failed: 'Your choice could not be saved, so nothing was changed. Try again.',
}

/** Shown when the save succeeded but the destination has not appeared. */
export const OPENING_SLOW =
  'Your choice was saved, but the next page is taking longer than expected to open. Choose it again to retry.'

/** How long a navigation may take before the selector says so and lets go. */
export const OPENING_PATIENCE_MS = 15_000

export interface ChoiceDeps {
  save: (mode: ExperienceMode) => Promise<SaveResult>
  /** Begin navigation. Fire-and-forget: the router reports no completion. */
  go: (path: string) => void
}

export type Choice =
  | { ok: true; destination: string }
  | { ok: false; reason: SaveFailure; message: string }

export async function chooseMode(mode: ExperienceMode, deps: ChoiceDeps): Promise<Choice> {
  const saved = await deps.save(mode)
  if (!saved.ok) return { ok: false, reason: saved.reason, message: CHOICE_MESSAGE[saved.reason] }
  const destination = experienceHome(mode)
  deps.go(destination)
  return { ok: true, destination }
}
