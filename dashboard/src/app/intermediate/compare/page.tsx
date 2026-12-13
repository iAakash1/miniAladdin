import type { Metadata } from 'next'

import ExperienceCompare from '@/components/intermediate/ExperienceCompare'
import IntermediateShell from '@/components/intermediate/IntermediateShell'

export const metadata: Metadata = { title: 'Compare' }

export default async function IntermediateComparePage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>
}) {
  const params = await searchParams
  const a = (params.a ?? '').toUpperCase()
  const b = (params.b ?? '').toUpperCase()
  return (
    <IntermediateShell title="Compare" subtitle={a && b ? `${a} against ${b}, measure by measure` : 'Two companies, side by side'}>
      <ExperienceCompare a={a} b={b} mode="intermediate" />
    </IntermediateShell>
  )
}
