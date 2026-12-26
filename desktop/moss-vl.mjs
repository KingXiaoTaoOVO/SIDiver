// MOSS-VL-Realtime local/remote visual observer client.
// Speaks the official `run_online_inference.py --serve` protocol: one session
// per WebSocket, timestamped JPEG/PNG frames, incremental raw output with
// control tokens (<|silence|>, <|round_start|>, <|round_end|>, ...), and
// prompted questions. The observer is opt-in and never replaces SIDiver's
// cloud realtime sessions; it only feeds optional proactive visual awareness.

const KNOWN_HIDDEN_TOKENS = new Set(['<|response|>', '<|assistant|>', '<|end|>', '<go>'])

export function normalizeMossEndpoint(value, fallback = 'ws://127.0.0.1:8000/v1/realtime') {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw || raw.length > 500) return fallback
  let url
  try {
    url = new URL(raw)
  } catch {
    return fallback
  }
  if (url.username || url.password) return fallback
  if (url.protocol === 'http:') url.protocol = 'ws:'
  else if (url.protocol === 'https:') url.protocol = 'wss:'
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return fallback
  if (!url.hostname) return fallback
  if (url.pathname === '/' || url.pathname === '') url.pathname = '/v1/realtime'
  else if (url.pathname === '/v1' || url.pathname === '/v1/') url.pathname = '/v1/realtime'
  return url.toString()
}

export function healthUrlFor(endpoint) {
  try {
    const url = new URL(normalizeMossEndpoint(endpoint))
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    url.pathname = '/health'
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return 'http://127.0.0.1:8000/health'
  }
}

export function decodeFramePayload(payload) {
  if (!payload) return null
  if (Buffer.isBuffer(payload)) return payload.length ? payload : null
  if (payload instanceof Uint8Array) return payload.byteLength ? Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength) : null
  if (payload instanceof ArrayBuffer) return payload.byteLength ? Buffer.from(payload) : null
  if (typeof payload === 'string') {
    let raw = payload.trim()
    if (!raw) return null
    if (raw.startsWith('data:')) {
      const comma = raw.indexOf(',')
      if (comma < 0) return null
      raw = raw.slice(comma + 1)
      if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) return null
      const buffer = Buffer.from(raw, 'base64')
      return buffer.length ? buffer : null
    }
    if (/^[A-Za-z0-9+/=\s]+$/.test(raw) && raw.length > 80) {
      const buffer = Buffer.from(raw, 'base64')
      return buffer.length ? buffer : null
    }
    return null
  }
  return null
}

// Incremental parser for MOSS-VL raw output. Tokens can be split across
// arbitrary network chunks, so incomplete `<| ...` / `<go` tails are held back
// until the next chunk arrives. `onRound(text, reason)` fires on silence,
// round_end, or explicit flush; silence alone produces no observation.
export class MossOutputFilter {
  constructor({ onRound = null, onRoundStart = null, onRoundEnd = null, onSilence = null, onDelta = null } = {}) {
    this.pending = ''
    this.text = ''
    this.onRound = onRound
    this.onRoundStart = onRoundStart
    this.onRoundEnd = onRoundEnd
    this.onSilence = onSilence
    this.onDelta = onDelta
    this.rounds = 0
    this.silences = 0
  }

  push(chunk) {
    if (typeof chunk !== 'string' || !chunk) return ''
    this.pending += chunk
    const visible = this.drain(false)
    if (visible) {
      this.text += visible
      this.onDelta?.(visible, this.text)
    }
    return visible
  }

  flush(reason = 'flush') {
    const visible = this.drain(true)
    if (visible) {
      this.text += visible
      this.onDelta?.(visible, this.text)
    }
    this.emitRound(reason)
  }

  drain(final) {
    let out = ''
    while (this.pending) {
      const lt = this.pending.indexOf('<')
      if (lt < 0) {
        out += this.pending
        this.pending = ''
        break
      }
      if (lt > 0) {
        out += this.pending.slice(0, lt)
        this.pending = this.pending.slice(lt)
        continue
      }
      if (this.pending.startsWith('<|')) {
        const end = this.pending.indexOf('|>', 2)
        if (end < 0) {
          if (final) {
            // Unterminated token at end of stream: drop it rather than speak markup.
            this.pending = ''
          }
          break
        }
        const token = this.pending.slice(0, end + 2)
        this.pending = this.pending.slice(end + 2)
        this.handleToken(token, out)
        out = ''
        // handleToken may flush and reset state; keep scanning remaining input.
        continue
      }
      if (this.pending.startsWith('<go>')) {
        this.pending = this.pending.slice(4)
        continue
      }
      if (this.pending.length < 4 && '<go>'.startsWith(this.pending)) {
        if (!final) break
        this.pending = ''
        break
      }
      if (this.pending[0] === '<') {
        out += '<'
        this.pending = this.pending.slice(1)
        continue
      }
      // Unreachable because pending startsWith('<') was handled above.
      break
    }
    return out
  }

