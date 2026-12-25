import { sourceDomain } from '../identity'
import type { Headline } from '../types'

/**
 * Package registries list a release whenever a package's name contains the
 * ticker, and the news vendors pass those listings on as stories. They are
 * not news about the company, so every view sets them apart from it.
 */
const REGISTRIES = ['pypi.org', 'npmjs.com', 'crates.io', 'rubygems.org', 'nuget.org', 'packagist.org', 'pkg.go.dev']

export function isPackageListing(h: Pick<Headline, 'source' | 'url'>): boolean {
  const domain = sourceDomain(h.source, h.url).toLowerCase()
  return REGISTRIES.some((host) => domain === host || domain.endsWith(`.${host}`))
}

/**
 * The stories that are news about the company, and the listings set apart
 * from them. A list of nothing but listings is kept whole, so a company is
 * never shown as having no news when the vendors did return something.
 */
export function companyNews<T extends Pick<Headline, 'source' | 'url'>>(headlines: T[]): { stories: T[]; listings: T[] } {
  const stories = headlines.filter((h) => !isPackageListing(h))
  return stories.length ? { stories, listings: headlines.filter(isPackageListing) } : { stories: headlines, listings: [] }
}

/** "a", "a and b", "a, b and c". */
export function spokenList(names: string[]): string {
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
