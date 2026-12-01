'use client'

/*
 * What this account may do, and how it has asked to be shown things.
 *
 * Read once and shared, because navigation asks the same question from
 * several places and each answer costs a verified round trip.
 *
 * This is presentation state. It decides which links are drawn, never what
 * the caller may reach: the backend re-checks every permission on every
 * request, so a browser that lies to itself about this payload gains
 * nothing but a link that 403s.
 */

import { useEffect, useState } from 'react'

import { authFetch } from '@/lib/persistence'

export type Role = 'user' | 'admin'
export type ExperienceMode = 'beginner' | 'intermediate' | 'advanced'

export interface Capabilities {
  role: Role
  permissions: string[]
  experience_mode: ExperienceMode
  /** False when the user has never chosen — what onboarding keys off.
   *  Distinct from the mode itself: "never asked" and "answered advanced"
   *  produce the same mode and must not produce the same first run. */
  experience_mode_chosen: boolean
  /** Whether the backend could read the stored preference, and so could keep a
   *  new one. False when its store is unreachable or not configured, in which
   *  case a mode selector would ask a question whose answer cannot be saved.
   *  A backend that predates the field is taken to have a working store. */
  preferences_available: boolean
  /** null means the backend cannot say, not that the account is free. */
  is_pro: boolean | null
}

/** The shape used before the real answer arrives, and if it never does.
 *  Advanced and unprivileged: the safe direction on both axes. */
export const FALLBACK_CAPABILITIES: Capabilities = {
  role: 'user',
  permissions: [],
  experience_mode: 'advanced',
  experience_mode_chosen: true,
  preferences_available: false,
  is_pro: null,
}

export async function fetchCapabilities(): Promise<Capabilities | null> {
  try {
    const res = await authFetch('/api/me/capabilities')
    if (!res.ok) return null
    const body = (await res.json()) as Partial<Capabilities>
    const mode: ExperienceMode = body.experience_mode === 'beginner'
      ? 'beginner'
      : body.experience_mode === 'intermediate' ? 'intermediate' : 'advanced'
    return {
      role: body.role === 'admin' ? 'admin' : 'user',
      permissions: Array.isArray(body.permissions) ? body.permissions : [],
      experience_mode: mode,
      experience_mode_chosen: body.experience_mode_chosen === true,
      preferences_available: body.preferences_available !== false,
      is_pro: typeof body.is_pro === 'boolean' ? body.is_pro : null,
    }
  } catch {
    return null
  }
}

/** Why a mode could not be saved. Each reads differently to the person who
 *  clicked and asks for a different next step. */
export type SaveFailure = 'signed-out' | 'storage' | 'network' | 'failed'
export type SaveResult = { ok: true } | { ok: false; reason: SaveFailure }

/**
 * What a save request's outcome means.
 *
 * A boolean threw this away: a session that had ended, a preference store that
 * was down and a request that never arrived all read "could not be saved, check
 * your connection", which sent a reader to debug a network that was fine.
 * `response` is null when the request itself failed to go out.
 */
export async function classifySave(response: Response | null): Promise<SaveResult> {
  if (response === null) return { ok: false, reason: 'network' }
  if (response.ok) return { ok: true }
  if (response.status === 401) return { ok: false, reason: 'signed-out' }
  if (response.status === 503) {
    try {
      const body = (await response.clone().json()) as { detail?: { code?: string } }
      if (body?.detail?.code === 'PREFERENCES_UNAVAILABLE') return { ok: false, reason: 'storage' }
    } catch {
      /* a 503 with no readable body is still the service being unavailable */
    }
    return { ok: false, reason: 'storage' }
  }
  return { ok: false, reason: 'failed' }
}

export async function saveExperienceMode(mode: ExperienceMode): Promise<SaveResult> {
  let response: Response | null
  try {
    response = await authFetch('/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ experience_mode: mode }),
    })
  } catch {
    response = null
  }
  return classifySave(response)
}

export async function setExperienceMode(mode: ExperienceMode): Promise<boolean> {
  return (await saveExperienceMode(mode)).ok
}

/**
 * Whether this account should be asked how much detail it wants.
 *
 * Only an account that has never answered, on a backend that can keep the
 * answer. The second condition is what stopped a down preference store from
 * sending every account to a selector on every visit: the answer to "have they
 * chosen?" was unknowable, and was reported as "no".
 */
export function needsModeChoice(caps: Capabilities | null): boolean {
  return Boolean(caps && !caps.experience_mode_chosen && caps.preferences_available)
}

/** Canonical landing page for each presentation mode. */
export function experienceHome(mode: ExperienceMode): string {
  if (mode === 'beginner') return '/beginner'
  if (mode === 'intermediate') return '/intermediate'
  return '/terminal/command'
}

export function hasPermission(caps: Capabilities | null, permission: string): boolean {
  return caps?.permissions.includes(permission) ?? false
}

export interface CapabilitiesState {
  caps: Capabilities | null
  /** False until the first answer settles. Callers must not treat
   *  "still loading" as "not permitted" and flash a denied state. */
  resolved: boolean
  refresh: () => void
}

export function useCapabilities(): CapabilitiesState {
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [resolved, setResolved] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let live = true
    void fetchCapabilities().then((value) => {
      if (!live) return
      setCaps(value)
      setResolved(true)
    })
    return () => {
      live = false
    }
  }, [nonce])

  return { caps, resolved, refresh: () => setNonce((n) => n + 1) }
}
