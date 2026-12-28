import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveSession } from '../desktop/live/session.mjs'
import { LocalLiveProtocol, LocalLiveSocket } from '../desktop/live/providers/local.mjs'

const SAMPLE_JPEG = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-frame-data-1').toString('base64')

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(predicate, timeoutMs = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await tick(10)
  }
  throw Error('Timed out waiting for condition')
}

function sine(ms, sampleRate = 16000, amplitude = 0.08, freq = 300) {
  const out = new Float32Array(Math.round((sampleRate * ms) / 1000))
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude
  return out
}

function createFakeSpeech({ softDrain } = {}) {
  const state = { pushes: 0, lookahead: true, softDrains: 0 }
  let onSpeech = null
  const factory = (_dir, callback) => {
    onSpeech = callback
    return {
      push(samples) {
        state.pushes += samples.length
      },
      setLookahead(value) {
        state.lookahead = value
      },
      softDrain: softDrain
        ? () => {
            state.softDrains += 1
            return softDrain(state.softDrains)
          }
        : undefined,
      close() {},
    }
  }
  return { state, factory, emit: (text, final) => onSpeech?.(text, final) }
}

async function connect(t, { plan, handlers = {}, extra = {}, fake: providedFake } = {}) {
  const fake = providedFake || createFakeSpeech()
  const protocol = new LocalLiveProtocol({
    speech: { dir: 'voice-test', pack: 'zh-en', language: 'auto' },
    speechFactory: fake.factory,
    plan,
    synth: async () => Buffer.alloc(320, 1),
    platform: 'win32',
    stepDelayMs: 0,
    frameWaitMs: 300,
    ...extra,
  })
  const live = new LiveSession(
    {
      apiKey: 'local',
      protocol,
      model: 'offline-asr + test-vision',
      tagFrame: (image) => ({ image, scaleY: 1 }),
      Socket: LocalLiveSocket,
      frameIntervalMs: 5000,
      maxFrameAgeMs: 20000,
    },
    { onFreshFrame: () => live.sendFrame(SAMPLE_JPEG, { force: true }), ...handlers },
  )
  t.after(() => live.close())
  await live.connect()
  live.setScreenSharing(true)
  live.sendFrame(SAMPLE_JPEG, { force: true })
  return { live, fake, protocol }
}

test('Local Live waits for softDrain before fallback-dispatching a partial', async (t) => {
  let releaseDrain
  const fake = createFakeSpeech({
    softDrain: () => new Promise((resolve) => { releaseDrain = () => resolve(true) }),
  })
  const plans = []
  const { live, protocol } = await connect(t, {
    fake,
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'done', text: '完成' }]
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存', false)
  await tick(40)
  protocol.pushPcm(new Float32Array(16000 * 0.6))
  await waitFor(() => fake.state.softDrains === 1)
  assert.equal(protocol.working, true, 'the HUD must switch to working while the ASR tail is draining')
  await tick(360)
  assert.equal(plans.length, 0, 'must not plan the partial before softDrain finishes')
  fake.emit('点击保存按钮', true)
  releaseDrain()
  await waitFor(() => plans.length === 1)
  assert.equal(plans[0].goal, '点击保存按钮')
})

test('Local Live merges a clause final across a short natural pause', async (t) => {
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'click', x: 10, y: 20 }]
    },
    handlers: { onProposeActions: async (entry) => { entries.push(entry); return { status: 'executed', executed: true, executedActions: entry.actions } } },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存按钮', true)
  await tick(300)
  assert.equal(plans.length, 0, 'final arriving while user still speaks must wait for next endpoint')
  fake.emit('然后确认', false)
  fake.emit('然后确认', true)
  await tick(80)
  assert.equal(plans.length, 0)
  protocol.pushPcm(new Float32Array(16000 * 0.6))
  await waitFor(() => entries.length === 1)
  assert.equal(plans.length, 1)
  assert.match(plans[0].goal, /点击保存按钮.*然后确认/)
})

