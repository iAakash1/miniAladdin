import type { Metadata } from 'next'

import Workbench from '@/components/system/Workbench'
import HomeContext from '@/components/terminal/home/HomeContext'
import Ideas from '@/components/terminal/home/Ideas'
import MarketBand from '@/components/terminal/home/MarketBand'
import MarketNews from '@/components/terminal/home/MarketNews'
import PaperLine from '@/components/terminal/home/PaperLine'
import ResearchStart from '@/components/terminal/home/ResearchStart'
import SectorFan from '@/components/terminal/home/SectorFan'
import Watchlist from '@/components/terminal/watchlist/Watchlist'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Search for a company, see the market and its sectors, your watchlist, ranked companies and the news.',
}

/**
 * Where a session starts. One column of panels, read top to bottom: search,
 * the market, its sectors, your names, the paper account when there is one,
 * the ranked list and the news. Each panel starts at the same left edge, with
 * the page's own gap between them.
 */
export default function TerminalHome() {
  return (
    <Workbench
      title="Home"
      subtitle="Start research, and see what the market and your companies are doing"
      context={<HomeContext />}
    >
      <ResearchStart />
      <MarketBand sectors={false} />
      <SectorFan />
      <Watchlist />
      <PaperLine />
      <Ideas />
      <MarketNews count={5} />
    </Workbench>
  )
}
