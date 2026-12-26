// StreamVox local neural streaming TTS client.
// The Python sidecar (streamvox_worker.py) streams PCM16LE chunks over a
// newline-delimited JSON protocol; this module turns it into a small,
// testable adapter consumed by LocalTts and the Electron renderer.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir as osHomedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_STREAMVOX_MODEL = 'moss-tts-nano-onnx'
export const STREAMVOX_WORKER_PATH = fileURLToPath(new URL('./streamvox_worker.py', import.meta.url))

export const STREAMVOX_MODELS = Object.freeze([
  {
    id: 'moss-tts-nano-onnx',
    label: 'MOSS-TTS-Nano · 100M 极速离线',
    short: 'MOSS-TTS-Nano',
    license: 'Apache-2.0',
    needsReference: false,
    hardware: 'CPU / 2 GB VRAM',
    sampleRate: 48000,
  },
  {
    id: 'qwen3-tts-clone-0.6b-gguf',
    label: 'Qwen3-TTS 0.6B 声音克隆',
    short: 'Qwen3-TTS 0.6B',
    license: 'Apache-2.0',
    needsReference: true,
    hardware: '3 GB VRAM / 5 GB RAM',
    sampleRate: 24000,
  },
  {
    id: 'qwen3-tts-clone-1.7b-gguf',
    label: 'Qwen3-TTS 1.7B 高质量克隆',
    short: 'Qwen3-TTS 1.7B',
    license: 'Apache-2.0',
    needsReference: true,
    hardware: '4 GB VRAM / 6 GB RAM',
    sampleRate: 24000,
  },
])

const MODEL_IDS = new Set(STREAMVOX_MODELS.map((m) => m.id))
const DEVICE_RE = /^(auto|cpu|gpu(?::\d{1,2})?)$/i

export function normalizeStreamVoxModel(value, fallback = DEFAULT_STREAMVOX_MODEL) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return MODEL_IDS.has(raw) ? raw : fallback
}

export function normalizeStreamVoxDevice(value, fallback = 'auto') {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return DEVICE_RE.test(raw) ? raw : fallback
}

export function streamVoxModelInfo(model) {
  return STREAMVOX_MODELS.find((m) => m.id === model) || STREAMVOX_MODELS[0]
}

export function streamVoxHome({ platform = process.platform, env = process.env, homedir = osHomedir() } = {}) {
  if (env.STREAMVOX_HOME?.trim()) return env.STREAMVOX_HOME.trim()
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA?.trim() || join(homedir, 'AppData', 'Local')
    return join(base, 'SIDiver', 'streamvox')
  }
  if (platform === 'darwin') return join(homedir, 'Library', 'Application Support', 'SIDiver', 'streamvox')
  return join(env.XDG_DATA_HOME?.trim() || join(homedir, '.local', 'share'), 'SIDiver', 'streamvox')
}

export function resolveStreamVoxPython({
  platform = process.platform,
  env = process.env,
  homedir = osHomedir(),
  exists = existsSync,
} = {}) {
  const explicit = env.SIDIVER_STREAMVOX_PYTHON?.trim() || env.STREAMVOX_PYTHON?.trim()
  if (explicit) return exists(explicit) ? { path: explicit, source: 'env' } : { path: null, source: 'env_missing', expected: explicit }
  const candidates = []
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA?.trim() || join(homedir, 'AppData', 'Local')
    candidates.push(join(base, 'SIDiver', 'streamvox-venv', 'Scripts', 'python.exe'))
    candidates.push(join(base, 'Programs', 'SIDiver', 'streamvox-venv', 'Scripts', 'python.exe'))
  } else if (platform === 'darwin') {
    candidates.push(join(homedir, 'Library', 'Application Support', 'SIDiver', 'streamvox-venv', 'bin', 'python'))
  } else {
    const dataHome = env.XDG_DATA_HOME?.trim() || join(homedir, '.local', 'share')
    candidates.push(join(dataHome, 'SIDiver', 'streamvox-venv', 'bin', 'python'))
  }
  for (const path of candidates) {
    if (exists(path)) return { path, source: 'managed' }
  }
  return { path: null, source: 'missing', expected: candidates[0] }
}