test('Local Live starts speculative planning during partial speech and reuses it on final', async (t) => {
  const plans = []
  const entries = []
  const states = []
  const { live, fake, protocol } = await connect(t, {
    extra: { speculative: true, speculativeDelayMs: 45, finalCoalesceMs: 15 },
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onState: (state) => states.push(state),
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(240))
  fake.emit('点击保存', false)
  await tick(25)
  fake.emit('点击保存按钮', false)
  await waitFor(() => plans.length === 1)
  assert.equal(plans[0].goal, '点击保存按钮', 'streaming partials must not starve speculative planning')
  assert.equal(plans[0].speculative, true)
  assert.equal(plans[0].rounds, 1)
  assert(states.some((state) => state.working === true), 'working state must be reported to the HUD during planning')
  await tick(15)
  fake.emit('点击保存按钮', true)
  protocol.pushPcm(new Float32Array(16000 * 0.5))
  await waitFor(() => entries.length === 1)
  assert.equal(plans.length, 1, 'final must reuse the pinned speculative plan without another vision call')
  assert.equal(entries[0].actions[0].name, 'click')
  await waitFor(() => states.at(-1)?.working === false)
})

test('Local Live commits a stable ready speculative plan before ASR final or VAD endpoint', async (t) => {
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 30,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存按钮', false)
  await waitFor(() => entries.length === 1, 1500)
  assert.equal(plans.length, 1)
  assert.equal(plans[0].speculative, true)
  assert.equal(plans[0].goal, '点击保存按钮')
  assert.equal(entries[0].actions[0].name, 'click')
  assert.equal(protocol.vad.speechActive, true, 'must begin executing while the user is still in the utterance')
  const epoch = protocol.taskEpoch
  fake.emit('点击保存按钮', true)
  await tick(120)
  assert.equal(entries.length, 1, 'late final must not execute the same command twice')
  assert.equal(plans.length, 1)
  assert.equal(protocol.taskEpoch, epoch)
})

test('Local Live absorbs a spoken continuation during early execution and plans it with executed history', async (t) => {
  let releaseFirst
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 25,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1) return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
      return [{ name: 'done', text: '已确认' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        if (entries.length === 1) await new Promise((resolve) => { releaseFirst = resolve })
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存按钮', false)
  await waitFor(() => entries.length === 1)
  const epoch = protocol.taskEpoch
  assert.equal(entries[0].abortController.signal.aborted, false)
  fake.emit('点击保存按钮然后确认', false)
  await tick(50)
  fake.emit('点击保存按钮然后确认', true)
  await tick(50)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].abortController.signal.aborted, false, 'same-utterance continuation must not cancel early execution')
  assert.equal(protocol.taskEpoch, epoch)
  releaseFirst()
  await waitFor(() => plans.length === 2)
  assert.equal(plans[1].goal, '点击保存按钮然后确认')
  assert.equal(plans[1].history.length, 1)
  assert.equal(plans[1].history[0].name, 'click')
  await waitFor(() => protocol.working === false)
})

test('Local Live never aborts an in-flight click for unrelated ASR speech; it runs that speech afterwards', async (t) => {
  let releaseFirst
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 25,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        if (entries.length === 1) await new Promise((resolve) => { releaseFirst = resolve })
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存按钮', false)
  await waitFor(() => entries.length === 1)
  const firstAbort = entries[0].abortController.signal
  fake.emit('你为什么累', false)
  fake.emit('你为什么累，你哪里累', true)
  await tick(120)
  assert.equal(entries[0].abortController.signal.aborted, false, 'trailing speech must not cancel the in-flight click')
  assert.equal(entries.length, 1)
  assert.equal(plans.length, 1)
  releaseFirst()
  await waitFor(() => plans.length === 2)
  assert.equal(plans[1].goal, '你为什么累，你哪里累')
  await waitFor(() => entries.length === 2)
})

