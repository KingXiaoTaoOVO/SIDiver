import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MossOutputFilter,
  MossVlObserver,
  decodeFramePayload,
  healthUrlFor,
  normalizeMossEndpoint,
} from '../desktop/moss-vl.mjs'

class FakeWebSocket {
  constructor(url) {
    this.url = url
    this.sent = []
    this.closed = false
    this.listeners = new Map()
    FakeWebSocket.last = this
  }
  addEventListener(name, fn) {
    if (!this.listeners.has(name)) this.listeners.set(name, [])
    this.listeners.get(name).push(fn)
  }
  send(data) {
    this.sent.push(data)
  }
  close() {
    this.closed = true
    this.emit('close', { code: 1000 })
  }
  emit(name, event = {}) {
    for (const fn of [...(this.listeners.get(name) || [])]) fn(event)
  }
  open() {
    this.emit('open', {})
  }
  message(payload) {
    this.emit('message', { data: typeof payload === 'string' ? payload : JSON.stringify(payload) })
  }
}

const healthyFetch = async () => ({
  ok: true,
  json: async () => ({ status: 'ok', model_loaded: true, session_active: false }),
})

test('MOSS-VL endpoint normalization, health URL and image payload decoding', () => {
  assert.equal(normalizeMossEndpoint('http://127.0.0.1:8000'), 'ws://127.0.0.1:8000/v1/realtime')
  assert.equal(normalizeMossEndpoint('ws://192.168.1.9:8000/v1/realtime'), 'ws://192.168.1.9:8000/v1/realtime')
  assert.equal(normalizeMossEndpoint('https://moss.example.com/v1'), 'wss://moss.example.com/v1/realtime')
  assert.equal(normalizeMossEndpoint('javascript:alert(1)', 'ws://fallback/v1/realtime'), 'ws://fallback/v1/realtime')
  assert.equal(normalizeMossEndpoint('ws://user:pass@host/v1/realtime', 'ws://fallback/v1/realtime'), 'ws://fallback/v1/realtime')
  assert.equal(healthUrlFor('ws://127.0.0.1:8000/v1/realtime'), 'http://127.0.0.1:8000/health')
  assert.equal(healthUrlFor('wss://moss.example.com/v1/realtime'), 'https://moss.example.com/health')

  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
  assert.deepEqual(decodeFramePayload(`data:image/jpeg;base64,${bytes.toString('base64')}`), bytes)
  assert.deepEqual(decodeFramePayload(bytes), bytes)
  assert.deepEqual(decodeFramePayload(new Uint8Array(bytes)), bytes)
  assert.equal(decodeFramePayload('not-base64 !!!'), null)
  assert.equal(decodeFramePayload(''), null)
})

test('MossOutputFilter strips control tokens even when split across chunks and flushes only on boundaries', () => {
  const rounds = []
  const deltas = []
  const silences = []
  const filter = new MossOutputFilter({
    onRound: (text, reason) => rounds.push({ text, reason }),
    onDelta: (delta) => deltas.push(delta),
    onSilence: () => silences.push('silence'),
  })
  filter.push('<|round_start|>The screen shows a <code editor>')
  assert.equal(filter.text, 'The screen shows a <code editor>')
  filter.push('<|sil')
  filter.push('ence|>')
  assert.equal(rounds.length, 1)
  assert.deepEqual(rounds[0], { text: 'The screen shows a <code editor>', reason: 'silence' })
  assert.equal(silences.length, 1)
  // A standalone silence token completes an empty frame and creates no observation.
  filter.push('<|silence|>')
  filter.push('<|silence|>')
  assert.equal(rounds.length, 1)
  assert.equal(silences.length, 3)
  filter.push('A dialog <|assistant|>opens <|custom|>now<|round_')
  filter.push('end|>')
  assert.equal(rounds.length, 2)
  assert.deepEqual(rounds[1], { text: 'A dialog opens now', reason: 'round_end' })
  // A lone '<' that is not a token is preserved as visible text.
  filter.push('<not a tag<go>ok')
  filter.flush('test')
  assert.equal(rounds[2].text, '<not a tagok')
  assert.ok(deltas.length >= 2)
  // Silence without text produces no observation.
  const before = rounds.length
  filter.push('<|silence|><|round_start|> <|silence|>')
  assert.equal(rounds.length, before)
  // Unterminated token at end of stream is dropped rather than emitted.
  filter.push('tail<|sil')
  filter.flush('end')
  assert.equal(rounds.at(-1).text, 'tail')
})

