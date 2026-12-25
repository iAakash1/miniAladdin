import { entityName } from '@/lib/text'

/**
 * A name in a radial graph, written outward along the line from the centre.
 *
 * Names set level around a circle collide wherever the circle runs level too,
 * at its top and bottom. Along their own spokes they fan out and never cross.
 * On the left half the text is turned round, so it is never upside down.
 */
const ROOM = { wide: 24, usual: 18 }

/** A drawing wider than it is tall has room for long names at its sides. A
 *  drawing framed for its names says how many characters it has room for. */
function shorten(text: string, degrees: number, wide: boolean, fixed?: number): string {
  const room = fixed ?? (wide && Math.abs(Math.cos((degrees * Math.PI) / 180)) > 0.7 ? ROOM.wide : ROOM.usual)
  return text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text
}

export default function SpokeLabel({ text, degrees, gap = 10, strong = false, quiet = false, wide = false, room }: {
  text: string
  /** Direction from the centre: 0 is right, 90 is down. */
  degrees: number
  /** From the point to where the name starts. */
  gap?: number
  strong?: boolean
  /** A note on the lines themselves: it clears the lines beneath it. */
  quiet?: boolean
  wide?: boolean
  /** Characters written before a name is shortened, in every direction. */
  room?: number
}) {
  const turned = Math.cos((degrees * Math.PI) / 180) < -1e-6
  return (
    <text
      transform={`rotate(${turned ? degrees + 180 : degrees})`}
      x={turned ? -gap : gap}
      textAnchor={turned ? 'end' : 'start'}
      dominantBaseline="central"
      fontSize={quiet ? 10 : 11.5}
      fontWeight={strong ? 600 : 400}
      fontFamily="var(--font-sans)"
      fill={strong ? 'var(--ink)' : quiet ? 'var(--ink-faint)' : 'var(--ink-muted)'}
      {...(quiet ? { stroke: 'var(--p-panel)', strokeWidth: 4, paintOrder: 'stroke' } : null)}
    >
      {shorten(entityName(text), degrees, wide, room)}
    </text>
  )
}
