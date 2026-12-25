'use client'

import { useEffect, useRef, useState } from 'react'

import EntityMark from './EntityMark'
import { sourceDomain, sourceLabel } from '@/lib/identity'
import { settledImage } from '@/lib/settledImage'

/**
 * A publisher's own image for an article, at a fixed aspect ratio so nothing
 * shifts as it loads. Without a usable image — none supplied, not https, or it
 * fails — the tile shows the publisher's mark instead. Decorative: the
 * headline beside it carries the meaning.
 */
export default function Thumb({ src, source, url, width = 112, ratio = '16 / 10', missing = 'mark', onReady, onFailed }: {
  src?: string | null
  source?: string | null
  url?: string | null
  width?: number | string
  ratio?: string
  /** What a tile without a usable image shows: the publisher's mark, or nothing at all. */
  missing?: 'mark' | 'none'
  /** Told when the image is showing. */
  onReady?: () => void
  /** Told when the image cannot be shown, so a caller can give its place to another. */
  onFailed?: () => void
}) {
  const usable = Boolean(src && /^https:\/\//i.test(src))
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(usable ? 'loading' : 'failed')
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => settledImage(img.current, () => setState('ready'), () => setState('failed')), [src])
  useEffect(() => { if (state === 'ready') onReady?.() }, [state, onReady])
  useEffect(() => { if (state === 'failed') onFailed?.() }, [state, onFailed])
  const domain = sourceDomain(source, url)
  const label = sourceLabel(source, url)

  if (missing === 'none' && state === 'failed') return null

  return (
    <span className="thumb" data-state={state} style={{ width, aspectRatio: ratio }} aria-hidden>
      <span className="thumb__fallback">
        <EntityMark domain={domain} label={label} size={20} />
      </span>
      {usable && state !== 'failed' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          className="thumb__img"
          src={src as string}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
        />
      ) : null}
    </span>
  )
}
