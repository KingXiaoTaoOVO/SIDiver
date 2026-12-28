// Owner-scoped microphone capture. Each consumer ("local-mic", "live", ...)
// owns an independent MediaStream + AudioContext so opening or closing global
// dictation can never stop the realtime Live microphone (and vice versa).
const sessions = new Map()
const runs = new Map()
const stopTracks = (s) => s?.getTracks().forEach((t) => t.stop())

const DEFAULT_OWNER = 'local-mic'
function ownerKey(owner) {
  return typeof owner === 'string' && owner.trim() ? owner.trim() : DEFAULT_OWNER
}

// AudioWorklet.addModule rejects file:// URLs under Electron's file loader.
// Keep the processor source inline so microphone capture works in the packaged app.
const MICROPHONE_WORKLET_SOURCE = `class Microphone extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(Math.floor(sampleRate / 100))
    this.at = 0
  }
  process(inputs) {
    const samples = inputs[0]?.[0]
    if (samples)
      for (const sample of samples) {
        this.buffer[this.at++] = sample
        if (this.at === this.buffer.length) {
          this.port.postMessage(this.buffer)
          this.at = 0
        }
      }
    return true
  }
}
registerProcessor('microphone', Microphone)`

const BASE_AUDIO_CONSTRAINTS = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

const FALLBACK_ERRORS = new Set([
  'OverconstrainedError',
  'NotFoundError',
  'ConstraintNotSatisfiedError',
])

function normalizeDeviceId(deviceId) {
  if (typeof deviceId !== 'string') return ''
  const trimmed = deviceId.trim()
  return !trimmed || trimmed === 'default' ? '' : trimmed
}

function audioConstraints(deviceId, options = {}) {
  const id = normalizeDeviceId(deviceId)
  const dsp = {
    ...BASE_AUDIO_CONSTRAINTS,
    echoCancellation: options.echoCancellation !== false,
    noiseSuppression: options.noiseSuppression !== false,
    autoGainControl: options.autoGainControl !== false,
  }
  return id ? { ...dsp, deviceId: { exact: id } } : { ...dsp }
}

function isUnavailableDeviceError(error) {
  return FALLBACK_ERRORS.has(error?.name)
}

function stopSession(owner) {
  const session = sessions.get(owner)
  if (!session) return
  sessions.delete(owner)
  stopTracks(session.stream)
  try {
    session.context?.close?.().catch?.(() => {})
  } catch {}
}

export async function listMicrophones(mediaDevices = globalThis.navigator?.mediaDevices) {
  if (typeof mediaDevices?.enumerateDevices !== 'function') return []
  let devices
  try {
    devices = await mediaDevices.enumerateDevices()
  } catch {
    return []
  }
  if (!Array.isArray(devices)) return []
  const seen = new Set()
  const inputs = []
  for (const device of devices) {
    if (!device || device.kind !== 'audioinput') continue
    const deviceId = normalizeDeviceId(device.deviceId)
    if (!deviceId || seen.has(deviceId)) continue
    seen.add(deviceId)
    inputs.push({
      deviceId,
      label: typeof device.label === 'string' ? device.label.trim() : '',
    })
  }
  return inputs
}

// Stop only the named owner. Unqualified calls keep the historical behavior of
// closing the global dictation microphone without touching the Live stream.
export function endMic(owner = DEFAULT_OWNER) {
  const key = ownerKey(owner)
  runs.set(key, (runs.get(key) || 0) + 1)
  stopSession(key)
}

export function endAllMics() {
  const keys = new Set([DEFAULT_OWNER, ...sessions.keys(), ...runs.keys()])
  for (const key of keys) endMic(key)
}

export async function openMic(rate, options = {}) {
  const owner = ownerKey(options?.owner)
  const run = (runs.get(owner) || 0) + 1
  runs.set(owner, run)
  stopSession(owner)
  const active = () => runs.get(owner) === run
  const id = normalizeDeviceId(options?.deviceId)
  let stream
  let fallbackError = null
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints(id, options),
      video: false,
    })
  } catch (error) {
    if (!active()) return
    if (!id || !isUnavailableDeviceError(error)) throw error
    fallbackError = error
    stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints('', options),
      video: false,
    })
  }
  if (!active()) {
    stopTracks(stream)
    return
  }
  if (fallbackError) options?.onFallback?.(id, fallbackError)
  let context
  let processor
  try {
    context = new AudioContext({ sampleRate: rate })
    let moduleUrl = new URL('./audio-worklet.js', import.meta.url)
    let objectUrl = ''
    if (typeof Blob === 'function' && typeof URL.createObjectURL === 'function') {
      objectUrl = URL.createObjectURL(new Blob([MICROPHONE_WORKLET_SOURCE], { type: 'application/javascript' }))
      moduleUrl = objectUrl
    }
    try {
      await context.audioWorklet.addModule(moduleUrl)
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    if (!active()) {
      stopTracks(stream)
      try {
        context.close().catch(() => {})
      } catch {}
      return
    }
    const source = context.createMediaStreamSource(stream)
    processor = new AudioWorkletNode(context, 'microphone', { numberOfOutputs: 1, channelCount: 1 })
    const silent = context.createGain()
    silent.gain.value = 0
    processor.port.onmessage = ({ data }) => {
      if (!active() || sessions.get(owner)?.context !== context) return
      if (options.onSamples) options.onSamples(data)
      if (options.manualSend !== true && options.sendToMain !== false) window.sky.audio(data)
    }
    const [track] = stream.getAudioTracks()
    if (track) {
      track.onended = options.onEnded ?? (() => {
        if (owner === 'live') window.sky.call?.('liveStop')
        else window.sky.call('mic', false)
      })
    }
    source.connect(processor).connect(silent).connect(context.destination)
    await context.resume()
    if (!active()) {
      stopTracks(stream)
      try {
        context.close().catch(() => {})
      } catch {}
      return
    }
    sessions.set(owner, { stream, context, processor })
    return true
  } catch (error) {
    stopTracks(stream)
    try {
      context?.close?.().catch?.(() => {})
    } catch {}
    throw error
  }
}