/**
 * Auditor's marks.
 *
 * An auditor writes a small mark beside every figure they have checked, and
 * owes the reader a key saying what each mark means. These are the product's:
 *
 *   agrees    the figure matches the value it was checked against
 *   added     a column was added up again and came to the same total
 *   missing   nothing answered, and nothing was put in its place
 *
 * A mark is a claim that a check ran and passed, so a caller draws one only
 * where it did. They are drawn by hand-like strokes, not font glyphs, so a tick
 * can be drawn on as it is made.
 */

const PATH = {
  agrees: 'M1.5 6.8 4.6 10 10.5 1.8',
  added: 'M1.8 8.6 6 2.6l4.2 6',
} as const

export type TickKind = 'agrees' | 'added' | 'missing'

export default function Tick({ kind = 'agrees', className }: { kind?: TickKind; className?: string }) {
  return (
    <svg
      className={`tick${className ? ` ${className}` : ''}`} data-kind={kind}
      viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"
    >
      {kind === 'missing'
        ? <circle cx="6" cy="6" r="3.6" pathLength={1} />
        : <path d={PATH[kind]} pathLength={1} />}
    </svg>
  )
}
