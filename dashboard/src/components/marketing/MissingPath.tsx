'use client'

import { usePathname } from 'next/navigation'

/** The address that was asked for, so a typo can be seen and fixed. */
export default function MissingPath() {
  const path = usePathname()
  return path ? <code className="nf__addr">{path}</code> : null
}
