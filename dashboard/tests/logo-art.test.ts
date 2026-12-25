/* A logo is set on the tile it can be seen on. White artwork on a white tile is
   how Disney, IBM and Nike came to look like empty squares. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { readLogoArt, readable } from '../src/lib/logoArt'

const SIDE = 48
type Box = [left: number, top: number, right: number, bottom: number]

/** A transparent square with one filled box. */
function drawn(box: Box | null, rgb: [number, number, number] = [0, 0, 0]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SIDE * SIDE * 4)
  if (!box) return data
  for (let y = box[1]; y < box[3]; y += 1) {
    for (let x = box[0]; x < box[2]; x += 1) data.set([...rgb, 255], (y * SIDE + x) * 4)
  }
  return data
}

const CENTRE: Box = [8, 8, 40, 40]

test('white artwork is set on the dark tile', () => {
  assert.equal(readLogoArt(drawn(CENTRE, [255, 255, 255]), SIDE)?.plate, 'dark')
})

test('black and coloured artwork stays on the light tile', () => {
  assert.equal(readLogoArt(drawn(CENTRE, [0, 0, 0]), SIDE)?.plate, 'light')
  assert.equal(readLogoArt(drawn(CENTRE, [200, 30, 40]), SIDE)?.plate, 'light')
})

test('a file that paints its own background fills the tile as it is', () => {
  const art = readLogoArt(drawn([0, 0, SIDE, SIDE], [255, 255, 255]), SIDE)
  assert.deepEqual(art, { plate: 'light', bleed: true, scale: 1, x: 0, y: 0 })
})

test('empty margins are trimmed, up to a limit', () => {
  const small = readLogoArt(drawn([20, 20, 28, 28]), SIDE)
  assert.equal(small?.scale, 1.8, 'never blown up past its own pixels')
  const wide = readLogoArt(drawn([0, 20, SIDE, 28]), SIDE)
  assert.equal(wide?.scale, 1, 'a wordmark that already spans the tile is left alone')
})

test('off-centre artwork is moved to the middle', () => {
  const art = readLogoArt(drawn([0, 0, 32, 32]), SIDE)
  assert.ok(art && art.x > 0 && art.y > 0, 'drawn top left, so it moves right and down')
  // A sixth of the image off centre, enlarged 1.5 times, inside the 80% the
  // padding leaves: 20% of the tile.
  assert.equal(art?.x, 20)
  assert.equal(art?.y, 20)
  const centred = readLogoArt(drawn(CENTRE), SIDE)
  assert.equal(centred?.x, 0)
  assert.equal(centred?.y, 0)
})

test('an empty image says so, so the letters can stand in', () => {
  assert.equal(readLogoArt(drawn(null), SIDE), null)
})

test('only hosts that allow it are asked for their pixels', () => {
  assert.ok(readable('https://financialmodelingprep.com/image-stock/AAPL.png'))
  assert.ok(!readable('https://assets.parqet.com/logos/symbol/AAPL'))
  assert.ok(!readable('https://example.com/https://financialmodelingprep.com/x.png'))
})
