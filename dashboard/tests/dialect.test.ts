/* One English.

   The interface formats every number and date for en-US and covers US-listed companies, but its prose
   had drifted between dialects: the beginner page's button said "Analyse" while its sibling intermediate
   page said "Analyze", and one screen said "Data catalogue" beside another that said "Normalization".
   This reads the strings a reader sees (string literals and JSX text, never comments or identifiers) and
   fails on a British spelling.

   Not flagged on purpose: "analyses" (the plural noun, correct in both), "optimism", "realistic", and the
   two values below that are matched against data rather than shown as prose. */

import assert from 'node:assert/strict'
import test from 'node:test'

import { visibleStrings } from './visible-strings'

/** Stems whose -ise ending is British: "memorise", "annualised", "stabilisation". */
const ISE_STEMS = [
  'memor', 'annual', 'emphas', 'synthes', 'random', 'regular', 'stabil', 'special', 'character', 'general',
  'parameter', 'penal', 'final', 'capital', 'critic', 'apolog', 'token', 'neutral', 'harmon', 'legal', 'mobil',
  'ideal', 'symbol', 'personal', 'digit', 'monet', 'amort', 'item', 'vector', 'serial', 'econom', 'subsid',
  'jeopard', 'formal', 'global', 'local', 'margin', 'national', 'rational', 'central', 'util', 'scrutin',
  'sanit', 'author', 'hypothes', 'theor', 'quant', 'discret', 'winsor', 'industrial', 'commercial', 'visual',
]

const BRITISH = new RegExp(
  '\\b(' + [
    'colour\\w*', 'behaviour\\w*', 'authoris\\w*', 'organis\\w*', 'summaris\\w*', 'recognis\\w*',
    'analyse', 'analysed', 'analysing', 'centre\\w*', 'centred', 'favour\\w*', 'licence', 'catalogue\\w*', 'grey',
    'normalis\\w*', 'visualis\\w*', 'initialis\\w*', 'standardis\\w*', 'optimiser\\w*', 'prioritis\\w*',
    'categoris\\w*', 'customis\\w*', 'minimis\\w*', 'maximis\\w*', 'utilis\\w*', 'neighbour\\w*', 'programme\\w*',
    'artefact\\w*', '(?:un)?labelled', 'modelling', 'travelled', 'signalling', 'ageing', 'judgement', 'whilst', 'amongst',
    'realised', 'realises', 'realising',
    // -ise verbs and their nouns, matched on the verb's own endings so
    // "specialist", "criticism" and "characteristic" are not caught.
    '(?:' + ISE_STEMS.join('|') + ')is(?:e|ed|es|ing|ation|ations|er|ers)',
    'labour\\w*', 'honour\\w*', 'rumour\\w*', 'endeavour\\w*', 'fibre', 'metres?', 'litres?', 'theatre\\w*', 'calibre',
    'defence', 'offence', 'pretence', 'fulfil', 'fulfilment', 'enrolment', 'instalment', 'skilful', 'wilful',
    'learnt', 'spelt', 'sceptic\\w*', 'cheque\\w*', 'tyres?', 'aluminium', 'jewellery', 'analogue',
    'travelling', 'cancelling', 'labelling', 'modelled', 'signalled', 'fuelled', 'totalled', 'levelled',
    'channelled', 'focussed', 'focussing', 'benefitted', 'equalled',
  ].join('|') + ')\\b', 'i',
)

/** Strings that are values the code compares against, not words a reader reads. */
const VALUES = new Set(['standardised', 'cancelled'])

test('no British spelling appears in text a reader sees', () => {
  const offenders = visibleStrings()
    .filter(({ text }) => !(VALUES.has(text.trim().toLowerCase()) && !/\s/.test(text.trim())))
    .flatMap(({ file, line, text }) => {
      const hit = BRITISH.exec(text)
      return hit ? [`${file}:${line} "${hit[0]}"`] : []
    })
  assert.deepEqual(offenders, [])
})
