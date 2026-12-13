import Link from 'next/link'

import MissingPath from '@/components/marketing/MissingPath'
import Logo from '@/components/ui/Logo'
import Tick from '@/components/ui/Tick'

/**
 * A page that is not there, set like one line of the ledger: the address that
 * was looked up, the mark for "missing" beside it, one plain sentence, and the
 * two ways back in. The mark is honest here: the server looked, and found
 * nothing at that address.
 */
export default function NotFound() {
  return (
    <main id="main" className="nf">
      <Link href="/" className="nf__logo" aria-label="OmniSignal home page"><Logo size={22} /></Link>
      <div className="nf__sheet">
        <p className="nf__code">404</p>
        <h1 className="nf__title">This page doesn’t exist</h1>
        <p className="nf__line">
          <Tick kind="missing" />
          <MissingPath />
          <span>not found</span>
        </p>
        <p className="nf__say">The address may have changed, or it may have a typo in it.</p>
        <p className="nf__go">
          <Link href="/" className="sys-btn">Home page</Link>
          <Link href="/terminal" className="sys-btn sys-btn--primary">Open terminal</Link>
        </p>
      </div>
    </main>
  )
}
