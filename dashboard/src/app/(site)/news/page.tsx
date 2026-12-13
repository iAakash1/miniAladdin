import { Suspense } from 'react'
import type { Metadata } from 'next'
import NewsExplorer from '@/components/news/NewsExplorer'
import Skeleton from '@/components/ui/Skeleton'

export const metadata: Metadata = {
  title: 'Market news',
  description:
    'Live market, economy and company headlines aggregated from Yahoo Finance, MarketWatch and CNBC. Searchable, filterable, updated continuously.',
  alternates: { canonical: '/news' },
}

export default function NewsPage() {
  return (
    <div className="lp-container site-page">
      <header className="site-page__head">
        <p className="eyebrow">Live feed</p>
        <h1 className="h-section">Market news</h1>
        <p className="lede">
          Aggregated from Yahoo Finance, MarketWatch and CNBC, refreshed every
          few minutes. Every story opens at its original publisher.
        </p>
      </header>

      <div className="site-page__column">
        <Suspense fallback={<Skeleton height={480} />}>
          <NewsExplorer />
        </Suspense>
      </div>
    </div>
  )
}
