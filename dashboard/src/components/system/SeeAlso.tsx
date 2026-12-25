import Link from 'next/link'
import { Fragment } from 'react'

import { ALL_VIEWS } from '@/lib/destinations'

/**
 * "See also Risk, Governance and Signals." for the end of a page footnote.
 * Each page is named as the navigation names it, read from the registry, so
 * renaming a page cannot leave its old name behind here.
 */
export default function SeeAlso({ hrefs }: { hrefs: string[] }) {
  const pages = hrefs.flatMap((href) => ALL_VIEWS.filter((v) => v.href === href).slice(0, 1))
  if (!pages.length) return null
  return (
    <>
      See also{' '}
      {pages.map((v, i) => (
        <Fragment key={v.href}>
          {i === 0 ? '' : i === pages.length - 1 ? ' and ' : ', '}
          <Link href={v.href}>{v.label}</Link>
        </Fragment>
      ))}
      .
    </>
  )
}