  handleToken(token, outBefore) {
    if (outBefore) {
      this.text += outBefore
      this.onDelta?.(outBefore, this.text)
    }
    if (token === '<|round_start|>') {
      this.onRoundStart?.()
      return
    }
    if (token === '<|round_end|>' || token === '<|end|>') {
      this.onRoundEnd?.()
      this.emitRound('round_end')
      return
    }
    if (token === '<|silence|>') {
      this.silences++
      this.onSilence?.()
      this.emitRound('silence')
      return
    }
    if (KNOWN_HIDDEN_TOKENS.has(token)) return
    // Unknown `<|...|>` control tokens are protocol metadata; never speak them.
  }

  emitRound(reason) {
    const text = this.text.trim()
    this.text = ''
    if (!text) return
    this.rounds++
    this.onRound?.(text, reason)
  }
}

function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

export class MossVlObserver {
  constructor({
    endpoint = 'ws://127.0.0.1:8000/v1/realtime',
    prompt = '',
    systemPrompt = '',
    frameQueueSize = 256,
    maxTokensPerSecond = 12,
    maxNewTokens = 4096,
    maxFramesPerSecond = 2,
    WebSocketImpl = globalThis.WebSocket,
    fetchImpl = globalThis.fetch,
    now = () => Date.now(),
    onStatus = null,
    onObservation = null,
    onPartial = null,
    readyTimeoutMs = 15000,
    healthTimeoutMs = 2500,
  } = {}) {
    this.endpoint = normalizeMossEndpoint(endpoint)
    this.prompt = typeof prompt === 'string' ? prompt.slice(0, 4000) : ''
    this.systemPrompt = typeof systemPrompt === 'string' ? systemPrompt.slice(0, 4000) : ''
    this.frameQueueSize = clampInt(frameQueueSize, 256, 1, 2048)
    this.maxTokensPerSecond = clampInt(maxTokensPerSecond, 12, 1, 256)
    this.maxNewTokens = clampInt(maxNewTokens, 4096, 64, 32768)
    this.maxFramesPerSecond = clampInt(maxFramesPerSecond, 2, 1, 10)
    this.WebSocketImpl = WebSocketImpl
    this.fetchImpl = fetchImpl
    this.now = now
    this.onStatus = onStatus
    this.onObservation = onObservation
    this.onPartial = onPartial
    this.readyTimeoutMs = readyTimeoutMs
    this.healthTimeoutMs = healthTimeoutMs

    this.state = 'disconnected'
    this.errorCode = null
    this.lastError = null
    this.health = null
    this.ws = null
    this.generation = 0
    this.readyResolver = null
    this.readyPromise = null
    this.readyTimer = null
    this.framesSent = 0
    this.framesAcked = 0
    this.framesSkipped = 0
    this.droppedFrames = 0
    this.pendingFrames = 0
    this.lastTimestamp = 0
    this.lastFrameAt = 0
    this.lastReadyAt = 0
    this.lastOutputAt = 0
    this.lastPromptAckAt = 0
    this.startedAt = 0
    this.observations = []
    this.answerPending = false
    this.currentPrompt = ''
    this.silentRounds = 0
    this.partialText = ''
    this.sequence = 0
    this.filter = this.createFilter()
  }

  createFilter() {
    return new MossOutputFilter({
      onDelta: (_delta, full) => {
        this.partialText = full
        this.onPartial?.({ text: full, at: this.now() })
      },
      onRound: (text, reason) => {
        this.partialText = ''
        const kind = this.answerPending ? 'answer' : 'proactive'
        if (kind === 'answer') this.answerPending = false
        const observation = {
          id: `moss-vl-${++this.sequence}`,
          kind,
          text,
          reason,
          prompt: kind === 'answer' ? this.currentPrompt : '',
          timestamp: this.now(),
        }
        this.observations.push(observation)
        if (this.observations.length > 40) this.observations.shift()
        this.lastOutputAt = this.now()
        this.onObservation?.(observation)
        this.emitStatus()
      },
      onRoundStart: () => {
        this.partialText = ''
      },
      onRoundEnd: () => {},
      onSilence: () => {
        this.silentRounds++
        this.partialText = ''
        this.lastOutputAt = this.now()
      },
    })
  }