test('MossVlObserver runs the official WebSocket session, sends timestamped frames, and emits observations', async () => {
  let clock = 10_000
  const statuses = []
  const observations = []
  const partials = []
  const observer = new MossVlObserver({
    endpoint: 'http://127.0.0.1:8000',
    prompt: 'Watch the screen and report changes',
    systemPrompt: 'You are a concise observer',
    WebSocketImpl: FakeWebSocket,
    fetchImpl: healthyFetch,
    now: () => clock,
    onStatus: (s) => statuses.push(s),
    onObservation: (o) => observations.push(o),
    onPartial: (p) => partials.push(p),
    readyTimeoutMs: 1000,
  })
  const startPromise = observer.start({ maxFramesPerSecond: 2 })
  assert.equal(observer.state, 'connecting')
  for (let i = 0; i < 6; i++) await Promise.resolve()
  const ws = FakeWebSocket.last
  assert.ok(ws, 'websocket should be created after a healthy probe')
  assert.equal(ws.url, 'ws://127.0.0.1:8000/v1/realtime')
  ws.open()
  const startFrame = JSON.parse(ws.sent[0])
  assert.equal(startFrame.type, 'start')
  assert.equal(startFrame.frame_queue_size, 256)
  assert.equal(startFrame.max_tokens_per_second, 12)
  assert.equal(startFrame.do_sample, false)
  assert.equal(startFrame.prompt, 'Watch the screen and report changes')
  assert.equal(startFrame.system_prompt, 'You are a concise observer')
  assert.equal(observer.state, 'connecting')
  ws.message({ type: 'ready' })
  const readyStatus = await startPromise
  assert.equal(readyStatus.state, 'ready')
  assert.equal(observer.status().connected, true)

  const frameBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
  assert.equal(observer.sendFrame(`data:image/jpeg;base64,${frameBytes.toString('base64')}`), true)
  assert.equal(observer.sendFrame(frameBytes, { timestamp: 0.25 }), true)
  const sentAfterFrames = ws.sent.slice(1)
  assert.equal(sentAfterFrames.length, 4)
  const header1 = JSON.parse(sentAfterFrames[0])
  assert.equal(header1.type, 'frame')
  assert.equal(header1.timestamp, 0)
  assert.deepEqual(sentAfterFrames[1], frameBytes)
  const header2 = JSON.parse(sentAfterFrames[2])
  assert.equal(header2.timestamp, 0.25)
  ws.message({ type: 'frame_ack', dropped_oldest: false, pending_frames: 1 })
  assert.equal(observer.status().framesAcked, 1)

  // Silent frames produce neither observations nor partial text.
  ws.message({ type: 'output', text: '<|round_start|><|sil' })
  ws.message({ type: 'output', text: 'ence|>' })
  assert.equal(observations.length, 0)
  ws.message({ type: 'output', text: '<|round_start|>A build error' })
  assert.ok(partials.some((p) => p.text === 'A build error'))
  ws.message({ type: 'output', text: ' dialog appeared.<|round_end|>' })
  assert.equal(observations.length, 1)
  assert.equal(observations[0].kind, 'proactive')
  assert.equal(observations[0].text, 'A build error dialog appeared.')

  // Prompted question marks the next observation as an answer.
  assert.equal(observer.ask('What is the error?'), true)
  const promptSent = JSON.parse(ws.sent.at(-1))
  assert.equal(promptSent.type, 'prompt')
  assert.equal(promptSent.text, 'What is the error?')
  ws.message({ type: 'prompt_ack' })
  ws.message({ type: 'output', text: '<|round_start|>It says module not found.<|round_end|>' })
  assert.equal(observations.length, 2)
  assert.equal(observations[1].kind, 'answer')
  assert.equal(observations[1].prompt, 'What is the error?')
  assert.equal(observations[1].text, 'It says module not found.')

  // Frame backpressure skips frames when the server stops acknowledging.
  for (let i = 0; i < 260; i++) observer.sendFrame(frameBytes, { timestamp: i + 1 })
  assert.ok(observer.status().framesSkipped > 0)

  ws.message({ type: 'session_end' })
  assert.equal(observer.status().state, 'error')
  assert.equal(observer.status().errorCode, 'session_end')

  observer.stop()
  assert.equal(observer.status().state, 'disconnected')
})

test('MossVlObserver.start reports actionable errors for reachable/health/model states', async () => {
  const base = {
    endpoint: 'ws://127.0.0.1:8000/v1/realtime',
    WebSocketImpl: FakeWebSocket,
    readyTimeoutMs: 200,
  }
  const unreachable = new MossVlObserver({
    ...base,
    fetchImpl: async () => {
      throw Object.assign(Error('connect ECONNREFUSED'), { name: 'Error' })
    },
  })
  const st1 = await unreachable.start()
  assert.equal(st1.state, 'error')
  assert.equal(st1.errorCode, 'server_unreachable')

  const loading = new MossVlObserver({
    ...base,
    fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'loading', model_loaded: false, session_active: false }) }),
  })
  const st2 = await loading.start()
  assert.equal(st2.errorCode, 'model_not_loaded')
  assert.equal(st2.health.reachable, true)
  assert.equal(st2.health.modelLoaded, false)

  const busy = new MossVlObserver({
    ...base,
    fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'ok', model_loaded: true, session_active: true }) }),
  })
  const st3 = await busy.start()
  assert.equal(st3.errorCode, 'session_busy')

  // Health check alone never throws and reports model_loaded.
  const healthOnly = new MossVlObserver({ ...base, fetchImpl: healthyFetch })
  const health = await healthOnly.checkHealth()
  assert.deepEqual(health, { reachable: true, ok: true, status: 'ok', modelLoaded: true, sessionActive: false })
  assert.equal(healthOnly.status().state, 'disconnected')
})