// Full-duplex local voice + screen loop for SIDiver.
//
// It plugs into LiveSession through the same protocol boundary used by the
// cloud Live adapters. Microphone PCM is recognized on-device, screen frames
// stay bound to frame IDs, and every proposed interaction still goes through
// LiveSession's frame checks, approval floor and verified input dispatch.
import { randomUUID } from 'node:crypto'
import { Speech } from '../../speech.mjs'
import { synthesize } from '../streams/synthetic.mjs'
import { LIVE_TOOL_NAME } from '../tools.mjs'

const DEFAULT_MAX_STEPS = 12
const DEFAULT_FRAME_WAIT_MS = 1_800
const DEFAULT_STEP_DELAY_MS = 350

function decodePcm16Float32(base64) {
  let bytes
  try {
    bytes = Buffer.from(String(base64 || ''), 'base64')
  } catch {
    return new Float32Array(0)
  }
  const count = Math.floor(bytes.length / 2)
  const out = new Float32Array(count)
  for (let i = 0; i < count; i++) out[i] = bytes.readInt16LE(i * 2) / 32768
  return out
}

function speechNormalize(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_#]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function echoKey(text) {
  return speechNormalize(text)
    .replace(/[\s，。,.!！?？、；;:："'“”‘’()（）[\]【】]/g, '')
    .toLowerCase()
}

function doneSpeech(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || /^(?:complete|completed|done|完成|已完成)$/i.test(raw)) return '完成'
  if (/^(?:unknown|uncertain|paused)\b/i.test(raw)) return '我没能完成操作，请检查屏幕。'
  return raw.replace(/^complete\s*[:：]\s*/i, '').slice(0, 220)
}

function failureSpeech(response) {
  const reason = response?.reason || ''
  if (reason === 'user_rejected') return '操作已取消。'
  if (reason === 'needs_approval' || reason === 'approval_required') return '这一步需要你确认。'
  if (reason === 'cancelled' || reason === 'turn_complete' || reason === 'disconnected') return '操作已取消。'
  if (response?.status === 'unknown' || response?.uncertain) return '操作结果不确定，请先检查屏幕。'
  if (response?.status === 'partial') return '只完成了部分操作，请检查屏幕。'
  return '操作没有成功，请检查屏幕后重试。'
}

export class LocalLiveSocket {
  constructor(_url, _options = {}) {
    this.readyState = 0
    this.bufferedAmount = 0
    this.listeners = new Map()
    queueMicrotask(() => {
      if (this.readyState !== 0) return
      this.readyState = 1
      this.dispatch('open', {})
    })
  }

  addEventListener(type, handler) {
    if (typeof handler !== 'function') return
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(handler)
  }

  removeEventListener(type, handler) {
    this.listeners.get(type)?.delete(handler)
  }

  dispatch(type, event) {
    for (const handler of [...(this.listeners.get(type) || [])]) {
      try {
        handler(event)
      } catch {}
    }
  }

  emit(type, event) {
    this.dispatch(type, event)
  }

  deliver(event) {
    this.dispatch('message', { data: JSON.stringify(event) })
  }

  send() {}

  close() {
    if (this.readyState === 3) return
    this.readyState = 3
    this.dispatch('close', {})
  }
}

export class LocalLiveProtocol {
  id = 'local'
  name = 'Local Live'
  inputMode = 'microphone'

  constructor({
    speech,
    plan,
    speak,
    speechFactory,
    synth = synthesize,
    platform = process.platform,
    maxSteps = DEFAULT_MAX_STEPS,
    frameWaitMs = DEFAULT_FRAME_WAIT_MS,
    stepDelayMs = DEFAULT_STEP_DELAY_MS,
  } = {}) {
    if (!speech?.dir) throw Error('本地实时语音缺少离线语音包')
    if (typeof plan !== 'function') throw Error('本地实时语音缺少视觉规划器')
    this.speechConfig = { ...speech }
    this.plan = plan
    this.speak = typeof speak === 'function' ? speak : null
    this.speechFactory = speechFactory
    this.synth = synth
    this.platform = platform
    this.maxSteps = Math.max(1, Math.min(24, Number(maxSteps) || DEFAULT_MAX_STEPS))
    this.frameWaitMs = Math.max(200, Number(frameWaitMs) || DEFAULT_FRAME_WAIT_MS)
    this.stepDelayMs = Math.max(0, Number(stepDelayMs) || DEFAULT_STEP_DELAY_MS)

    this.live = null
    this.fail = null
    this.closed = true
    this.busy = false
    this.recording = false
    this.speech = null
    this.latestFrame = null
    this.frameSeq = 0
    this.taskEpoch = 0
    this.runController = null
    this.planning = false
    // Keep the LiveSession frameContext frozen while the request-based planner
    // works on one specific tagged frame. Otherwise a continuously updating
    // screen would rotate frameId during a multi-second vision call and make
    // every planned click fail frame binding before it reaches the executor.
    this.freezeFrames = false
    this.currentCall = null
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    this.lastSpoken = ''
    this.lastSpokenAt = 0
    this.lastPartial = ''
    this.lastPartialAt = 0
    this.lastFinal = ''
    this.lastFinalAt = 0
    this.idleTimer = null
  }

  #kickIdleFlush() {
    clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.closed) return
      try {
        this.speech?.drain?.()
      } catch {}
    }, 800)
    this.idleTimer.unref?.()
  }

  headers() {
    return {}
  }

  bind(live, _write, fail) {
    this.live = live
    this.fail = fail
    this.closed = false
    const { dir, pack, language, hotwords } = this.speechConfig
    const options = pack ? { pack, language, hotwords } : {}
    this.speech = this.speechFactory
      ? this.speechFactory(dir, (text, final) => this.#onSpeech(text, final), 'fast', options)
      : new Speech(dir, (text, final) => this.#onSpeech(text, final), 'fast', options)
    this.speech.setLookahead?.(false)
  }

  pausedState() {
    return null
  }

  clearPaused() {}

  acceptsFrame() {
    return !this.freezeFrames
  }

  interrupt() {
    this.taskEpoch += 1
    this.runController?.abort()
    this.runController = null
    this.planning = false
    this.freezeFrames = false
    this.currentCall = null
    this.busy = false
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
  }

  dispose() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.idleTimer)
    this.idleTimer = null
    this.taskEpoch += 1
    this.runController?.abort()
    this.runController = null
    this.planning = false
    this.freezeFrames = false
    this.currentCall = null
    this.busy = false
    try {
      this.speech?.close?.()
    } catch {}
    this.speech = null
  }

  #deliver(event) {
    if (this.closed || !this.live?.socket) return
    const socket = this.live.socket
    if (typeof socket.deliver === 'function') socket.deliver(event)
    else if (typeof socket.emit === 'function') socket.emit('message', { data: JSON.stringify(event) })
  }

  #pushTranscript(text, finished) {
    this.#deliver({
      serverContent: { inputTranscription: { text, finished: finished === true } },
    })
  }

  #onSpeech(text, final) {
    if (this.closed || !text) return
    const clean = String(text).trim()
    if (!clean) return
    if (!final) {
      const now = Date.now()
      if (clean === this.lastPartial || (now - this.lastPartialAt < 120 && clean.length <= this.lastPartial.length)) return
      this.lastPartial = clean
      this.lastPartialAt = now
      this.#pushTranscript(clean, false)
      return
    }
    const now = Date.now()
    if (clean === this.lastFinal && now - this.lastFinalAt < 500) return
    this.lastFinal = clean
    this.lastFinalAt = now
    this.lastPartial = ''
    // Ignore an echo of our own TTS reply if it leaks back into the mic.
    if (this.live?.speaking || now - this.lastSpokenAt < 1_200) {
      const a = echoKey(clean)
      const b = echoKey(this.lastSpoken)
      if (a && b && (a === b || (a.length >= 4 && (b.includes(a) || a.includes(b))))) return
    }
    this.#pushTranscript(clean, true)
    this.#handleUtterance(clean)
  }

  #handleUtterance(text) {
    if (this.closed) return
    if (/^(?:停止|停下|取消|别动|stop|cancel)[。.!！,，\s]*$/i.test(text)) {
      if (this.live?.ready) {
        try {
          this.live.interrupt('user_interrupt')
          const epoch = ++this.taskEpoch
          void this.#respond(epoch, '已停止。')
        } catch {}
      }
      return
    }
    if (this.live?.speaking || this.planning || this.currentCall) {
      try {
        this.live.interrupt('barge_in')
      } catch {}
    }
    this.taskEpoch += 1
    this.runController?.abort()
    this.runController = null
    this.goal = text
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    this.busy = true
    if (!this.live?.screenSharing) {
      const epoch = this.taskEpoch
      void this.#respond(epoch, '请先开启共享画面，然后再说一次指令。')
      return
    }
    void this.#planNext()
  }

  submit(text) {
    const clean = typeof text === 'string' ? text.trim() : ''
    if (this.closed || !clean) return false
    this.#pushTranscript(clean, true)
    this.#handleUtterance(clean)
    return true
  }

  #sleep(ms, signal) {
    return new Promise((resolve) => {
      if (signal?.aborted) return resolve()
      const timer = setTimeout(done, Math.max(0, ms))
      timer.unref?.()
      function done() {
        clearTimeout(timer)
        signal?.removeEventListener('abort', done)
        resolve()
      }
      signal?.addEventListener('abort', done, { once: true })
    })
  }

  #frame(requireCapturedAt = 0) {
    const ctx = this.live?.frameContext
    const latest = this.latestFrame
    if (!ctx || !ctx.reliable || !latest?.dataUrl) return null
    if (requireCapturedAt && ctx.capturedAt < requireCapturedAt) return null
    const maxAge = Math.min(Number(this.live?.maxFrameAgeMs) || 5_000, 5_000)
    if (Date.now() - ctx.capturedAt > maxAge - 500) return null
    return { ...ctx, dataUrl: latest.dataUrl }
  }

  async #waitForFrame(epoch, signal, requireCapturedAt = 0) {
    const started = Date.now()
    let lastRequest = 0
    while (!this.closed && epoch === this.taskEpoch && !signal?.aborted) {
      const frame = this.#frame(requireCapturedAt)
      if (frame) return frame
      const now = Date.now()
      // captureLiveFrame(true) aborts any in-flight capture; throttle forced
      // captures so a slow screenshot is not starved by rapid polling.
      if (now - lastRequest >= 350) {
        lastRequest = now
        try {
          this.live?.handlers?.onFreshFrame?.()
        } catch {}
      }
      if (now - started >= this.frameWaitMs) return null
      await this.#sleep(50, signal)
    }
    return null
  }

  async #planNext({ retryStale = false, freshAfter = 0 } = {}) {
    if (this.closed || !this.live?.ready || !this.live.screenSharing) return
    const epoch = this.taskEpoch
    const controller = (this.runController = new AbortController())
    const signal = controller.signal
    this.planning = true
    this.busy = true
    this.freezeFrames = false
    try {
      const frame = await this.#waitForFrame(epoch, signal, freshAfter)
      if (signal.aborted || this.closed || epoch !== this.taskEpoch) return
      if (!frame) {
        this.planning = false
        this.busy = false
        await this.#respond(epoch, '画面暂时不可用，请重新开启画面共享后再试。')
        return
      }
      // Pin this exact tagged frame for the duration of the vision request and
      // tool dispatch; only unfreeze after execution when the next fresh frame
      // is needed.
      this.freezeFrames = true
      let actions
      try {
        actions = await this.plan({
          goal: this.goal,
          history: this.history.slice(),
          rounds: Math.min(this.maxSteps, this.steps + 1),
          image: frame.dataUrl,
          frameId: frame.frameId,
          signal,
        })
      } catch (error) {
        if (signal.aborted || this.closed || epoch !== this.taskEpoch) return
        this.planning = false
        const message = '视觉模型规划失败，请检查模型连接后重试。'
        try {
          this.live.handlers.onError?.(message)
        } catch {}
        await this.#respond(epoch, message)
        return
      }
      if (signal.aborted || this.closed || epoch !== this.taskEpoch) return
      if (!Array.isArray(actions) || !actions.length) {
        this.planning = false
        await this.#respond(epoch, '我没找到可执行的步骤。')
        return
      }
      const nonDone = actions.filter((a) => a?.name !== 'done')
      if (!nonDone.length) {
        this.planning = false
        const done = actions.find((a) => a?.name === 'done')
        await this.#respond(epoch, doneSpeech(done?.text))
        return
      }
      const nowFrame = this.live.frameContext
      if (!this.live.screenSharing || !nowFrame || nowFrame.frameId !== frame.frameId) {
        if (!retryStale && this.staleRetries < 1) {
          this.staleRetries++
          this.planning = false
          void this.#planNext({ retryStale: true })
        } else {
          this.planning = false
          await this.#respond(epoch, '画面已经变化，请重新说一次指令。')
        }
        return
      }
      const callId = 'local-' + randomUUID().replace(/-/g, '').slice(0, 12)
      const last = actions.at(-1)
      const includesDone = last?.name === 'done'
      this.currentCall = {
        id: callId,
        epoch,
        actions,
        includesDone,
        doneText: includesDone ? last?.text : '',
        frameId: frame.frameId,
      }
      this.planning = false
      this.#deliver({
        toolCall: {
          functionCalls: [
            {
              id: callId,
              name: LIVE_TOOL_NAME,
              args: { goal: this.goal, frameId: frame.frameId, actions },
            },
          ],
        },
      })
    } catch {
      if (!signal.aborted && !this.closed && epoch === this.taskEpoch) {
        this.planning = false
        this.busy = false
        this.#deliver({ serverContent: { turnComplete: true } })
      }
    }
  }

  async #afterToolOutcome(epoch, result) {
    const call = this.currentCall
    if (!call || call.epoch !== epoch || this.closed || epoch !== this.taskEpoch) return
    this.currentCall = null
    this.busy = false
    this.freezeFrames = false
    const response = result?.response && typeof result.response === 'object' ? result.response : {}
    if (response.status === 'executed' && response.executed) {
      // formatToolOutcome only carries action names back over the protocol
      // boundary. Keep our original plan actions as planner history so the
      // next step knows what was clicked and typed, not just "click".
      const planned = call.actions.filter((action) => action?.name && action.name !== 'done')
      const returned = Array.isArray(response.executedActions) ? response.executedActions : []
      const executed = returned.length === planned.length || returned.length === 0
        ? planned
        : planned.slice(0, returned.length)
      for (const action of executed) this.history.push({ ...action })
      if (call.includesDone) {
        await this.#respond(epoch, doneSpeech(call.doneText))
        return
      }
      this.steps += 1
      if (!this.live.screenSharing) {
        await this.#respond(epoch, '画面共享已关闭，已停止。')
        return
      }
      if (this.steps >= this.maxSteps) {
        await this.#respond(epoch, '已达到连续操作上限，请核对屏幕后继续。')
        return
      }
      const controller = (this.runController = new AbortController())
      await this.#sleep(this.stepDelayMs, controller.signal)
      if (controller.signal.aborted || this.closed || epoch !== this.taskEpoch) return
      // Never plan the next step from a pre-action screenshot: wait for a frame
      // captured after the previous input settled.
      void this.#planNext({ freshAfter: Date.now() })
      return
    }
    if (response.reason === 'frame_binding_unavailable' && this.staleRetries < 1) {
      this.staleRetries++
      void this.#planNext({ freshAfter: Date.now() })
      return
    }
    await this.#respond(epoch, failureSpeech(response))
  }

  async #respond(epoch, rawText) {
    if (this.closed || epoch !== this.taskEpoch) return
    this.planning = false
    this.currentCall = null
    this.busy = false
    this.freezeFrames = false
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    const text = speechNormalize(rawText).slice(0, 220)
    if (text) {
      this.#deliver({ serverContent: { outputTranscription: { text } } })
    }
    let controller = this.runController
    if (!controller || controller.signal.aborted) controller = this.runController = new AbortController()
    if (text) {
      let pcm = null
      try {
        if (this.speak) pcm = await this.speak(text, controller.signal)
        else if (this.platform === 'win32' && this.synth) pcm = await this.synth(text, controller.signal)
      } catch {
        if (controller.signal.aborted || this.closed || epoch !== this.taskEpoch) return
      }
      if (this.closed || epoch !== this.taskEpoch) return
      if (pcm?.length) {
        this.lastSpoken = text
        this.lastSpokenAt = Date.now()
        this.#deliver({
          serverContent: {
            modelTurn: {
              parts: [
                {
                  inlineData: {
                    data: Buffer.from(pcm).toString('base64'),
                    mimeType: 'audio/pcm;rate=16000',
                  },
                },
              ],
            },
          },
        })
      }
    }
    if (this.closed || epoch !== this.taskEpoch) return
    this.runController = null
    this.#deliver({ serverContent: { turnComplete: true } })
  }

  send(payload) {
    if (this.closed) return false
    try {
      if (payload?.setup) {
        queueMicrotask(() => this.#deliver({ type: 'session.updated' }))
        return true
      }
      if (payload?.realtimeInput?.audio) {
        const samples = decodePcm16Float32(payload.realtimeInput.audio.data)
        if (samples.length) {
          this.speech?.push(samples)
          this.#kickIdleFlush()
        }
        return true
      }
      if (payload?.realtimeInput?.video) {
        const data = payload.realtimeInput.video?.data
        if (typeof data !== 'string' || !data) return false
        this.latestFrame = {
          dataUrl: 'data:image/jpeg;base64,' + data,
          at: Date.now(),
          seq: ++this.frameSeq,
        }
        return true
      }
      if (payload?.realtimeInput?.text) {
        return this.submit(payload.realtimeInput.text)
      }
      if (payload?.toolResponse) {
        const results = Array.isArray(payload.toolResponse.functionResponses)
          ? payload.toolResponse.functionResponses
          : []
        for (const result of results) {
          if (!result || result.id !== this.currentCall?.id) continue
          const epoch = this.currentCall.epoch
          void this.#afterToolOutcome(epoch, result)
          break
        }
        return true
      }
      return true
    } catch {
      return false
    }
  }

  receive(event) {
    if (event?.type === 'session.updated') return { setupComplete: true }
    return event
  }
}