function sidecarEnv(env, home) {
  // Pass only the variables the Python runtime/model downloader needs.
  // Never forward API keys or unrelated credentials to the worker.
  const keep = [
    'PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'COMSPEC', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR',
    'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'XDG_CACHE_HOME', 'XDG_DATA_HOME',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE',
    'CUDA_PATH', 'CUDA_VISIBLE_DEVICES', 'HF_ENDPOINT', 'HF_HOME', 'MODELSCOPE_CACHE',
  ]
  const out = {}
  for (const key of keep) {
    if (typeof env[key] === 'string' && env[key]) out[key] = env[key]
  }
  if (!out.PATH && !out.Path) out.PATH = process.env.PATH || ''
  if (out.Path && !out.PATH) out.PATH = out.Path
  out.PYTHONUNBUFFERED = '1'
  out.PYTHONIOENCODING = 'utf-8'
  out.PYTHONUTF8 = '1'
  out.STREAMVOX_HOME = home
  out.PYTHONPATH = [fileURLToPath(new URL('.', import.meta.url)), out.PYTHONPATH].filter(Boolean).join(delimiter)
  return out
}

function sanitizeReferenceAudio(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw || raw.length > 1000 || /[\x00-\x1f]/.test(raw)) return ''
  return raw
}

function sanitizeReferenceText(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return raw.slice(0, 500)
}

export class StreamVoxClient {
  constructor({
    platform = process.platform,
    env = process.env,
    homedir = osHomedir(),
    exists = existsSync,
    spawnImpl = spawn,
    workerScript = STREAMVOX_WORKER_PATH,
    onState = null,
    now = () => performance.now(),
    readyTimeoutMs = 30000,
    cancelKillMs = 4000,
  } = {}) {
    const resolved = resolveStreamVoxPython({ platform, env, homedir, exists })
    this.platform = platform
    this.env = env
    this.homedir = homedir
    this.exists = exists
    this.spawnImpl = spawnImpl
    this.workerScript = workerScript
    this.onState = onState
    this.now = now
    this.readyTimeoutMs = readyTimeoutMs
    this.cancelKillMs = cancelKillMs
    this.home = streamVoxHome({ platform, env, homedir })
    this.pythonPath = resolved.path
    this.pythonSource = resolved.source
    this.pythonExpected = resolved.expected || null
    this.child = null
    this.ready = false
    this.version = null
    this.error = null
    this.lastError = null
    this.lastTelemetry = null
    this.model = DEFAULT_STREAMVOX_MODEL
    this.device = 'auto'
    this.referenceAudio = ''
    this.referenceText = ''
    this.active = null
    this.workerBusyId = null
    this.readyWaiters = new Set()
    this.probePromise = null
    this.probeResult = null
    this.logs = []
    this.exited = false
    this.cancelTimer = null
  }

  setModel(model) {
    this.model = normalizeStreamVoxModel(model, this.model)
    this.emitState()
    return this.model
  }

  setConfig(patch = {}) {
    if (!patch || typeof patch !== 'object') return this.status()
    if (typeof patch.model === 'string') this.model = normalizeStreamVoxModel(patch.model, this.model)
    if (typeof patch.device === 'string') this.device = normalizeStreamVoxDevice(patch.device, this.device)
    if (typeof patch.referenceAudio === 'string') this.referenceAudio = sanitizeReferenceAudio(patch.referenceAudio)
    if (typeof patch.referenceText === 'string') this.referenceText = sanitizeReferenceText(patch.referenceText)
    this.emitState()
    return this.status()
  }

  status() {
    return {
      configured: Boolean(this.pythonPath),
      installed: Boolean(this.ready),
      pythonSource: this.pythonSource,
      expectedPython: this.pythonPath || this.pythonExpected || null,
      ready: Boolean(this.ready),
      version: this.version,
      model: this.model,
      modelInfo: streamVoxModelInfo(this.model),
      device: this.device,
      referenceAudio: Boolean(this.referenceAudio),
      error: this.error,
      lastError: this.lastError,
      lastTelemetry: this.lastTelemetry,
    }
  }

  emitState() {
    try {
      this.onState?.(this.status())
    } catch {}
  }

  pushLog(line) {
    const text = String(line || '').trim()
    if (!text) return
    this.logs.push(text.slice(0, 500))
    if (this.logs.length > 24) this.logs.shift()
  }

  logTail() {
    return this.logs.slice(-6).join(' | ')
  }

