import { sourceDomain } from '../identity'
import type { Headline } from '../types'

/**
 * The news vendors sometimes return package-registry listings (a new release
 * on PyPI, say) as stories about a ticker. They are not news about the
 * company, so every view sets them apart from it.
 */
const REGISTRIES = ['pypi.org', 'npmjs.com', 'crates.io', 'rubygems.org', 'nuget.org', 'packagist.org', 'pkg.go.dev']

export function isPackageListing(h: Pick<Headline, 'source' | 'url'>): boolean {
  const domain = sourceDomain(h.source, h.url).toLowerCase()
  return REGISTRIES.some((host) => domain === host || domain.endsWith(`.${host}`))
}

/**
 * The stories that are news about the company, and the listings set apart
 * from them. When nothing but listings came back there are no stories; the
 * views say so and still show what the vendors returned.
 */
export function companyNews<T extends Pick<Headline, 'source' | 'url'>>(headlines: T[]): { stories: T[]; listings: T[] } {
  return {
    stories: headlines.filter((h) => !isPackageListing(h)),
    listings: headlines.filter(isPackageListing),
  }
}

/** "a", "a and b", "a, b and c". */
export function spokenList(names: string[]): string {
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
