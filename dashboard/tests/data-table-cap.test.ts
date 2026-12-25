/* A long table shows its first rows and a "Show all" button. A row selected
   past the cap opens the whole table. */
import assert from 'node:assert/strict'
import test from 'node:test'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DataTable } from '../src/components/system/DataTable'

interface Row { id: string; n: number }
const rows: Row[] = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, n: i }))
const columns = [{ key: 'n', header: 'N', render: (r: Row) => String(r.n) }]

const render = (selectedKey?: string) => renderToStaticMarkup(createElement(DataTable<Row>, {
  columns, rows, rowKey: (r: Row) => r.id, selectedKey, onSelect: () => {},
}))
const bodyRows = (html: string) => (html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].match(/<tr\b/g) ?? []).length

test('a long table shows the first 25 rows and offers the rest', () => {
  const html = render()
  assert.equal(bodyRows(html), 25)
  assert.match(html, /Show all 30 rows/)
})

test('a row selected near the top keeps the cap', () => {
  assert.equal(bodyRows(render('r3')), 25)
})

test('a row selected past the cap opens the whole table', () => {
  const html = render('r28')
  assert.equal(bodyRows(html), 30)
  assert.match(html, /Show the first 25/)
})
