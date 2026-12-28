import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveSession } from '../desktop/live/session.mjs'
import { LocalLiveProtocol, LocalLiveSocket } from '../desktop/live/providers/local.mjs'

const SAMPLE_JPEG = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-frame-data-1').toString('base64')
const SAMPLE_JPEG_2 = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-frame-data-2').toString('base64')

function tick(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(predicate, timeoutMs = 2000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await tick(10)
  }
  throw Error('Timed out waiting for condition')
}

function createFakeSpeech() {
  const state = { pushCount: 0, lookahead: true, closed: false }
  let onSpeech = null
  const factory = (_dir, callback) => {
    onSpeech = callback
    return {
      push(samples) {
        state.pushCount += samples.length
      },
      setLookahead(value) {
        state.lookahead = value
      },
      close() {
        state.closed = true
      },
    }
  }
  return {
    state,
    factory,
    emit(text, final) {
      onSpeech?.(text, final)
    },
  }
}

async function connect(t, { plan, handlers = {}, protocol: extra = {} } = {}) {
  const fake = createFakeSpeech()
  const errors = []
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
  const liveHandlers = { onError: (message) => errors.push(message), ...handlers }
  const live = new LiveSession(
    {
      apiKey: 'local',
      protocol,
      model: 'offline-asr + test-vision',
      tagFrame: (image) => ({ image, scaleY: 1 }),
      Socket: LocalLiveSocket,
      frameIntervalMs: 200,
      maxFrameAgeMs: 5000,
    },
    liveHandlers,
  )
  if (!liveHandlers.onFreshFrame) {
    liveHandlers.onFreshFrame = () => live.sendFrame(SAMPLE_JPEG, { force: true })
  }
  t.after(() => live.close())
  await live.connect()
  return { live, fake, errors, protocol }
}

test('Local Live recognizes streamed speech on-device, streams frames, and executes frame-bound actions', async (t) => {
  const plans = []
  const entries = []
  const userTexts = []
  const modelTexts = []
  const audio = []
  let turnCompletes = 0
  const { live, fake, protocol } = await connect(t, {
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1 || plans.length === 3) return [{ name: 'click', x: 500, y: 500 }]
      return [{ name: 'done', text: '已点击保存' }]
    },
    handlers: {
      onTranscript: (entry) => {
        if (entry.role === 'model') modelTexts.push(entry.text)
        else userTexts.push(entry.text)
      },
      onAudioChunk: (chunk) => audio.push(chunk),
      onText: (entry) => modelTexts.push(entry.text),
      onState: (state) => {
        if (state.ready && !state.speaking) {
          // turnComplete is observable as a new turn after the finished reply.
          turnCompletes = Math.max(turnCompletes, Number(String(state.turnId).replace(/^t/, '')) || 0)
        }
      },
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
    },
  })

  const mic = new Float32Array(1600).fill(0.01)
  live.setMicActive(true)
  live.pushAudio(mic, 16000)
  await waitFor(() => fake.state.pushCount === 1600)
  assert.equal(fake.state.lookahead, false, 'streaming ASR should disable lookahead for low latency')

  live.setScreenSharing(true)
  assert(live.sendFrame(SAMPLE_JPEG, { force: true }), 'frame should be sent over the local loopback session')
  const frameId = live.frameContext.frameId
  assert(frameId)

  // Interim captions appear while the user is still speaking.
  fake.emit('点击保存', false)
  await waitFor(() => userTexts.includes('点击保存'))
  assert.equal(plans.length, 0, 'partial speech must not trigger a plan')

  fake.emit('点击保存按钮', true)
  await waitFor(() => turnCompletes >= 2)
  assert.equal(plans.length, 2)
  assert.equal(plans[0].goal, '点击保存按钮')
  assert.equal(plans[0].rounds, 1)
  assert.match(plans[0].image, /^data:image\/jpeg;base64,/)
  assert.equal(plans[0].frameId, frameId)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].goal, '点击保存按钮')
  assert.equal(entries[0].frameContext.frameId, frameId)
  assert.deepEqual(entries[0].actions, [{ name: 'click', x: 500, y: 500 }])
  assert.equal(entries[0].provider, 'local-live')
  assert.equal(plans[1].rounds, 2)
  assert.deepEqual(plans[1].history, [{ name: 'click', x: 500, y: 500 }])
  assert.equal(modelTexts.at(-1), '已点击保存')
  assert.equal(audio.length, 1)
  assert.equal(audio[0].sampleRate, 16000)
  assert.equal(protocol.busy, false)

  // A new utterance after a finished turn starts a fresh command and uses a new frame.
  live.sendFrame(SAMPLE_JPEG_2, { force: true })
  assert(live.frameContext)
  fake.emit('刷新', true)
  await waitFor(() => entries.length === 2)
  assert.equal(entries[1].frameContext.frameId, live.frameContext.frameId)
  assert.equal(live.status().provider, 'local')
})

