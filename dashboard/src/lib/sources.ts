/**
 * The name a data source goes by on screen.
 *
 * The API labels every figure with the id of the adapter that fetched it:
 * "yfinance", "treasury_fiscal", or several at once, "polygon, tiingo". Those
 * ids are for matching and logs. A reader is shown the source's own name.
 *
 * An id this list does not know is returned as it came, because a wrong name
 * is worse than a plain one: it credits a figure to the wrong source.
 */
const NAMES: Record<string, string> = {
  alpaca: 'Alpaca',
  alpha_vantage: 'Alpha Vantage',
  apify: 'Apify',
  bea: 'US Bureau of Economic Analysis',
  bls: 'US Bureau of Labor Statistics',
  clinicaltrials: 'ClinicalTrials.gov',
  deepseek: 'DeepSeek',
  ecb: 'European Central Bank',
  eia: 'US Energy Information Administration',
  exa: 'Exa',
  federal_register: 'Federal Register',
  finnhub: 'Finnhub',
  fmp: 'Financial Modeling Prep',
  fred: 'FRED',
  gemini: 'Gemini',
  gnews: 'GNews',
  groq: 'Groq',
  logo_dev: 'Logo.dev',
  marketaux: 'Marketaux',
  marketstack: 'Marketstack',
  massive: 'Massive',
  newsapi: 'NewsAPI',
  newsapi_ai: 'NewsAPI.ai',
  openfda: 'openFDA',
  openfigi: 'OpenFIGI',
  polygon: 'Polygon.io',
  sec: 'SEC EDGAR',
  tavily: 'Tavily',
  tiingo: 'Tiingo',
  treasury_fiscal: 'US Treasury',
  twelvedata: 'Twelve Data',
  wikidata: 'Wikidata',
  world_bank: 'World Bank',
  yahoo_rss: 'Yahoo Finance RSS',
  yfinance: 'Yahoo Finance',
  // What the product works out itself, from sources named beside it.
  deterministic: 'Fixed rules',
  deterministic_engine: 'Scoring engine',
  macro_evidence: 'Macro evidence',
  news_reconciliation: 'News reconciliation',
  risk_engine: 'Risk engine',
}

function one(raw: string): string {
  const id = raw.toLowerCase()
  if (NAMES[id]) return NAMES[id]
  // "finnhub symbol search": the id, then which of its services answered.
  const m = /^([a-z_]+)(\s.+)$/.exec(raw)
  return m && NAMES[m[1]] ? `${NAMES[m[1]]}${m[2]}` : raw
}

export function sourceName(raw: string): string
export function sourceName(raw: string | null | undefined): string | null
export function sourceName(raw: string | null | undefined): string | null {
  const text = raw?.trim()
  if (!text) return null
  return text.split(/\s*,\s*/).filter(Boolean).map(one).join(', ')
}