  async probe(force = false) {
    if (this.ready && !force) return this.status()
    if (this.probePromise && !force) return this.probePromise
    if (!this.pythonPath || !this.exists(this.pythonPath)) {
      this.ready = false
      this.error = 'missing_runtime'
      this.probeResult = this.status()
      this.emitState()
      return this.probeResult
    }
    if (this.child) {
      // Worker exists but has not announced ready yet.
      if (this.ready) return this.status()
    } else {
      this.spawnWorker()
    }
    const job = this.waitForReady(this.readyTimeoutMs)
      .then(async (ok) => {
        if (ok) {
          try {
            this.send({ type: 'probe' })
          } catch {}
        }
        this.probeResult = this.status()
        this.emitState()
        return this.probeResult
      })
      .finally(() => {
        if (this.probePromise === job) this.probePromise = null
      })
    this.probePromise = job
    return job
  }

  waitForReady(timeoutMs) {
    if (this.ready) return Promise.resolve(true)
    return new Promise((resolve) => {
      const waiter = { resolve, timer: null }
      waiter.timer = setTimeout(() => {
        this.readyWaiters.delete(waiter)
        this.killWorker('ready_timeout')
        this.error = this.error || 'streamvox_start_timeout'
        resolve(false)
      }, timeoutMs)
      waiter.timer.unref?.()
      this.readyWaiters.add(waiter)
    })
  }

  resolveReadyWaiters(ok) {
    for (const waiter of [...this.readyWaiters]) {
      clearTimeout(waiter.timer)
      this.readyWaiters.delete(waiter)
      waiter.resolve(ok)
    }
  }

