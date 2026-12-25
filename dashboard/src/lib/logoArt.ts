/**
 * How a logo has to be set to be seen.
 *
 * A logo file is drawn for one background and does not say which. Of the names
 * in the ranked universe about half arrive as white artwork on nothing (IBM,
 * Disney, Nike) and about a third as black (Sony, Palantir), many with wide
 * empty margins. One tile colour loses one half or the other. So the pixels
 * are read once: the tile is the one the artwork shows up on, and the margins
 * are trimmed so the mark fills it.
 */
export interface LogoArt {
  /** The tile the artwork is legible on. */
  plate: 'light' | 'dark'
  /** The file paints its own background, so it covers the tile edge to edge. */
  bleed: boolean
  /** Zoom that brings the artwork, without its margins, up to the tile. */
  scale: number
  /** Shift that centres the artwork, in percent of the tile. */
  x: number
  y: number
}

const SIDE = 48
/** A wordmark is never blown up past this: it would show the file's pixels. */
const MAX_SCALE = 1.8

function luminance(r: number, g: number, b: number): number {
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** Reads square RGBA pixels. Null when there is nothing drawn. */
export function readLogoArt(data: ArrayLike<number>, side: number): LogoArt | null {
  let ink = 0
  let pale = 0
  let deep = 0
  let left = side
  let right = -1
  let top = side
  let bottom = -1
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const i = (y * side + x) * 4
      const alpha = data[i + 3] / 255
      if (alpha < 0.2) continue
      ink += alpha
      const l = luminance(data[i], data[i + 1], data[i + 2])
      if (l > 0.6) pale += alpha
      else if (l < 0.08) deep += alpha
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  const share = ink / (side * side)
  if (share < 0.004) return null
  if (share > 0.9) return { plate: 'light', bleed: true, scale: 1, x: 0, y: 0 }

  const width = (right - left + 1) / side
  const height = (bottom - top + 1) / side
  const scale = Math.min(MAX_SCALE, 1 / Math.max(width, height))
  // A percentage of the tile's box, whose 10% padding leaves the artwork 80% of
  // it (a full-bleed file is never shifted).
  const centre = (from: number, to: number) => (0.5 - (from + to + 1) / 2 / side) * scale * 80
  return {
    plate: pale / ink > 0.4 && pale > deep ? 'dark' : 'light',
    bleed: false,
    scale: Number(scale.toFixed(3)),
    x: Number(centre(left, right).toFixed(2)),
    y: Number(centre(top, bottom).toFixed(2)),
  }
}

const seen = new Map<string, LogoArt | null>()

/** A loaded image's setting, or null when its pixels may not be read. */
export function logoArt(img: HTMLImageElement): LogoArt | null {
  const key = img.currentSrc || img.src
  const known = seen.get(key)
  if (known !== undefined) return known
  let art: LogoArt | null = null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = SIDE
    canvas.height = SIDE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (ctx && img.naturalWidth) {
      // Drawn the way the tile draws it: whole, centred, in proportion.
      const fit = SIDE / Math.max(img.naturalWidth, img.naturalHeight)
      const w = img.naturalWidth * fit
      const h = img.naturalHeight * fit
      ctx.drawImage(img, (SIDE - w) / 2, (SIDE - h) / 2, w, h)
      art = readLogoArt(ctx.getImageData(0, 0, SIDE, SIDE).data, SIDE)
    }
  } catch {
    // The host did not allow its pixels to be read. The outlined tile serves.
  }
  seen.set(key, art)
  return art
}

/** Hosts that allow their images to be read, as checked against each. */
const READABLE = /^https:\/\/(?:financialmodelingprep\.com|img\.logo\.dev)\//

export function readable(src: string): boolean {
  return READABLE.test(src)
}