  setConfig(patch = {}) {
    if (!patch || typeof patch !== 'object') return this.status()
    if (typeof patch.endpoint === 'string') this.endpoint = normalizeMossEndpoint(patch.endpoint, this.endpoint)
    if (typeof patch.prompt === 'string') this.prompt = patch.prompt.slice(0, 4000)
    if (typeof patch.systemPrompt === 'string') this.systemPrompt = patch.systemPrompt.slice(0, 4000)
    if (patch.frameQueueSize !== undefined) this.frameQueueSize = clampInt(patch.frameQueueSize, this.frameQueueSize, 1, 2048)
    if (patch.maxTokensPerSecond !== undefined) this.maxTokensPerSecond = clampInt(patch.maxTokensPerSecond, this.maxTokensPerSecond, 1, 256)
    if (patch.maxNewTokens !== undefined) this.maxNewTokens = clampInt(patch.maxNewTokens, this.maxNewTokens, 64, 32768)
    if (patch.maxFramesPerSecond !== undefined) this.maxFramesPerSecond = clampInt(patch.maxFramesPerSecond, this.maxFramesPerSecond, 1, 10)
    return this.status()
  }

  status() {
    const last = this.observations[this.observations.length - 1] || null
    return {
      state: this.state,
      connected: this.state === 'ready',
      starting: this.state === 'connecting',
      endpoint: this.endpoint,
      healthUrl: healthUrlFor(this.endpoint),
      prompt: this.prompt,
      systemPrompt: this.systemPrompt,
      frameQueueSize: this.frameQueueSize,
      maxTokensPerSecond: this.maxTokensPerSecond,
      maxNewTokens: this.maxNewTokens,
      maxFramesPerSecond: this.maxFramesPerSecond,
      health: this.health,
      errorCode: this.errorCode,
      lastError: this.lastError,
      framesSent: this.framesSent,
      framesAcked: this.framesAcked,
      framesSkipped: this.framesSkipped,
      droppedFrames: this.droppedFrames,
      pendingFrames: this.pendingFrames,
      silentRounds: this.silentRounds,
      observations: this.observations.length,
      lastObservation: last,
      partialText: this.partialText,
      lastFrameAt: this.lastFrameAt,
      lastOutputAt: this.lastOutputAt,
    }
  }

  emitStatus() {
    try {
      this.onStatus?.(this.status())
    } catch {}
  }

