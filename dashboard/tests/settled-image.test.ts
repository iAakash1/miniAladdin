/* A logo that arrives before the page's code does must still replace the
   placeholder letters. This is the state every server-drawn page starts in. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { settledImage } from '../src/lib/settledImage'

const tick = () => new Promise((done) => setTimeout(done, 0))

function watch(complete: boolean, decode: () => Promise<void>) {
  const said: string[] = []
  const stop = settledImage({ complete, decode }, () => said.push('ready'), () => said.push('failed'))
  return { said, stop }
}

test('an image that already arrived is reported ready', async () => {
  const { said } = watch(true, () => Promise.resolve())
  await tick()
  assert.deepEqual(said, ['ready'])
})

test('an image that already failed is reported failed', async () => {
  const { said } = watch(true, () => Promise.reject(new Error('broken')))
  await tick()
  assert.deepEqual(said, ['failed'])
})

test('an image still on its way is left to its own events', async () => {
  const { said, stop } = watch(false, () => Promise.resolve())
  await tick()
  assert.deepEqual(said, [])
  assert.equal(stop, undefined)
})

test('a page with no image has nothing to watch', () => {
  assert.equal(settledImage(null, () => assert.fail('ready'), () => assert.fail('failed')), undefined)
})

test('nothing is reported once the page has moved on', async () => {
  const { said, stop } = watch(true, () => Promise.resolve())
  stop?.()
  await tick()
  assert.deepEqual(said, [])
})
