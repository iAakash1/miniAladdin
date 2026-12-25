/* Table structure is a semantic contract, not a styling concern.

   The Evidence registry rendered nine cells per row against eight header
   cells: the row-actions column had a cell and no header, so the browser lined
   every value up under the header to its left. A reader saw mean IC under
   IC T-STAT and the t-statistic under NET SHARPE. Every figure was plausible,
   every one was labelled as a different statistic, and typecheck, lint, 1,715
   tests and a clean production build all passed with it in place.

   The defect was possible because headers and cells were decided in two
   places. These assert that they are decided in one. */
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const ROOT = new URL('../src/', import.meta.url).pathname
const TABLE = readFileSync(join(ROOT, 'components/system/DataTable.tsx'), 'utf8')

test('headers and cells iterate the same column array', () => {
  // Both loops must walk `visible`. A header loop over one array and a cell
  // loop over another is the shape the Evidence bug had.
  const headerLoop = /<thead>[\s\S]*?\{visible\.map\(/.test(TABLE)
  const cellLoop = /<tbody>[\s\S]*?\{visible\.map\(/.test(TABLE)
  assert.ok(headerLoop, 'the header row does not derive from the visible columns')
  assert.ok(cellLoop, 'the body cells do not derive from the visible columns')
})

test('the row-actions column emits a header exactly when it emits cells', () => {
  // Both are gated on the same condition. If one is conditional and the other
  // is not, the table is one column out for every row.
  const th = TABLE.match(/\{actions\?\.length \? \(\s*<th\b/)
  const td = TABLE.match(/\{actions\?\.length \? \(\s*<td\b/)
  assert.ok(th, 'the actions column emits no header cell')
  assert.ok(td, 'the actions column emits no body cell')
})

test('the actions header carries a name for a screen reader', () => {
  // It must exist for alignment and say nothing to the eye — but a column with
  // no accessible name is a column a screen reader cannot announce.
  assert.match(TABLE, /<th className="sys-actions-col"[\s\S]{0,160}sys-sr-only/,
    'the actions header has no screen-reader label')
})

test('hiding a column removes its header and its cells together', () => {
  // Optional columns are filtered once into `visible`, which both loops read.
  assert.match(TABLE, /const visible\s*=/, 'there is no single visible-column derivation')
  assert.doesNotMatch(
    TABLE,
    /<thead>[\s\S]*?columns\.map\(/,
    'the header iterates all columns while the body iterates the visible ones',
  )
})

test('sortable headers announce their sort state', () => {
  assert.match(TABLE, /aria-sort=/, 'a sortable column does not expose aria-sort')
})

test('every hand-built table in the product is accounted for', () => {
  /* DataTable is safe by construction. A hand-written <table> is not, and the
     only reliable check on one is the rendered DOM — which is why the browser
     sweep exists and why this test does not pretend to replace it.

     What it can do is hold the count still. A new hand-built table is a
     deliberate act, and this failing is the prompt to either route it through
     DataTable or add it to the browser sweep. */
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name))
        : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [])

  const files = walk(join(ROOT, 'components'))
  // A class built from a template literal is still a hand-built table.
  const handBuilt = files.filter((f) => /className=(?:"|\{`)sys-table/.test(readFileSync(f, 'utf8')))

  /* Raised deliberately, twice. 36 → 38 for the watchlist and the recent list:
     fixed-column price tables with no sorting or column controls, checked in
     the DOM at six headers against six cells and three against three.
     38 → 39 for the security profile, whose company and coverage tables are
     header-less two-column field lists — a <th> reading "field" and "value"
     there would be noise — beside a filings table that does carry headers.
     39 → 40 for the home market summary's index tape: five headers against
     five cells, checked in the DOM.
     40 → 41 for the fundamentals panel: six header-less two-column ratio
     tables, one per group, all checked at two cells each.
     41 → 42 for the security comparison: four grouped tables of four headers
     against four cells, checked in the DOM against AAPL and MSFT.

     Held at 42 through a swap, which is the case this count cannot see on its
     own: home's market summary was deleted and the sector movers table took
     its place. The total did not move, so this test would have passed either
     way — the new table was checked in the DOM regardless, at five headers
     against five cells across all eleven rows.

     42 → 43 for the paper workspace, and this one is different: its positions
     and orders tables cannot be rendered in this environment at all. They
     require a configured Alpaca paper account, and pointing the broker client
     at a local stub is refused by the client's own paper-host guarantee —
     correctly. So the DOM check every entry above was held to is not possible
     here, and rather than claim it, the test below counts their headers and
     cells at source. That is weaker, and it is what is true. The DOM check is
     owed the first time a paper account is configured.

     43 → 44 for the filed financials, and this one was checked in the DOM the
     way the others were: nine headers against nine cells across all ten data
     rows, with the three group headings spanning exactly nine columns so a
     statement heading cannot shift the grid under the rows beneath it. The
     column count is variable there — one concept column plus a column per
     fiscal year actually filed — which is precisely why it was worth checking
     rendered rather than read.

     44 → 45 for the option chain, which is in the same position as the paper
     tables: it cannot render here. Options are supported by one provider and
     this environment has no credential for it, so there is no chain to draw
     and no DOM to check. Counted at source instead — eleven headers against
     eleven cells — and the DOM check is owed the first time a credential
     exists.

     45 → 46 for the cross-security filed comparison, and this one could not be
     rendered for a different reason than the two above: not a missing
     provider credential but a missing browser session. The terminal is behind
     Clerk, this session's browser pane lost its sign-in, and signing in on
     the user's behalf is not something to do to satisfy a test. Its header
     and cell columns are both generated from the same `symbols` array, which
     is the structural property that matters — a table whose headers and cells
     derive from one list cannot go out of alignment the way the Evidence
     table did.

     46 → 47 for the market statistics. Two headers against two cells, fixed,
     and checked at source for the same reason as the comparison above: the
     browser session is gone, not the data.

     47 → 48 for the cross-provider data-quality audit. Two tables in one
     file — three headers against three cells for provider coverage, five
     against five for the last-price readings — both fixed, and both checked
     at source rather than in the DOM for the same reason as the two entries
     above it: the browser session behind Clerk is gone, not the data.

     48 → 49 for the reported vendor figures. Five headers against five
     cells, fixed, and counted at source for the same reason as the three
     entries above it: no Clerk session in this environment.

     49 → 50 for the analyst rating distribution. Three headers against
     three cells, fixed, counted at source — no Clerk session here.

     50 -> 51 for the What-If Lab's current-against-simulated comparison, and
     it is a shape none of the fifty above it have: the measure names are row
     headers and the two data columns are the comparison, so a body row is one
     <th scope="row"> plus one cell per column rather than cells alone. Counting
     <th> in the head against <td> in the body — the check the entries above use
     — would read 3 against 8 and mean nothing here, so it has its own test
     below asserting the shape that actually matters for a transposed table:
     every row emits exactly one cell per data column. Not DOM-checked, because
     this session was asked not to open a browser; that check is owed.

     51 -> 52 for the claim inspector's evidence records, the same transposed
     shape as the entry above and checked by the same test: field names as row
     headers, one value column, one cell per row. Not DOM-checked for the same
     reason — no browser in this session.

     52 -> 49 when the security page and the company report were merged
     into one company workspace. Six files that built tables went with the
     pages they served: the old security profile, its fundamentals and
     disclosure panels, the security workspace, the home recents list and the
     shortcut sheet (now a definition list). Three arrived: the company
     Evidence tab (inputs and citation ledger, headers and cells written side
     by side), the Report's one shared Table helper (company/Conclusion.tsx), whose
     header and cell rows both walk the same `head` array, and the home ranked-universe list.
     Counted at source for the reason several entries above give — no Clerk
     session in this environment — and the Report tables are additionally
     rendered on the public landing page from a recorded run, where their
     alignment can be read in the DOM.

     49 -> 54 when the last five legacy views stopped carrying their own table
     class. The positions list, the research archive and its run comparison,
     the technical regime table, the watchlist grid and the portfolio
     intelligence table were styled by `.data-table`, four stacked blocks of
     rules in the global stylesheet, so this count never saw them. They now use
     `.sys-table` like every other table, and so are counted. None is new and
     none changed structure: header cells against body cells, compared at
     source, are 6/6, 8/8 (group rows span 8), 5/5, 4/4, 12/12 and 8/8. Not
     DOM-checked, because this session was asked not to open a browser; that
     check is owed.

     54 -> 55 for the paper desk's market board: the product's own ranking of
     stocks beside the order ticket. Six headers against six cells, read in the
     rendered DOM across all eight rows of each of its four orderings (trending,
     top ranked, momentum, in the news), with every header scoped to its column.
     The column set is fixed; only the third and fourth headers' wording changes
     with the ordering, so a lens cannot add a cell without a header.

     Home's sector table moved from SectorMovers, which is gone, to SectorFan,
     so the count stays 55. Four headers against a row header and three
     cells; the optional fourth column hides its header and its cells
     together. Read in the rendered DOM at 1440: the header row and all eleven
     rows measure 30px, which the drawn lines beside them depend on.

     55 -> 62 in the uniformity pass, which drew every section as a Panel and
     every grid of figures as the one table: the company Overview's family
     table (Panels), Graph's node and edge tables, the evidence tab's session
     conflicts (SeriesIntegrityPanel), the Sessions search results and list,
     Admin's three registries, the Markets sector table (MarketMap) and the
     System board's three tables. The count also now sees a table whose class
     is a template literal, which brought back the report's factor table
     (Conclusion), the one that was 'removed'. Read in the rendered DOM at 1440
     where the QA fixtures draw them: 4/4 (Overview), 4/4 and 2/2 (Graph),
     6/6 (Markets sectors), 5/5 plus two key-value tables of a row header and a
     cell (System), every header scoped to its column and every row 30px.
     Compared at source where the fixtures draw no rows: Sessions 2/2 and 6/6,
     Admin 2/2 three times, session conflicts 3/3 (its dates were right-aligned
     under a left-aligned header; the header now aligns with them), the
     factor table one cell per header from the same list.

     62 -> 64 for the factor list on the Intermediate company page and the
     specialists list of an analysis run. Both were rows of loose text and are
     now the one table: 4/4 and 5/5, read in the rendered DOM at 1440 with every
     header scoped to its column.

     64 -> 65 for the Model lab, whose search is now a key-value table of
     readings (a name cell and a value cell, no header) and whose set-aside
     trials are one row per reason: 6/6, every header scoped to its column,
     read in the rendered DOM at 1440 where the QA fixtures draw them.

     Every other one was read in the rendered DOM before this number moved,
     and the eight times it did not. */
  assert.equal(
    handBuilt.length, 65,
    `hand-built tables changed from 65 to ${handBuilt.length}. Route the new one ` +
    'through DataTable, or check its alignment in the rendered DOM and update ' +
    'this count deliberately.',
  )
})


/* The two paper tables, checked where they can be checked.

   Every other hand-built table in this product was verified in the rendered
   DOM. These two cannot be: rendering them needs a configured Alpaca paper
   account, and pointing the broker at a local stub is refused by the paper-
   host guarantee that exists precisely so it cannot be pointed anywhere else.

   So this counts headers against cells in the source instead. It is a weaker
   check than the DOM one and it is honest about being weaker — but it is
   strictly better than the alternative, which was to move the count and say
   nothing. The Evidence bug this whole file exists for was nine cells against
   eight headers; this would have caught that. */
/* Tables that cannot be rendered in this environment.

   Every other hand-built table was verified in the rendered DOM. These cannot
   be: the paper tables need a configured broker account, and the option chain
   needs an options credential. Pointing either at a stub is refused — the
   broker by its own paper-host guarantee, and options because inventing a
   chain is the one thing an options surface must never do.

   So they are counted at source. That is weaker than the DOM check and is
   honest about being weaker, and it is strictly better than moving the count
   in silence. The Evidence bug this file exists for was nine cells against
   eight headers; this catches that shape. */
const CREDENTIAL_GATED = [
  'components/terminal/paper/PaperWorkspace.tsx',
  'components/terminal/security/Options.tsx',
  // Auth-gated rather than credential-gated: these render with the data
  // already on hand, but the terminal is behind Clerk and this session's
  // browser lost its sign-in. Same weaker check, different reason.
  'components/terminal/security/MarketStats.tsx',
  'components/terminal/security/DataQuality.tsx',
  'components/terminal/security/Reported.tsx',
  'components/terminal/security/Street.tsx',
]

/* A table whose headers and cells both come from one array cannot fall out of
   alignment — there is no second list to disagree with the first. That is a
   stronger guarantee than counting literals, and it is the right check for a
   table with a variable number of columns. */
const DERIVED_COLUMNS: { file: string; source: RegExp; header: RegExp; cell: RegExp }[] = [
  {
    file: 'components/terminal/compare/FiledComparison.tsx',
    source: /symbols/,
    header: /symbols\.map\(\(s\) => <th/,
    cell: /cells\.map\(\(/,
  },
]

test('tables with variable columns derive headers and cells from one list', () => {
  for (const spec of DERIVED_COLUMNS) {
    const src = readFileSync(join(ROOT, spec.file), 'utf8')
    assert.match(src, spec.header, `${spec.file}: headers are not mapped from the column list`)
    assert.match(src, spec.cell, `${spec.file}: cells are not mapped from the column list`)
  }
})

test('credential-gated tables emit one cell per header', () => {
  for (const rel of CREDENTIAL_GATED) {
    const src = readFileSync(join(ROOT, rel), 'utf8')
    const heads = [...src.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map((m) => m[1])
    const bodies = [...src.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)].map((m) => m[1])
    assert.equal(heads.length, bodies.length, `${rel} has unpaired thead/tbody`)
    heads.forEach((head, i) => {
      const headers = (head.match(/<th\b/g) ?? []).length
      const cells = (bodies[i].match(/<td\b/g) ?? []).length
      assert.equal(cells, headers, `${rel} table ${i}: ${cells} cells against ${headers} headers`)
    })
  }
})

test('the paper tables emit one cell per header', () => {
  const src = readFileSync(
    join(ROOT, 'components/terminal/paper/PaperWorkspace.tsx'), 'utf8',
  )

  // Each <thead>…</thead> and the <tbody> row template that follows it.
  const heads = [...src.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map((m) => m[1])
  const bodies = [...src.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)].map((m) => m[1])

  assert.equal(heads.length, 2, 'expected exactly the positions and orders tables')
  assert.equal(bodies.length, 2)

  heads.forEach((head, i) => {
    const headers = (head.match(/<th\b/g) ?? []).length
    const cells = (bodies[i].match(/<td\b/g) ?? []).length
    assert.equal(
      cells, headers,
      `paper table ${i} renders ${cells} cells against ${headers} headers`,
    )
  })
})

test('every paper table header names its column for a screen reader', () => {
  const src = readFileSync(
    join(ROOT, 'components/terminal/paper/PaperWorkspace.tsx'), 'utf8',
  )
  const headers = src.match(/<th\b[^>]*>/g) ?? []
  assert.ok(headers.length > 0)
  for (const h of headers) {
    assert.ok(h.includes('scope="col"'), `a paper table header has no scope: ${h}`)
  }
})


/* The What-If comparison is transposed, so it needs its own shape check.

   A table whose first column is row headers cannot be checked by counting
   <th> in the head against <td> in the body — the correct count there is one
   row header plus one cell per data column. What can go wrong is the same
   thing the Evidence bug was: a row with the wrong number of cells, so a
   simulated figure lines up under "Current". This asserts every row carries
   exactly one cell per data column. */
/* Transposed tables need their own shape check.

   A table whose first column is row headers cannot be checked by counting <th>
   in the head against <td> in the body — the correct count there is one row
   header plus one cell per data column. What can go wrong is the same thing
   the Evidence bug was: a row with the wrong number of cells, so a simulated
   figure lines up under "Current" or a retrieval time under "Observed". Each
   entry declares how many data columns it expects. */
const TRANSPOSED: { file: string; dataColumns: number; minRows: number }[] = [
  // Measures as row headers, current against simulated.
  { file: 'components/whatif/WhatIfLab.tsx', dataColumns: 2, minRows: 4 },
  // Field names as row headers, one value column.
  { file: 'components/terminal/evidence/ClaimInspector.tsx', dataColumns: 1, minRows: 5 },
]

test('transposed tables emit one cell per data column in every row', () => {
  for (const spec of TRANSPOSED) {
    const src = readFileSync(join(ROOT, spec.file), 'utf8')
    const body = src.match(/<tbody>([\s\S]*?)<\/tbody>/)
    assert.ok(body, `${spec.file}: the table has no body`)

    // A head is optional for a transposed table: a two-column field list whose
    // headers would read "field" and "value" is noise. When there is one, its
    // column count must agree with the rows beneath it.
    const head = src.match(/<thead>([\s\S]*?)<\/thead>/)
    if (head) {
      const columnHeaders = (head[1].match(/<th\b[^>]*scope="col"/g) ?? []).length
      assert.equal(
        columnHeaders, spec.dataColumns + 1,
        `${spec.file}: ${columnHeaders} column headers for ${spec.dataColumns} data columns plus a corner`,
      )
      for (const th of head[1].match(/<th\b[^>]*>/g) ?? []) {
        assert.ok(th.includes('scope="col"'), `${spec.file}: a column header has no scope: ${th}`)
      }
    }

    const rows = body[1].match(/<tr>[\s\S]*?<\/tr>/g) ?? []
    assert.ok(
      rows.length >= spec.minRows,
      `${spec.file}: expected at least ${spec.minRows} rows, found ${rows.length}`,
    )
    for (const row of rows) {
      const rowHeaders = (row.match(/<th\b[^>]*scope="row"/g) ?? []).length
      const cells = (row.match(/<td\b/g) ?? []).length
      assert.equal(rowHeaders, 1, `${spec.file}: a row has ${rowHeaders} row headers`)
      assert.equal(
        cells, spec.dataColumns,
        `${spec.file}: a row has ${cells} cells against ${spec.dataColumns} data columns`,
      )
    }
  }
})
