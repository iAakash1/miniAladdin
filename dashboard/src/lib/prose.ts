/**
 * The engine stores its states as constants, "MEDIUM" or "STABLE", and the
 * written summary quotes them as they are stored. In a sentence a state is a
 * word: "53% confidence and medium risk". Figures and names are not touched.
 *
 * LOW is also a ticker (Lowe's), so it is read as a state only beside "risk".
 */
const SIGNAL = /\b(?:STRONG BUY|STRONG SELL|BUY|SELL|HOLD)\b/g
const STATE = /\b(?:MEDIUM|HIGH|STABLE|ELEVATED|CRITICAL)\b/g
const LOW_RISK = /\bLOW(?=[ -]risk\b)/g
const RISK_LOW = /(\brisk (?:is |level |level is |remains |stays )?)LOW\b/gi

const startsSentence = (text: string, at: number) => /(^|[.!?]\s+)$/.test(text.slice(0, at))
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

export function stateWords(text: string): string {
  // A saved run is read back as it was stored; only text is rewritten.
  if (typeof text !== 'string') return text
  return text
    .replace(SIGNAL, (m) => m.toLowerCase().split(' ').map(capital).join(' '))
    .replace(RISK_LOW, '$1low')
    .replace(LOW_RISK, (m, at: number, all: string) => (startsSentence(all, at) ? 'Low' : 'low'))
    .replace(STATE, (m, at: number, all: string) => (startsSentence(all, at) ? capital(m.toLowerCase()) : m.toLowerCase()))
}
