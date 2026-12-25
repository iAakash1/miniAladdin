'use client'

import type { ReactNode } from 'react'

import Workbench from '@/components/system/Workbench'

/** Intermediate detail: the same shell and engine, with a shorter rail. */
export default function IntermediateShell({
  title, mark, subtitle, children,
}: {
  title: string
  /** The logo of the one company the page is about. */
  mark?: ReactNode
  subtitle?: string
  children: ReactNode
}) {
  return (
    <Workbench title={title} mark={mark} subtitle={subtitle} navigation="intermediate">
      {children}
    </Workbench>
  )
}
