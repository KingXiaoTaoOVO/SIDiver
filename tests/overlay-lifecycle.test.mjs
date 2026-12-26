import test from 'node:test'
import assert from 'node:assert/strict'
import { createOverlayLifecycle } from '../desktop/overlay-lifecycle.mjs'

function fakeTimers() {
  let next = 1
  const timers = new Map()
  return {
    setTimer(fn, ms) {
      const id = next++
      timers.set(id, { fn, ms })
      return id
    },
    clearTimer(id) {
      timers.delete(id)
    },
    fire(id) {
      const job = timers.get(id)
      assert.ok(job, 'timer exists')
      timers.delete(id)
      job.fn()
    },
    pending: () => [...timers.values()],
  }
}

test('overlay hides when idle and only shows for real annotations, previews, pointers or control numbers', () => {
  const states = []
  const timers = fakeTimers()
  const lifecycle = createOverlayLifecycle({
    onChange: (visible) => states.push(visible),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  assert.equal(lifecycle.visible, false)
  // Visibility toggles from the capture guard never count as content.
  lifecycle.note({ name: 'overlayVisibility', hidden: true })
  lifecycle.note({ name: 'overlayVisibility', hidden: false })
  assert.equal(lifecycle.visible, false)
  assert.deepEqual(states, [])

  lifecycle.note({ name: 'mark', x: 200, y: 300 })
  assert.equal(lifecycle.visible, true)
  lifecycle.note({ name: 'clearPreview' })
  assert.equal(lifecycle.visible, true, 'persistent annotation survives clearPreview')

  lifecycle.note({ name: 'clear' })
  assert.equal(lifecycle.visible, false)

  lifecycle.note({ name: 'controlNumbers', items: [] })
  assert.equal(lifecycle.visible, false, 'an empty control number action clears the layer')
  lifecycle.note({ name: 'controlNumbers', items: [{ number: 1, x: 100, y: 100 }] })
  assert.equal(lifecycle.visible, true)
  lifecycle.note({ name: 'clearControlNumbers' })
  assert.equal(lifecycle.visible, false)

  lifecycle.note({ name: 'mark', x: 200, y: 300, preview: true })
  assert.equal(lifecycle.visible, true)
  lifecycle.note({ name: 'clearPreview' })
  assert.equal(lifecycle.visible, false, 'preview-only content hides after clearPreview')

  lifecycle.note({ name: 'pointer', state: 'aim', x: 500, y: 500 })
  assert.equal(lifecycle.visible, true)
  lifecycle.note({ name: 'pointer', state: 'clear' })
  assert.equal(lifecycle.visible, false)
  assert.deepEqual(states, [true, false, true, false, true, false, true, false])
})

test('transient click pointer hides itself after the fade window without hiding persistent marks', () => {
  const states = []
  let faded = 0
  const timers = fakeTimers()
  const lifecycle = createOverlayLifecycle({
    onChange: (visible) => states.push(visible),
    onPointerFade: () => faded++,
    clickFadeMs: 500,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  lifecycle.note({ name: 'pointer', state: 'click', x: 500, y: 500 })
  assert.equal(lifecycle.visible, true)
  assert.equal(timers.pending().length, 1)
  assert.equal(timers.pending()[0].ms, 500)
  timers.fire(1)
  assert.equal(faded, 1)
  assert.equal(lifecycle.visible, false)
  assert.equal(lifecycle.status().pointer, false)
  assert.deepEqual(states, [true, false])

  // A persistent annotation stays visible while the transient click clears.
  lifecycle.note({ name: 'arrow', x: 100, y: 100, x2: 300, y2: 300 })
  lifecycle.note({ name: 'pointer', state: 'click', x: 500, y: 500 })
  assert.equal(timers.pending().length, 1)
  timers.fire(2)
  assert.equal(lifecycle.visible, true)
  assert.equal(faded, 2)

  // A newer pointer action cancels the pending click fade.
  lifecycle.note({ name: 'pointer', state: 'aim', x: 520, y: 520 })
  lifecycle.note({ name: 'pointer', state: 'click', x: 520, y: 520 })
  assert.equal(timers.pending().length, 1)
  lifecycle.note({ name: 'pointer', state: 'aim', x: 530, y: 530 })
  assert.equal(timers.pending().length, 0)
  assert.equal(lifecycle.visible, true)
})

test('clear cancels a pending click timer and reset returns to a silent hidden state', () => {
  const timers = fakeTimers()
  let changes = 0
  const lifecycle = createOverlayLifecycle({
    onChange: () => changes++,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  lifecycle.note({ name: 'pointer', state: 'click' })
  assert.equal(timers.pending().length, 1)
  lifecycle.note({ name: 'clear' })
  assert.equal(timers.pending().length, 0)
  assert.equal(lifecycle.visible, false)

  lifecycle.note({ name: 'mark', x: 1, y: 1 })
  assert.equal(lifecycle.visible, true)
  const before = changes
  lifecycle.reset()
  assert.equal(lifecycle.visible, false)
  assert.equal(changes, before, 'reset must not fire a UI change callback while disposing')
})