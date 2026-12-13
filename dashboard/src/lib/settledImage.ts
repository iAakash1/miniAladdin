/**
 * Report an image that finished before anyone was listening.
 *
 * A page drawn on the server puts its images in the first HTML, so a small
 * logo can arrive, or fail, before React attaches `onLoad`. The event is gone
 * by then and the placeholder letters stay for good. Call this from an effect:
 * an image that is already finished is checked once, and one that is still on
 * its way is left to its own events.
 */
export function settledImage(
  img: Pick<HTMLImageElement, 'complete' | 'decode'> | null,
  ready: () => void,
  failed: () => void,
): (() => void) | undefined {
  if (!img?.complete) return undefined
  let watching = true
  img.decode().then(
    () => { if (watching) ready() },
    () => { if (watching) failed() },
  )
  return () => { watching = false }
}