  spawnWorker() {
    if (this.child) return this.child
    this.logs = []
    this.exited = false
    this.ready = false
    let child
    try {
      child = this.spawnImpl(this.pythonPath, [this.workerScript], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false,
        env: sidecarEnv(this.env, this.home),
      })
    } catch (exc) {
      this.error = 'spawn_failed'
      this.lastError = String(exc?.message || exc)
      this.resolveReadyWaiters(false)
      return null
    }
    this.child = child
    let stdoutBuffer = ''
    child.stdout?.setEncoding?.('utf8')
    child.stdout?.on?.('data', (chunk) => {
      stdoutBuffer += String(chunk)
      let idx
      while ((idx = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, idx).trim()
        stdoutBuffer = stdoutBuffer.slice(idx + 1)
        if (!line) continue
        let message
        try {
          message = JSON.parse(line)
        } catch {
          this.pushLog(line)
          continue
        }
        this.handleMessage(message, child)
      }
      if (stdoutBuffer.length > 1024 * 1024) stdoutBuffer = ''
    })
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on?.('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) this.pushLog(line)
    })
    child.once?.('error', (exc) => {
      if (this.child !== child) return
      this.error = 'worker_error'
      this.lastError = String(exc?.message || exc)
      this.handleExit(child, null)
    })
    child.once?.('exit', (code, signal) => {
      if (this.child !== child) return
      this.handleExit(child, code ?? signal)
    })
    return child
  }

  handleExit(child, code) {
    if (this.child !== child) return
    this.child = null
    this.ready = false
    this.exited = true
    this.workerBusyId = null
    if (this.cancelTimer) {
      clearTimeout(this.cancelTimer)
      this.cancelTimer = null
    }
    const active = this.active
    this.active = null
    if (active) {
      const detail = this.lastError || this.logTail() || `worker exited (${code})`
      active.onError?.(Object.assign(Error(detail), { code: 'worker_exited' }))
    }
    if (!this.error) this.error = 'worker_exited'
    this.resolveReadyWaiters(false)
    this.emitState()
  }

  killWorker(reason = 'kill') {
    const child = this.child
    if (!child) return
    this.child = null
    this.ready = false
    this.workerBusyId = null
    this.lastError = this.lastError || this.logTail() || reason
    const active = this.active
    this.active = null
    this.resolveReadyWaiters(false)
    try {
      child.kill?.()
    } catch {}
    if (active) active.onError?.(Object.assign(Error('streamvox worker restarted'), { code: 'worker_killed' }))
    this.emitState()
  }

  send(payload) {
    const child = this.child
    if (!child?.stdin || child.stdin.destroyed) throw Error('StreamVox worker is not running')
    child.stdin.write(JSON.stringify(payload) + '\n')
  }

  handleMessage(message, child) {
    if (this.child !== child) return
    switch (message?.type) {
      case 'ready': {
        this.ready = true
        this.version = typeof message.version === 'string' ? message.version : 'unknown'
        this.error = null
        this.resolveReadyWaiters(true)
        this.emitState()
        break
      }
      case 'probe_result': {
        if (typeof message.version === 'string') this.version = message.version
        this.emitState()
        break
      }
      case 'status': {
        const active = this.active
        if (active && active.id === message.id) active.onStatus?.(message)
        break
      }
      case 'chunk': {
        const active = this.active
        if (!active || active.id !== message.id) return
        if (typeof message.pcm !== 'string' || !message.pcm) return
        active.onChunk?.({ pcm: message.pcm, sampleRate: Number(message.sampleRate) || 24000 })
        break
      }
      case 'done': {
        const active = this.active
        if (this.workerBusyId === message.id) this.workerBusyId = null
        if (!active || active.id !== message.id) return
        this.active = null
        if (message.telemetry) this.lastTelemetry = message.telemetry
        active.onDone?.({
          cancelled: Boolean(message.cancelled),
          chunks: Number(message.chunks) || 0,
          samples: Number(message.samples) || 0,
          sampleRate: Number(message.sampleRate) || 24000,
          telemetry: message.telemetry || null,
        })
        this.emitState()
        break
      }
      case 'error': {
        this.lastError = String(message.message || message.code || 'streamvox error')
        if (this.workerBusyId === message.id) this.workerBusyId = null
        if (!message.id) {
          this.error = message.code || 'worker_error'
          this.killWorker('fatal')
          return
        }
        const active = this.active
        if (!active || active.id !== message.id) return
        this.active = null
        const err = Object.assign(Error(this.lastError), { code: message.code || 'streamvox_error' })
        active.onError?.(err)
        this.emitState()
        break
      }
      case 'fatal': {
        this.error = message.code || 'streamvox_import_failed'
        this.lastError = String(message.message || this.logTail() || 'StreamVox failed to start')
        this.killWorker('fatal')
        break
      }
      default:
        break
    }
  }

  speak(request, handlers = {}) {
    if (!this.ready || !this.child) throw Error('StreamVox worker is not ready')
    const text = typeof request?.text === 'string' ? request.text.trim() : ''
    if (!text) throw Error('text must not be empty')
    if (this.active) this.cancel('replaced')
    const id = typeof request.id === 'string' && request.id ? request.id : randomUUID()
    const entry = {
      id,
      onChunk: handlers.onChunk || null,
      onDone: handlers.onDone || null,
      onError: handlers.onError || null,
      onStatus: handlers.onStatus || null,
    }
    this.active = entry
    this.workerBusyId = id
    this.error = null
    try {
      this.send({
        type: 'synthesize',
        id,
        text,
        model: normalizeStreamVoxModel(request.model, this.model),
        device: normalizeStreamVoxDevice(request.device, this.device),
        language: typeof request.lang === 'string' ? request.lang.slice(0, 16) : '',
        referenceAudio: sanitizeReferenceAudio(request.referenceAudio ?? this.referenceAudio),
        referenceText: sanitizeReferenceText(request.referenceText ?? this.referenceText),
      })
    } catch (exc) {
      this.active = null
      this.workerBusyId = null
      throw exc
    }
    return id
  }

  cancel(reason = 'manual') {
    const active = this.active
    if (!active) return false
    this.active = null
    const id = active.id
    if (this.cancelTimer) clearTimeout(this.cancelTimer)
    try {
      this.send({ type: 'cancel', id })
    } catch {}
    if (this.workerBusyId === id) {
      this.cancelTimer = setTimeout(() => {
        this.cancelTimer = null
        if (this.workerBusyId === id) {
          this.lastError = `cancel timeout (${reason})`
          this.killWorker('cancel_timeout')
        }
      }, this.cancelKillMs)
      this.cancelTimer.unref?.()
    }
    return true
  }

  dispose() {
    if (this.cancelTimer) {
      clearTimeout(this.cancelTimer)
      this.cancelTimer = null
    }
    this.active = null
    const child = this.child
    this.child = null
    this.ready = false
    this.workerBusyId = null
    this.resolveReadyWaiters(false)
    if (child) {
      try {
        child.stdin?.write?.(JSON.stringify({ type: 'shutdown' }) + '\n')
      } catch {}
      setTimeout(() => {
        try {
          if (child.exitCode == null && child.signalCode == null) child.kill?.()
        } catch {}
      }, 700).unref?.()
    }
    this.emitState()
  }
}