test('Local Live grows an early label without replaying the action and still runs the next clause', async (t) => {
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 25,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1) return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
      return [{ name: 'click', x: 30, y: 40 }, { name: 'done', text: '已确认' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存', false)
  await waitFor(() => entries.length === 1)
  fake.emit('点击保存按', false)
  fake.emit('点击保存按钮', false)
  fake.emit('点击保存按钮', true)
  await tick(100)
  assert.equal(entries.length, 1, 'a longer label must not replay the already executed click')
  assert.equal(plans.length, 1)
  fake.emit('然后', false)
  fake.emit('然后确认', false)
  fake.emit('然后确认', true)
  protocol.pushPcm(new Float32Array(16000 * 0.4))
  await waitFor(() => plans.length === 2)
  assert.equal(plans[1].goal, '点击保存按钮然后确认')
  assert.equal(plans[1].history.length, 1)
  assert.equal(plans[1].history[0].name, 'click')
  await waitFor(() => entries.length === 2)
  assert.deepEqual(entries[1].actions[0], { name: 'click', x: 30, y: 40 })
})

test('Local Live executes the first clause of a ready prefix plan and plans the rest with history', async (t) => {
  const plans = []
  const entries = []
  const { live, fake, protocol } = await connect(t, {
    extra: { speculative: true, speculativeDelayMs: 10, finalCoalesceMs: 10 },
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1) return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
      return [{ name: 'done', text: '已确认' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(240))
  fake.emit('点击保存按钮', false)
  await waitFor(() => plans.length === 1)
  fake.emit('点击保存按钮然后确认', true)
  protocol.pushPcm(new Float32Array(16000 * 0.6))
  await waitFor(() => entries.length === 1)
  assert.equal(entries[0].actions.length, 1, 'first clause must execute alone without its done marker')
  assert.equal(entries[0].actions[0].name, 'click')
  await waitFor(() => plans.length === 2)
  assert.equal(plans[1].goal, '点击保存按钮然后确认')
  assert.equal(plans[1].history.length, 1)
  assert.equal(plans[1].history[0].name, 'click')
})

test('Local Live keeps an in-flight speculative request alive while the same utterance grows', async (t) => {
  const plans = []
  const entries = []
  let release
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 25,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1) await new Promise((resolve) => { release = resolve })
      return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存', false)
  await waitFor(() => plans.length === 1)
  fake.emit('点击保存按钮', false)
  await tick(40)
  fake.emit('点击保存按钮', false)
  await tick(40)
  assert.equal(plans[0].signal.aborted, false, 'growing partials must not abort the speculative vision request')
  release()
  await tick(30)
  fake.emit('点击保存按钮', true)
  protocol.pushPcm(new Float32Array(16000 * 0.5))
  await waitFor(() => entries.length === 1)
  assert.equal(entries[0].actions[0].name, 'click')
  assert.equal(entries[0].actions.length, 2, 'the ready plan executes without waiting for another vision round-trip')
})

test('Local Live lets a repeated new command barge in on an action in flight', async (t) => {
  let releaseFirst
  const plans = []
  const entries = []
  const interrupts = []
  const { live, fake, protocol } = await connect(t, {
    extra: {
      speculative: true,
      speculativeExec: true,
      speculativeDelayMs: 10,
      speculativeExecStableMs: 25,
      finalCoalesceMs: 10,
    },
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'click', x: 10, y: 20 }, { name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onInterrupt: (entry) => interrupts.push(entry.reason),
      onProposeActions: async (entry) => {
        entries.push(entry)
        if (entries.length === 1) await new Promise((resolve) => { releaseFirst = resolve })
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })
  live.setMicActive(true)
  protocol.pushPcm(sine(320))
  fake.emit('点击保存按钮', false)
  await waitFor(() => entries.length === 1)
  const firstEpoch = protocol.taskEpoch
  fake.emit('打开浏览器', false)
  await tick(130)
  fake.emit('打开浏览器', false)
  await waitFor(() => entries[0].abortController.signal.aborted === true)
  assert.equal(interrupts.includes('barge_in'), true)
  assert.equal(protocol.taskEpoch > firstEpoch, true)
  live.sendFrame(SAMPLE_JPEG, { force: true })
  await waitFor(() => entries.length === 2)
  assert.equal(entries[1].actions[0].name, 'click', 'the interrupting command is planned and executed as the replacement turn')
  releaseFirst?.()
})

test('Local Live mic testing reports transcripts without planning or executing actions', async (t) => {
  const plans = []
  const micTests = []
  const { live, fake, protocol } = await connect(t, {
    plan: async (task) => {
      plans.push(task)
      return [{ name: 'done', text: '完成' }]
    },
    handlers: { onMicTest: (entry) => micTests.push(entry) },
  })
  live.setMicActive(true)
  assert.equal(protocol.setMicTesting(true), true)
  fake.emit('测试一下', false)
  fake.emit('测试麦克风', true)
  await waitFor(() => micTests.some((entry) => entry.text === '测试麦克风' && entry.final === true))
  await tick(250)
  assert.equal(plans.length, 0)
  assert.equal(protocol.setMicTesting(false), false)
  fake.emit('打开设置', true)
  await waitFor(() => plans.length === 1)
  assert.equal(plans[0].goal, '打开设置')
})