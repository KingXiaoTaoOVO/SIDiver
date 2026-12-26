import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { LocalTts } from '../desktop/tts.mjs'
import {
  DEFAULT_STREAMVOX_MODEL,
  StreamVoxClient,
  normalizeStreamVoxDevice,
  normalizeStreamVoxModel,
  resolveStreamVoxPython,
  streamVoxModelInfo,
} from '../desktop/streamvox.mjs'

function fakeWorkerChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.stdin = new PassThrough()
  child.killed = false
  child.exitCode = null
  child.signalCode = null
  child.requests = []
  let buffer = ''
  child.stdin.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    let idx
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (!line) continue
      child.requests.push(JSON.parse(line))
      child.onRequest?.(JSON.parse(line))
    }
  })
  child.send = (payload) => child.stdout.write(JSON.stringify(payload) + '\n')
  child.kill = () => {
    child.killed = true
    child.exitCode = 0
    child.emit('exit', 0, null)
    return true
  }
  return child
}

test('StreamVox model/device normalization and runtime path resolution', () => {
  assert.equal(normalizeStreamVoxModel('moss-tts-nano-onnx'), 'moss-tts-nano-onnx')
  assert.equal(normalizeStreamVoxModel('qwen3-tts-clone-0.6b-gguf'), 'qwen3-tts-clone-0.6b-gguf')
  assert.equal(normalizeStreamVoxModel('breeze-tts-2-gguf'), DEFAULT_STREAMVOX_MODEL)
  assert.equal(normalizeStreamVoxModel('unknown'), DEFAULT_STREAMVOX_MODEL)
  assert.equal(normalizeStreamVoxDevice('GPU'), 'gpu')
  assert.equal(normalizeStreamVoxDevice('gpu:1'), 'gpu:1')
  assert.equal(normalizeStreamVoxDevice('metal; rm -rf'), 'auto')
  assert.equal(streamVoxModelInfo('qwen3-tts-clone-1.7b-gguf').needsReference, true)
  assert.equal(streamVoxModelInfo('moss-tts-nano-onnx').needsReference, false)
  assert.equal(streamVoxModelInfo('moss-tts-nano-onnx').license, 'Apache-2.0')

  const missing = resolveStreamVoxPython({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Local' }, homedir: 'C:\\Users\\u', exists: () => false })
  assert.equal(missing.path, null)
  assert.match(missing.expected, /streamvox-venv[\\/]Scripts[\\/]python\.exe$/)
  const found = resolveStreamVoxPython({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Local' }, homedir: 'C:\\Users\\u', exists: (p) => p.endsWith('python.exe') })
  assert.match(found.path, /C:\\Local\\SIDiver\\streamvox-venv\\Scripts\\python\.exe$/)
  const explicitMissing = resolveStreamVoxPython({ platform: 'win32', env: { SIDIVER_STREAMVOX_PYTHON: 'D:\\custom\\python.exe' }, exists: () => false })
  assert.equal(explicitMissing.path, null)
  assert.equal(explicitMissing.source, 'env_missing')
})

test('StreamVoxClient speaks via JSON protocol, streams chunks, forwards telemetry, and ignores late chunks after cancel', async () => {
  const child = fakeWorkerChild()
  let spawned = null
  const states = []
  const client = new StreamVoxClient({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Local' },
    homedir: 'C:\\Users\\u',
    exists: () => true,
    spawnImpl: (command, args, options) => {
      spawned = { command, args, options }
      return child
    },
    workerScript: 'streamvox_worker.py',
    onState: (s) => states.push(s),
    readyTimeoutMs: 2000,
    cancelKillMs: 500,
  })
  assert.equal(client.status().configured, true)
  const probePromise = client.probe()
  child.send({ type: 'ready', version: '3.1.2' })
  const probe = await probePromise
  assert.equal(probe.ready, true)
  assert.equal(probe.version, '3.1.2')
  assert.equal(spawned.command, 'C:\\Local\\SIDiver\\streamvox-venv\\Scripts\\python.exe')
  assert.deepEqual(spawned.args, ['streamvox_worker.py'])
  assert.equal(spawned.options.env.STREAMVOX_HOME, 'C:\\Local\\SIDiver\\streamvox')
  assert.equal(spawned.options.env.SKYDIVE_API_KEY, undefined)
  await Promise.resolve()
  assert.deepEqual(child.requests.map((r) => r.type), ['probe'])

  const chunks = []
  let done = null
  let statusStage = ''
  const id = client.speak(
    { text: '你好世界', lang: 'zh' },
    {
      onChunk: (c) => chunks.push(c),
      onDone: (r) => (done = r),
      onStatus: (s) => (statusStage = s.stage),
      onError: (e) => assert.fail(e),
    },
  )
  await Promise.resolve()
  const synth = child.requests.find((r) => r.type === 'synthesize')
  assert.equal(synth.id, id)
  assert.equal(synth.model, 'moss-tts-nano-onnx')
  assert.equal(synth.language, 'zh')
  child.send({ type: 'status', id, stage: 'synthesizing' })
  child.send({ type: 'chunk', id, sampleRate: 48000, pcm: 'AAAA' })
  child.send({ type: 'chunk', id, sampleRate: 48000, pcm: 'AQAC' })
  child.send({ type: 'done', id, cancelled: false, chunks: 2, samples: 3, sampleRate: 48000, telemetry: { first_chunk_ms: 18 } })
  await Promise.resolve()
  assert.equal(statusStage, 'synthesizing')
  assert.deepEqual(chunks, [
    { pcm: 'AAAA', sampleRate: 48000 },
    { pcm: 'AQAC', sampleRate: 48000 },
  ])
  assert.equal(done.chunks, 2)
  assert.equal(done.telemetry.first_chunk_ms, 18)
  assert.equal(client.status().lastTelemetry.first_chunk_ms, 18)

  // Cancel ignores late chunks from the cancelled request id.
  let lateChunks = 0
  const secondId = client.speak({ text: '另一句', lang: 'zh' }, { onChunk: () => lateChunks++, onDone: () => {}, onError: () => {} })
  await Promise.resolve()
  assert.equal(client.cancel('replace'), true)
  assert.equal(child.requests.at(-1).type, 'cancel')
  assert.equal(child.requests.at(-1).id, secondId)
  child.send({ type: 'chunk', id: secondId, sampleRate: 48000, pcm: 'AAAA' })
  child.send({ type: 'done', id: secondId, cancelled: true })
  await Promise.resolve()
  assert.equal(lateChunks, 0)
  client.dispose()
  assert.ok(states.length > 0)
})

test('StreamVoxClient surfaces worker errors and worker exit to the active synthesis', async () => {
  const child = fakeWorkerChild()
  const client = new StreamVoxClient({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Local' },
    exists: () => true,
    spawnImpl: () => child,
    workerScript: 'streamvox_worker.py',
    readyTimeoutMs: 2000,
  })
  const probePromise = client.probe()
  child.send({ type: 'ready', version: '3.1.2' })
  await probePromise
  let error = null
  client.speak({ text: 'hello', lang: 'en' }, { onError: (e) => (error = e) })
  await Promise.resolve()
  const id = child.requests.at(-1).id
  child.send({ type: 'error', id, code: 'reference_required', message: 'reference audio missing' })
  await Promise.resolve()
  assert.equal(error.code, 'reference_required')
  assert.match(error.message, /reference audio missing/)

  let exitError = null
  client.speak({ text: 'again', lang: 'en' }, { onError: (e) => (exitError = e) })
  await Promise.resolve()
  child.emit('exit', 1, null)
  assert.equal(exitError.code, 'worker_exited')
  assert.equal(client.status().ready, false)
})

test('StreamVoxClient reports a missing runtime without spawning', async () => {
  let spawnCalls = 0
  const client = new StreamVoxClient({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Local' },
    homedir: 'C:\\Users\\u',
    exists: () => false,
    spawnImpl: () => {
      spawnCalls++
      return fakeWorkerChild()
    },
  })
  const status = await client.probe()
  assert.equal(status.ready, false)
  assert.equal(status.error, 'missing_runtime')
  assert.equal(spawnCalls, 0)
})

test('LocalTts prefers StreamVox, gates mic until renderer playback ends, and falls back to the system voice on early failure', async () => {
  class FakeNeural {
    constructor() {
      this.statusObj = {
        configured: true,
        ready: true,
        version: '3.1.2',
        model: 'moss-tts-nano-onnx',
        device: 'auto',
        referenceAudio: false,
        error: null,
        lastError: null,
      }
      this.requests = []
      this.handlers = null
      this.cancelled = null
    }
    status() {
      return { ...this.statusObj }
    }
    probe() {
      return Promise.resolve(this.status())
    }
    setConfig(patch) {
      if (patch.model) this.statusObj.model = patch.model
      if (patch.device) this.statusObj.device = patch.device
    }
    speak(req, handlers) {
      this.requests.push(req)
      this.handlers = handlers
      return req.id
    }
    cancel(reason) {
      this.cancelled = reason
      return true
    }
    dispose() {}
  }
  const neural = new FakeNeural()
  const systemChildren = []
  const fakeExec = async () => ({ stdout: 'Microsoft Huihui Desktop|zh-CN\r\n', stderr: '' })
  const fakeSpawn = () => {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.exitCode = null
    child.signalCode = null
    child.kill = () => true
    systemChildren.push(child)
    queueMicrotask(() => child.emit('spawn'))
    return child
  }
  const events = { starts: 0, chunks: [], stops: [], states: [] }
  let clock = 1000
  const tts = new LocalTts({
    platform: 'win32',
    env: {},
    exec: fakeExec,
    spawnImpl: fakeSpawn,
    enabled: true,
    language: 'zh',
    now: () => clock,
    neural,
    neuralMode: 'auto',
    onStart: () => events.starts++,
    onState: (s) => events.states.push(s),
    onNeuralChunk: (chunk) => events.chunks.push(chunk),
    onNeuralStop: (info) => events.stops.push(info),
  })
  const info = await tts.probe()
  assert.equal(info.available, true)
  assert.equal(info.engine, 'streamvox')
  const accepted = await tts.speak('已完成，已换成日落')
  assert.equal(accepted, true)
  assert.equal(neural.requests.length, 1)
  assert.equal(neural.requests[0].model, 'moss-tts-nano-onnx')
  neural.handlers.onChunk({ pcm: 'AAAA', sampleRate: 48000 })
  assert.equal(events.starts, 1)
  assert.equal(events.chunks.length, 1)
  assert.equal(events.chunks[0].sampleRate, 48000)
  assert.equal(tts.status().speaking, true)
  assert.equal(tts.isGatingMic(), true)
  neural.handlers.onDone({ cancelled: false, chunks: 1, samples: 48000, sampleRate: 48000, telemetry: { first_chunk_ms: 20 } })
  assert.equal(events.stops.at(-1).reason, 'done')
  // Main process must hold the turn until the renderer reports playback end.
  assert.equal(tts.status().speaking, true)
  assert.equal(tts.notifyNeuralPlaybackEnded(events.chunks[0].sessionId), true)
  assert.equal(tts.status().speaking, false)
  clock += 5000
  assert.equal(tts.isGatingMic(), false)

  // Stop cancels an in-flight neural synthesis immediately.
  await tts.speak('第二句')
  neural.handlers.onChunk({ pcm: 'AAAA', sampleRate: 48000 })
  assert.equal(tts.stop('manual'), true)
  assert.equal(neural.cancelled, 'manual')
  assert.equal(events.stops.at(-1).reason, 'manual')
  assert.equal(tts.status().speaking, false)

  // Early neural error in auto mode falls back to the system voice without user impact.
  await tts.speak('第三句')
  neural.handlers.onError(Object.assign(Error('boom'), { code: 'synthesis_failed' }))
  assert.equal(systemChildren.length, 1)
  await Promise.resolve()
  assert.equal(tts.status().speaking, true)
  assert.equal(tts.status().engine, 'streamvox')
  tts.dispose()
})

test('LocalTts streamvox-only mode reports unavailable while runtime is missing', async () => {
  const fakeExec = async () => ({ stdout: 'Microsoft Huihui Desktop|zh-CN\r\n', stderr: '' })
  const tts = new LocalTts({
    platform: 'win32',
    env: {},
    exec: fakeExec,
    enabled: true,
    neural: null,
    neuralMode: 'streamvox',
  })
  const info = await tts.probe()
  assert.equal(info.available, false)
  assert.equal(info.reason, 'missing_runtime')
  assert.equal(await tts.speak('你好'), false)
})