  async checkHealth(timeoutMs = this.healthTimeoutMs) {
    const url = healthUrlFor(this.endpoint)
    if (typeof this.fetchImpl !== 'function') {
      this.health = { reachable: false, error: 'fetch_unavailable' }
      this.emitStatus()
      return this.health
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      try {
        controller.abort()
      } catch {}
    }, Math.max(200, timeoutMs))
    timer.unref?.()
    try {
      const response = await this.fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json' } })
      let payload = null
      try {
        payload = await response.json()
      } catch {}
      if (!response.ok) {
        this.health = { reachable: true, ok: false, statusCode: response.status, error: 'health_http_error' }
      } else {
        this.health = {
          reachable: true,
          ok: true,
          status: typeof payload?.status === 'string' ? payload.status : '',
          modelLoaded: Boolean(payload?.model_loaded),
          sessionActive: Boolean(payload?.session_active),
        }
      }
    } catch (exc) {
      this.health = {
        reachable: false,
        error: exc?.name === 'AbortError' ? 'health_timeout' : 'health_unreachable',
        message: String(exc?.message || exc || '').slice(0, 200),
      }
    } finally {
      clearTimeout(timer)
    }
    this.emitStatus()
    return this.health
  }

  setStartingResolution(resolver) {
    this.readyResolver = resolver
  }

  resolveStart() {
    if (this.readyTimer) {
      clearTimeout(this.readyTimer)
      this.readyTimer = null
    }
    const resolver = this.readyResolver
    this.readyResolver = null
    resolver?.(this.status())
  }

  fail(code, message, { closeSocket = true } = {}) {
    this.errorCode = code
    this.lastError = message || code
    this.state = 'error'
    this.answerPending = false
    const ws = this.ws
    this.ws = null
    if (closeSocket && ws) {
      try {
        ws.close()
      } catch {}
    }
    this.resolveStart()
    this.emitStatus()
    return this.status()
  }

  async start(options = {}) {
    if (this.state === 'ready') return this.status()
    if (this.state === 'connecting' && this.readyPromise) return this.readyPromise
    this.setConfig(options)
    if (typeof this.WebSocketImpl !== 'function') {
      return this.fail('websocket_unavailable', 'This runtime does not expose a WebSocket client')
    }
    this.errorCode = null
    this.lastError = null
    this.state = 'connecting'
    this.partialText = ''
    this.answerPending = false
    this.observations = []
    this.framesSent = 0
    this.framesAcked = 0
    this.framesSkipped = 0
    this.droppedFrames = 0
    this.pendingFrames = 0
    this.silentRounds = 0
    this.lastTimestamp = 0
    this.filter = this.createFilter()
    this.emitStatus()

    let resolveReady
    this.readyPromise = new Promise((resolve) => {
      resolveReady = resolve
    })
    this.readyResolver = resolveReady
    this.readyTimer = setTimeout(() => {
      if (this.state === 'connecting') this.fail('start_timeout', 'MOSS-VL server did not become ready in time')
    }, this.readyTimeoutMs)
    this.readyTimer.unref?.()

    const health = await this.checkHealth()
    if (this.state !== 'connecting') return this.status()
    if (!health.reachable) {
      this.fail('server_unreachable', `Cannot reach MOSS-VL health endpoint (${healthUrlFor(this.endpoint)}). Start run_online_inference.py --serve first.`)
      return this.readyPromise
    }
    if (!health.ok) {
      this.fail('health_http_error', `MOSS-VL health check failed with HTTP ${health.statusCode ?? 'error'}`)
      return this.readyPromise
    }
    if (!health.modelLoaded) {
      this.fail('model_not_loaded', 'MOSS-VL server is reachable but the model is not loaded yet')
      return this.readyPromise
    }
    if (health.sessionActive) {
      this.fail('session_busy', 'MOSS-VL server already has an active realtime session')
      return this.readyPromise
    }
    this.openSocket()
    return this.readyPromise
  }

  openSocket() {
    const generation = this.generation
    let ws
    try {
      ws = new this.WebSocketImpl(this.endpoint)
    } catch (exc) {
      this.fail('websocket_unavailable', String(exc?.message || exc || 'WebSocket failed'))
      return
    }
    this.ws = ws
    try {
      ws.binaryType = 'arraybuffer'
    } catch {}
    const guarded = (handler) => (event) => {
      if (this.generation !== generation || this.ws !== ws) return
      handler(event)
    }
    const add = (name, handler) => {
      const fn = guarded(handler)
      if (typeof ws.addEventListener === 'function') ws.addEventListener(name, fn)
      else ws[`on${name}`] = fn
    }
    add('open', () => {
      const payload = {
        type: 'start',
        frame_queue_size: this.frameQueueSize,
        max_tokens_per_second: this.maxTokensPerSecond,
        max_new_tokens: this.maxNewTokens,
        do_sample: false,
        repetition_penalty: 1.0,
      }
      if (this.systemPrompt) payload.system_prompt = this.systemPrompt
      if (this.prompt) payload.prompt = this.prompt
      this.startedAt = this.now()
      try {
        ws.send(JSON.stringify(payload))
      } catch (exc) {
        this.fail('start_send_failed', String(exc?.message || exc || 'Failed to send start frame'))
      }
    })
    add('message', (event) => this.handleRawMessage(event?.data))
    add('error', () => {
      if (this.state === 'connecting') {
        this.fail('websocket_error', `WebSocket error while connecting to ${this.endpoint}`)
      } else {
        this.lastError = 'WebSocket error'
      }
    })
    add('close', (event) => {
      if (this.ws !== ws) return
      this.ws = null
      const code = event?.code ?? null
      const wasStopping = this.state === 'stopping' || this.state === 'disconnected'
      if (!wasStopping) {
        if (this.state === 'ready' || this.state === 'connecting') {
          this.fail('connection_closed', `MOSS-VL connection closed${code ? ` (${code})` : ''}`)
        }
      } else {
        this.state = 'disconnected'
        this.resolveStart()
        this.emitStatus()
      }
    })
  }

  handleRawMessage(data) {
    let text = ''
    if (typeof data === 'string') text = data
    else if (Buffer.isBuffer(data)) text = data.toString('utf8')
    else if (data instanceof ArrayBuffer) text = Buffer.from(data).toString('utf8')
    else if (ArrayBuffer.isView(data)) text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8')
    else return
    let message
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    this.handleMessage(message)
  }

  handleMessage(message) {
    if (!message || typeof message !== 'object') return
    switch (message.type) {
      case 'ready': {
        this.state = 'ready'
        this.errorCode = null
        this.lastError = null
        this.lastReadyAt = this.now()
        this.startedAt = this.startedAt || this.now()
        this.resolveStart()
        this.emitStatus()
        break
      }
      case 'output': {
        if (typeof message.text === 'string') this.filter.push(message.text)
        break
      }
      case 'frame_ack': {
        this.framesAcked++
        if (message.dropped_oldest) this.droppedFrames++
        this.pendingFrames = Math.max(0, Number(message.pending_frames) || 0)
        this.emitStatus()
        break
      }
      case 'prompt_ack': {
        this.lastPromptAckAt = this.now()
        this.emitStatus()
        break
      }
      case 'pong': {
        this.lastPongAt = this.now()
        break
      }
      case 'stopping': {
        this.state = 'stopping'
        this.emitStatus()
        break
      }
      case 'session_end': {
        this.filter.flush('session_end')
        this.fail('session_end', 'MOSS-VL session ended')
        break
      }
      case 'error': {
        const messageText = typeof message.message === 'string' ? message.message.slice(0, 400) : 'MOSS-VL server error'
        this.fail('server_error', messageText)
        break
      }
      default:
        break
    }
  }

  sendJson(payload) {
    const ws = this.ws
    if (!ws || this.state !== 'ready') return false
    try {
      ws.send(JSON.stringify(payload))
      return true
    } catch (exc) {
      this.lastError = String(exc?.message || exc || 'send failed')
      return false
    }
  }

  nextTimestamp(timestamp) {
    let next = Number(timestamp)
    if (!Number.isFinite(next) || next < 0) {
      next = this.startedAt ? Math.max(0, (this.now() - this.startedAt) / 1000) : 0
    }
    if (next < this.lastTimestamp) next = this.lastTimestamp
    this.lastTimestamp = next
    return Math.round(next * 1000) / 1000
  }

  // Send one JPEG/PNG frame. The protocol requires the JSON header text
  // message immediately followed by the binary frame message.
  sendFrame(payload, { timestamp } = {}) {
    if (this.state !== 'ready' || !this.ws) return false
    const buffer = decodeFramePayload(payload)
    if (!buffer) return false
    const inFlight = Math.max(0, this.framesSent - this.framesAcked - this.droppedFrames)
    if (inFlight > Math.max(4, this.frameQueueSize - 8)) {
      this.framesSkipped++
      return false
    }
    const ts = this.nextTimestamp(timestamp)
    try {
      this.ws.send(JSON.stringify({ type: 'frame', timestamp: ts }))
      this.ws.send(buffer)
    } catch (exc) {
      this.lastError = String(exc?.message || exc || 'frame send failed')
      return false
    }
    this.framesSent++
    this.lastFrameAt = this.now()
    return true
  }

  ask(text) {
    const prompt = typeof text === 'string' ? text.trim().slice(0, 2000) : ''
    if (!prompt) return false
    if (this.state !== 'ready') return false
    if (!this.sendJson({ type: 'prompt', text: prompt })) return false
    this.currentPrompt = prompt
    this.answerPending = true
    return true
  }

  ping() {
    return this.sendJson({ type: 'ping' })
  }

  stop() {
    const ws = this.ws
    this.ws = null
    this.generation++
    if (ws) {
      try {
        ws.send(JSON.stringify({ type: 'stop' }))
      } catch {}
      const timer = setTimeout(() => {
        try {
          ws.close()
        } catch {}
      }, 150)
      timer.unref?.()
    }
    if (this.filter.text) this.filter.flush('stop')
    this.state = 'disconnected'
    this.answerPending = false
    this.partialText = ''
    this.resolveStart()
    this.emitStatus()
    return true
  }

  dispose() {
    this.stop()
    this.readyResolver = null
    this.readyPromise = null
  }
}