test('Local Live freezes frame binding during a slow plan and refreshes after execution', async (t) => {
  let release
  let allowFreshAfterAction = false
  const plans = []
  const entries = []
  const texts = []
  const { live, fake, protocol } = await connect(t, {
    plan: async (task) => {
      plans.push(task)
      if (plans.length === 1) {
        return await new Promise((resolve) => {
          release = () => resolve([{ name: 'click', x: 400, y: 500 }])
        })
      }
      return [{ name: 'done', text: '完成' }]
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        allowFreshAfterAction = true
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
      onTranscript: (entry) => {
        if (entry.role === 'model') texts.push(entry.text)
      },
    },
  })
  live.handlers.onFreshFrame = () => {
    live.sendFrame(allowFreshAfterAction ? SAMPLE_JPEG_2 : SAMPLE_JPEG, { force: true })
  }
  live.setMicActive(true)
  live.setScreenSharing(true)
  live.sendFrame(SAMPLE_JPEG, { force: true })
  const boundFrameId = live.frameContext.frameId
  fake.emit('点击保存', true)
  await waitFor(() => plans.length === 1)

  // The screen keeps updating while the vision model is still planning.
  // Those updates must not rotate frameContext away from the frozen plan frame.
  assert.equal(live.sendFrame(SAMPLE_JPEG_2, { force: true }), null)
  assert.equal(live.frameContext.frameId, boundFrameId)
  assert.equal(protocol.acceptsFrame(), false)

  release()
  await waitFor(() => entries.length === 1)
  assert.equal(entries[0].frameContext.frameId, boundFrameId)
  assert.deepEqual(entries[0].actions, [{ name: 'click', x: 400, y: 500 }])

  // Only after the action outcome does the loop unfreeze and accept the
  // post-action screenshot for the next planning round.
  await waitFor(() => plans.length === 2)
  assert.equal(plans[0].image, SAMPLE_JPEG)
  assert.equal(plans[1].image, SAMPLE_JPEG_2)
  assert.notEqual(plans[1].frameId, boundFrameId)
  await waitFor(() => texts.includes('完成'))
  assert.equal(protocol.acceptsFrame(), true)
})

test('Local Live aborts in-flight planning on barge-in, uses a fresh frame, and suppresses TTS echo', async (t) => {
  let release
  const started = []
  const aborted = []
  const entries = []
  const modelTexts = []
  const { live, fake, protocol } = await connect(t, {
    plan: async (task) => {
      started.push(task)
      return await new Promise((resolve, reject) => {
        release = () => resolve([{ name: 'done', text: '完成' }])
        task.signal.addEventListener('abort', () => {
          aborted.push(task.goal)
          reject(Error('aborted'))
        })
      })
    },
    handlers: {
      onProposeActions: async (entry) => {
        entries.push(entry)
        return { status: 'executed', executed: true, executedActions: entry.actions }
      },
      onTranscript: (entry) => {
        if (entry.role === 'model') modelTexts.push(entry.text)
      },
    },
  })

  live.setMicActive(true)
  live.setScreenSharing(true)
  live.sendFrame(SAMPLE_JPEG, { force: true })
  fake.emit('打开设置', true)
  await waitFor(() => started.length === 1)
  assert.equal(entries.length, 0)

  // Barge in with a replacement command while the first plan is still running.
  fake.emit('换个任务', true)
  await waitFor(() => started.length >= 2)
  assert.equal(aborted.includes('打开设置'), true)
  assert.equal(started.at(-1).goal, '换个任务')
  release()
  await waitFor(() => protocol.busy === false)
  await waitFor(() => modelTexts.includes('完成'))

  // The synthesized reply echoes back into ASR; it must not become a new command.
  fake.emit('完成', true)
  await tick(80)
  assert.equal(started.length, 2)
  assert.equal(entries.length, 0)
})

test('Local Live explains when screen sharing is off before planning anything', async (t) => {
  let planned = 0
  const texts = []
  const { live, fake } = await connect(t, {
    plan: async () => {
      planned++
      return [{ name: 'done', text: '完成' }]
    },
    handlers: {
      onTranscript: (entry) => texts.push(entry.text),
    },
  })
  fake.emit('帮我点保存', true)
  await tick(20)
  assert.equal(planned, 0)
  assert.equal(live.screenSharing, false)
  await waitFor(() => texts.some((text) => text.includes('请先开启共享画面')))
})

test('Local Live requires a speech pack and a planner at construction time', () => {
  assert.throws(
    () => new LocalLiveProtocol({ speech: {}, plan: async () => [] }),
    /离线语音包/,
  )
  assert.throws(
    () => new LocalLiveProtocol({ speech: { dir: 'voice' } }),
    /视觉规划器/,
  )
})