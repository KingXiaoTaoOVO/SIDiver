// Full-duplex local voice + screen loop for SIDiver.
//
// On-device ASR runs in SpeechPool's worker thread (never blocking the Electron
// main thread), with adaptive VAD endpointing, non-terminating softDrain flushes,
// VAD/partial barge-in, clause-aware echo filtering, whole-utterance stop words,
// speculative pre-planning on stable partials, frame prefetch while speaking,
// warm SAPI speech synthesis, and safe multi-step batches.
import { randomUUID } from 'node:crypto'
import { applySpeechHotwords } from '../../speech-hotwords.mjs'
import { joinUtteranceParts } from '../../ptt.mjs'
import { unfinished, localControl } from '../../voice-intent.mjs'
import { amendSpeech } from '../../voice-flow.mjs'
import { SpeechPool } from '../../speech-pool.mjs'
import { synthesize } from '../streams/synthetic.mjs'
import { createSapiSynthesizer } from '../sapi-tts.mjs'
import { isLocalLiveSequence, LIVE_TOOL_NAME } from '../tools.mjs'
import {
  AdaptiveVad,
  TranscriptEcho,
  cleanTranscript,
  isNoiseTranscript,
  isStopUtterance,
  goalsMatch,
  normalizeGoalKey,
  normalizeMicPrefs,
  DEFAULT_MIC_PREFS,
} from '../local-voice.mjs'

const DEFAULT_MAX_STEPS = 12
const DEFAULT_FRAME_WAIT_MS = 1_800
const DEFAULT_STEP_DELAY_MS = 120

let sharedAsrPool = null
function getSharedLiveAsrPool() {
  if (!sharedAsrPool) {
    sharedAsrPool = new SpeechPool(undefined, { stopIdleMs: 300_000, warmIdleMs: 300_000 })
  }
  return sharedAsrPool
}

export function warmLocalLiveAsr(speechConfig = {}) {
  if (!speechConfig?.dir) return false
  return getSharedLiveAsrPool().warm({
    path: speechConfig.dir,
    speed: 'fast',
    pack: speechConfig.pack || undefined,
    language: speechConfig.language || '',
    hotwords: speechConfig.hotwords || '',
  })
}

// Resolve once the shared Local Live recognizer is warm (or after timeout).
// Used by the connect path so the UI can honestly show "connecting" while the
// first cold model load happens instead of silently queuing the first command.
export function waitLocalLiveAsr(speechConfig = {}, timeoutMs = 90000) {
  if (!speechConfig?.dir) return Promise.resolve(false)
  return new Promise((resolve) => {
    let settled = false
    const finish = (ok) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), Math.max(1000, Number(timeoutMs) || 90000))
    timer.unref?.()
    try {
      const pool = getSharedLiveAsrPool()
      if (pool.isWarmFor({ path: speechConfig.dir, speed: 'fast', pack: speechConfig.pack || undefined, language: speechConfig.language || '', hotwords: speechConfig.hotwords || '' })) {
        finish(true)
        return
      }
      pool.warm({
        path: speechConfig.dir,
        speed: 'fast',
        pack: speechConfig.pack || undefined,
        language: speechConfig.language || '',
        hotwords: speechConfig.hotwords || '',
        onWarm: () => finish(true),
        onError: () => finish(false),
      })
    } catch {
      finish(false)
    }
  })
}

export function closeLocalLiveAsrPool() {
  sharedAsrPool?.close()
  sharedAsrPool = null
}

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

function doneSpeech(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || /^(?:complete|completed|done|完成|已完成)$/i.test(raw)) return '完成'
  if (/^(?:unknown|uncertain|paused)\b/i.test(raw)) return '我没能完成操作，请检查屏幕。'
  return raw.replace(/^complete\s*[:：]\s*/i, '').slice(0, 220)
}

function failureSpeech(response) {
  const reason = response?.reason || ''
  if (reason === 'user_rejected' || reason === 'rejected') return '这一步没有执行。'
  if (reason === 'needs_approval' || reason === 'approval_required' || reason === 'message_review') return '这一步需要你确认，确认后我再继续。'
  if (reason === 'cancelled' || reason === 'turn_complete' || reason === 'disconnected') return '操作已取消。'
  if (response?.status === 'unknown' || response?.uncertain) return '操作结果不确定，请先检查屏幕。'
  if (response?.status === 'partial') return '只完成了部分操作，请检查屏幕。'
  return '操作没有成功，请检查屏幕后重试。'
}

function isInputAction(a) {
  return a && a.name !== 'done' && a.name !== 'wait' && a.name !== 'mark' && a.name !== 'clear' && a.name !== 'move'
}

function keySimilarity(a, b) {
  const x = [...a]
  const y = [...b]
  if (!x.length || !y.length) return 0
  let prev = new Uint16Array(y.length + 1)
  let cur = new Uint16Array(y.length + 1)
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      cur[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    }
    ;[prev, cur] = [cur, prev]
    cur.fill(0)
  }
  return prev[y.length] / Math.min(x.length, y.length)
}

// A speculative plan for the first clause can be executed as soon as the user
// starts the second clause ("点击保存按钮" -> "点击保存按钮然后确认"). The
// remainder must begin with an explicit sequencing cue, never a correction or
// unrelated wording.
function isSequenceExtension(base, next) {
  const a = cleanTranscript(base)
  const b = cleanTranscript(next)
  if (!a || !b || b.length <= a.length) return false
  if (!b.toLowerCase().startsWith(a.toLowerCase())) return false
  const tail = b.slice(a.length).replace(/^[\s,，。.!！?？、;；:：]+/, '')
  return /^(?:然后|接着|随后|之后|并且|再(?:去|把|帮我|点击|打开|输入|确认|保存|关闭)?|and then\b|then\b|after that\b|finally\b)/i.test(tail)
}

const CLAUSE_TAIL_START_RE = /^(?:然后|接着|随后|之后|并且|再(?![见])(?:去|把|帮我|点击|打开|输入|确认|保存|关闭)?|and then\b|then\b|after that\b|finally\b)/i
const CLAUSE_TAIL_FIND_RE = /然后|接着|随后|之后|并且|再(?![见])|and then\b|then\b|after that\b|finally\b/i

// Only explicit correction/cancellation speech may interrupt an input that is
// already in flight. Ordinary ASR partial churn or trailing talk must never
// abort a mouse click/type that the user already asked for.
function explicitVoiceChange(text) {
  const value = cleanTranscript(text).trim()
  if (!value) return false
  if (isStopUtterance(value) || ['pause', 'stop'].includes(localControl(value))) return true
  return /(?:不对|错了|取消|算了|不要|别点|别动|停止|停下|停手|停一下|改口|改成|改为|换成|换一个|重新说|撤销|回退)/.test(value) ||
    /\b(?:stop|cancel|wrong|actually|instead|never mind|scratch that|undo)\b/i.test(value)
}

function isShortVoiceContinuation(text) {
  return /^(?:确认|确定|提交|保存|发送|关闭|打开|是的|对|好的|好|继续|下一步|完成|ok|yes|confirm|submit|save|send|close|open|continue|done)[。.!！]*$/i.test(
    cleanTranscript(text).trim(),
  )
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
  ownsBargeIn = true

  constructor({
    speech,
    plan,
    speak,
    speechFactory,
    synth,
    platform = process.platform,
    maxSteps = DEFAULT_MAX_STEPS,
    frameWaitMs = DEFAULT_FRAME_WAIT_MS,
    stepDelayMs = DEFAULT_STEP_DELAY_MS,
    micPrefs,
    asrPool,
    onStopCommand,
    speculative,
    speculativeExec,
    speculativeDelayMs = 110,
    speculativeExecStableMs = 220,
    finalCoalesceMs = 45,
    repairPauseMs = 1200,
    continuationMs = 420,
  } = {}) {
    const externalAsr = speech && typeof speech.push === 'function' ? speech : null
    if (!externalAsr && !speech?.dir) throw Error('本地实时语音缺少离线语音包')
    if (typeof plan !== 'function') throw Error('本地实时语音缺少视觉规划器')
    this.speechConfig = externalAsr ? { dir: '', pack: 'zh-en', language: 'auto' } : { ...speech }
    this.externalAsr = externalAsr
    this.plan = plan
    this.speak = typeof speak === 'function' ? speak : null
    this.ownsSynth = !synth
    this.synth = synth || createSapiSynthesizer({ platform, fallback: synthesize })
    this.speechFactory = speechFactory
    this.asrPool = asrPool || null
    this.platform = platform
    this.onStopCommand = typeof onStopCommand === 'function' ? onStopCommand : null
    this.maxSteps = Math.max(1, Math.min(24, Number(maxSteps) || DEFAULT_MAX_STEPS))
    this.frameWaitMs = Math.max(200, Number(frameWaitMs) || DEFAULT_FRAME_WAIT_MS)
    this.stepDelayMs = Math.max(0, Number(stepDelayMs) || 0)
    this.finalCoalesceMs = Math.max(0, Number(finalCoalesceMs) || 0)
    this.repairPauseMs = Math.max(200, Number(repairPauseMs) || 1200)
    this.continuationMs = Math.max(0, Number(continuationMs) || 0)
    // Unit tests using fake speech factories expect partials never to trigger
    // plans unless speculation is explicitly enabled. Real sessions enable it.
    this.speculative = speculative !== undefined ? Boolean(speculative) : !speechFactory
    this.speculativeDelayMs = Math.max(50, Number(speculativeDelayMs) || 220)
    // Streaming commit: once a ready speculative plan is based on a stable,
    // complete-looking partial, start executing without waiting for ASR final
    // or the VAD endpoint. Off by default for synthetic/fake ASR factories.
    this.speculativeExec = speculativeExec !== undefined ? Boolean(speculativeExec) : false
    this.speculativeExecStableMs = Math.max(40, Math.min(800, Number(speculativeExecStableMs) || 220))

    this.micPrefs = normalizeMicPrefs(micPrefs || {})
    this.vad = new AdaptiveVad({
      sensitivity: this.micPrefs.sensitivity,
      endpointMs: this.micPrefs.endpointMs,
    })
    this.echo = new TranscriptEcho()

    this.live = null
    this.fail = null
    this.closed = true
    this.busy = false
    this.turnActive = false
    this.dispatching = false
    this.bargeCandidate = null
    this.bargeResetTimer = null
    this.recording = false
    this.micTesting = false
    this.speech = null
    this.latestFrame = null
    this.frameSeq = 0
    this.taskEpoch = 0
    this.runController = null
    this.ttsController = null
    this.specController = null
    this.planning = false
    this.speculating = false
    this.specGoal = ''
    this.pendingSpecText = ''
    this.specRefreshText = ''
    this.specHoldTimer = null
    this.freezeFrames = false
    this.currentCall = null
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    this.lastSpoken = ''
    this.lastSpokenAt = 0
    this.ttsTailUntil = 0
    this.lastPartial = ''
    this.lastPartialAt = 0
    this.lastFinal = ''
    this.lastFinalAt = 0
    this.lastStopAt = -10_000
    this.lastPartialBargeAt = 0
    this.lastSpeechPrefetchAt = 0

    this.utteranceParts = []
    this.currentPartial = ''
    this.dispatchTimer = null
    this.partialIdleTimer = null
    this.repairWaiting = false
    this.continuedOnce = false
    this.specTimer = null
    this.specPlan = null
    this.specCount = 0
    this.earlyTimer = null
    this.earlyCommit = null
    this.earlyFollowUp = null
    this.queuedUtterance = null
  }

  get partialIdleMs() {
    return Math.max(this.micPrefs.endpointMs + 340, 620)
  }

  // The UI uses this to switch between distinct listening, working and
  // speaking island states without exposing planning internals.
  get working() {
    return Boolean(this.busy || this.planning || this.currentCall || this.speculating || this.dispatching || this.turnActive)
  }

  #notifyActivity() {
    try {
      this.live?.notifyActivity?.()
    } catch {}
  }

  #setDispatching(active) {
    const next = Boolean(active)
    if (this.dispatching === next) return
    this.dispatching = next
    this.#notifyActivity()
  }

  // True only when the user is producing a genuinely new utterance while a
  // plan/action is still running. Two consistent streaming partials are
  // required so ordinary ASR churn or a trailing syllable cannot cancel a
  // click that was already set in motion.
  #trackVoiceBarge(clean, now = Date.now()) {
    if (!clean || clean.length < 2 || isNoiseTranscript(clean)) return false
    if (isShortVoiceContinuation(clean)) return false
    const activeGoal = cleanTranscript(this.earlyCommit?.latest || this.goal || '')
    const candidateKey = normalizeGoalKey(clean)
    const activeKey = normalizeGoalKey(activeGoal)
    const related = Boolean(
      candidateKey && activeKey &&
        (candidateKey.startsWith(activeKey) || activeKey.startsWith(candidateKey) ||
          candidateKey.includes(activeKey) || activeKey.includes(candidateKey) ||
          keySimilarity(candidateKey, activeKey) >= 0.55)
    )
    if (related && !explicitVoiceChange(clean)) return false
    const previous = this.bargeCandidate
    const consistent = previous && (
      clean.startsWith(previous.text) || previous.text.startsWith(clean) ||
      keySimilarity(candidateKey, normalizeGoalKey(previous.text)) >= 0.6
    )
    if (consistent) {
      previous.text = clean
      previous.hits += 1
    } else {
      this.bargeCandidate = { text: clean, since: now, hits: 1 }
    }
    clearTimeout(this.bargeResetTimer)
    this.bargeResetTimer = null
    return explicitVoiceChange(clean) || (this.bargeCandidate.hits >= 2 && now - this.bargeCandidate.since >= 100)
  }

  #resetBargeTracking() {
    this.bargeCandidate = null
    clearTimeout(this.bargeResetTimer)
    this.bargeResetTimer = null
  }

  #clearEarlyState() {
    if (!this.bargeCandidate) {
      // Keep the candidate for a very short window: ASR can split the first
      // new-command syllable across a partial and the next one.
      this.bargeResetTimer = setTimeout(() => {
        this.bargeCandidate = null
        this.bargeResetTimer = null
      }, 450)
      this.bargeResetTimer.unref?.()
    }
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    this.earlyCommit = null
    this.earlyFollowUp = null
  }

  validateBatch(actions) {
    return isLocalLiveSequence(actions)
  }

  setMicPrefs(prefs = {}) {
    this.micPrefs = normalizeMicPrefs(prefs, this.micPrefs)
    this.vad.setPrefs({ sensitivity: this.micPrefs.sensitivity, endpointMs: this.micPrefs.endpointMs })
    return { ...this.micPrefs }
  }

  getMicPrefs() {
    return { ...this.micPrefs }
  }

  setMicTesting(active) {
    const next = Boolean(active)
    if (next === this.micTesting) return this.micTesting
    this.micTesting = next
    this.#clearUtteranceTimers()
    this.#clearEarlyState()
    this.utteranceParts = []
    this.currentPartial = ''
    this.#abortSpeculative()
    if (next) {
      try {
        this.ttsController?.abort()
        this.live?.stopAudio?.('mic_test')
      } catch {}
      try {
        this.speech?.flush?.()
      } catch {}
    } else {
      try {
        this.speech?.flush?.()
      } catch {}
    }
    return this.micTesting
  }

  headers() {
    return {}
  }

  bind(live, _write, fail) {
    this.live = live
    this.fail = fail
    this.closed = false
    if (this.externalAsr) {
      this.speech = this.externalAsr
      try { this.speech.setLookahead?.(false) } catch {}
      return
    }
    const { dir, pack, language, hotwords } = this.speechConfig
    const options = pack ? { pack, language, hotwords } : {}
    if (this.speechFactory) {
      this.speech = this.speechFactory(dir, (text, final) => this.#onSpeech(text, final), 'fast', options)
      this.speech.setLookahead?.(false)
      return
    }
    const pool = this.asrPool || getSharedLiveAsrPool()
    this.asrPool = pool
    pool.start({
      path: dir,
      speed: 'fast',
      pack: pack || 'zh-en',
      language: language || '',
      hotwords: this.micPrefs.hotwordsEnabled ? hotwords || '' : '',
      lookahead: false,
      onText: (text, final) => this.#onSpeech(text, final),
      onError: () => {
        if (!this.closed) {
          try { this.live?.handlers?.onError?.('本地语音识别引擎异常，请重开实时语音或检查语音包。') } catch {}
        }
      },
    })
    this.speech = {
      // While the recognizer is still loading, never queue live microphone
      // audio; otherwise old speech is decoded minutes later.
      push: (samples) => { if (pool.ready) pool.push(samples) },
      softDrain: () => (pool.ready ? pool.softDrain(1200) : Promise.resolve(false)),
      flush: () => { if (pool.ready) pool.flush() },
      close: () => pool.stop(),
    }
    // Preload SAPI warm worker in parallel with model connection.
    try { this.synth?.warm?.() } catch {}
  }

  pausedState() {
    return null
  }

  clearPaused() {}

  acceptsFrame() {
    return !this.freezeFrames
  }

  // Cancel current planning/reply state without tearing down the ASR stream.
  interrupt() {
    this.taskEpoch += 1
    this.runController?.abort()
    this.runController = null
    this.ttsController?.abort()
    this.ttsController = null
    this.#abortSpeculative()
    this.#clearUtteranceTimers()
    this.#clearEarlyState()
    this.#resetBargeTracking()
    this.utteranceParts = []
    this.currentPartial = ''
    this.planning = false
    this.freezeFrames = false
    this.currentCall = null
    this.busy = false
    this.turnActive = false
    this.dispatching = false
    this.bargeCandidate = null
    clearTimeout(this.bargeResetTimer)
    this.bargeResetTimer = null
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    this.queuedUtterance = null
    this.#notifyActivity()
  }

  dispose() {
    if (this.closed) return
    this.closed = true
    this.interrupt()
    try {
      if (this.speech && !this.speechFactory && !this.externalAsr) {
        this.speech.close?.() // pool.stop(): keeps shared worker warm
      } else {
        this.speech?.close?.()
      }
    } catch {}
    this.speech = null
    if (this.ownsSynth) {
      try { this.synth?.close?.() } catch {}
    }
  }

  // Direct PCM path from LiveSession.pushAudio (avoids base64 round-trip).
  pushPcm(samples) {
    if (this.closed || !samples?.length) return true
    if (!this.live?.ready || !this.live?.micActive) return true
    try {
      this.speech?.push?.(samples)
    } catch {}
    let activity = null
    try {
      activity = this.vad.push(samples)
    } catch {}
    if (!activity) return true

    if (this.vad.speechActive && this.live.screenSharing && !this.freezeFrames) {
      const now = Date.now()
      if (now - this.lastSpeechPrefetchAt >= 360) {
        this.lastSpeechPrefetchAt = now
        this.#prefetchFrame()
      }
    }

    if (!this.micTesting) {
      // User resumed speaking before a pending dispatch fired (e.g. a natural
      // mid-sentence pause): keep the accumulated parts and wait for the next
      // endpoint instead of executing the truncated first clause.
      if ((activity.started || activity.bargeStarted) && this.dispatchTimer) {
        if (this.includePartialOnDispatch && this.currentPartial && this.utteranceParts.at(-1) !== this.currentPartial) {
          this.utteranceParts.push(this.currentPartial)
        }
        clearTimeout(this.dispatchTimer)
        this.dispatchTimer = null
        this.includePartialOnDispatch = false
        if (!this.planning && !this.currentCall && !this.busy) this.#setDispatching(false)
      }
      // Sustained voice onset while assistant is speaking -> immediate full-duplex
      // barge-in stop of playback (when WebRTC echo cancellation is active).
      if (this.micPrefs.bargeIn && this.micPrefs.echoCancellation !== false && this.live.speaking && activity.bargeStarted) {
        try {
          this.ttsController?.abort()
          this.ttsController = null
          this.live.stopAudio('barge_in')
        } catch {}
      }
      // The assistant's own playback may still be barged-in acoustically below.
      // Do not cancel an in-flight local plan/input just because the user is
      // still speaking or there is background speech around the microphone;
      // transcript logic decides whether it is a real correction.
      // Silence endpoint: flush remaining ASR tokens without ending the stream.
      if (activity.ended) {
        this.#onVadUtteranceEnd()
      }
    }
    return true
  }

  #bargeInLive(reason) {
    try {
      this.live?.interrupt?.(reason)
    } catch {
      this.interrupt()
    }
    // Interrupt advances the session turn and drops the old frame binding.
    // Request a fresh frame immediately so the replacement command can start
    // planning without waiting for the next periodic screenshot tick.
    this.#prefetchFrame()
  }

  #executeStop() {
    this.interrupt()
    try {
      this.onStopCommand?.()
    } catch {}
    if (this.live?.ready) {
      try {
        this.live.interrupt('user_interrupt')
      } catch {}
      const epoch = this.taskEpoch
      void this.#respond(epoch, '已停止。')
    }
  }

  #prefetchFrame() {
    if (!this.live?.screenSharing || this.freezeFrames || this.closed) return
    try {
      const fn = this.live.handlers?.onPrefetchFrame || this.live.handlers?.onFreshFrame
      fn?.()
    } catch {}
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

  #isEchoText(clean) {
    const activeTts = Boolean(this.live?.speaking || Date.now() < this.ttsTailUntil)
    return this.echo.isEcho(clean, { activeTts })
  }

  // Streaming commit relations are only meaningful for the currently committed
  // utterance or its immediate post-action continuation window.
  #earlyRelation(text, { strongOnly = false } = {}) {
    const commit = this.earlyCommit
    const follow = this.earlyFollowUp
    if (!commit && !follow) return null
    const base = commit?.goal || follow?.goal || ''
    const current = commit?.latest || follow?.latest || base
    const kb = normalizeGoalKey(base)
    const kc = normalizeGoalKey(current)
    const ki = normalizeGoalKey(text)
    if (!kb || !ki) return null
    if (ki === kc || ki === kb) return { kind: 'same', combined: current }
    if (kc.startsWith(ki) && ki.length >= 2) return { kind: 'shrink', combined: current }
    if (ki.startsWith(kc)) return { kind: 'extend', combined: cleanTranscript(text) }
    if (ki.startsWith(kb)) return { kind: 'extend', combined: cleanTranscript(text) }
    if (kb.startsWith(ki) && ki.length >= Math.max(2, kb.length - 2)) return { kind: 'shrink', combined: current }
    const trimmed = cleanTranscript(text).trim()
    if (CLAUSE_TAIL_START_RE.test(trimmed)) {
      if (kc.endsWith(ki)) return { kind: 'same', combined: current }
      // Build the compound clause without duplicating a tail that is already
      // present after a growing prefix (e.g. "点击保存按钮" + "然后确认").
      const rawBase = cleanTranscript(base)
      const rawCurrent = cleanTranscript(current)
      let stem = rawCurrent
      if (rawCurrent.startsWith(rawBase)) {
        const suffix = rawCurrent.slice(rawBase.length)
        const tail = suffix.match(CLAUSE_TAIL_FIND_RE)
        const tailKey = tail ? normalizeGoalKey(tail[0]) : ''
        if (tail && tailKey && (ki.startsWith(tailKey) || tailKey.startsWith(ki))) {
          stem = rawCurrent.slice(0, rawBase.length + tail.index)
        }
      }
      return { kind: 'tail', combined: joinUtteranceParts([stem, trimmed]) }
    }
    if (strongOnly) return null
    // ASR sometimes revises a character in the same sentence after the early
    // commit. Never treat a correction / cancellation / new short command as
    // a continuation.
    if (!/(?:不对|不是|错了|错了|取消|算了|不要|别|停|改|换|不)/.test(trimmed) && keySimilarity(kb, ki) >= 0.78) {
      return { kind: 'revise', combined: trimmed }
    }
    return null
  }

  #acceptEarlyPartial(rel, clean) {
    const commit = this.earlyCommit
    const follow = this.earlyFollowUp
    const combined = rel.combined
    if (commit) {
      commit.latest = combined
      this.lastPartial = clean
      this.lastPartialAt = Date.now()
      this.currentPartial = combined
      if (this.currentCall || this.planning || this.busy) this.goal = combined
      this.#pushTranscript(combined, false)
      return
    }
    if (follow) {
      follow.latest = combined
      this.lastPartial = clean
      this.lastPartialAt = Date.now()
      this.currentPartial = combined
      this.#pushTranscript(combined, false)
    }
  }

  #isPureEarlyGrowth(goal, combined) {
    const kg = normalizeGoalKey(goal)
    const kc = normalizeGoalKey(combined)
    if (!kg || kc.length <= kg.length || !kc.startsWith(kg)) return false
    return !CLAUSE_TAIL_FIND_RE.test(cleanTranscript(combined).slice(cleanTranscript(goal).length))
  }

  #acceptEarlyFinal(rel) {
    const commit = this.earlyCommit
    const follow = this.earlyFollowUp
    const combined = rel.combined
    const pureGrowth = Boolean(combined && this.#isPureEarlyGrowth(commit?.goal || follow?.goal, combined))
    this.currentPartial = ''
    clearTimeout(this.partialIdleTimer)
    this.partialIdleTimer = null
    clearTimeout(this.dispatchTimer)
    this.dispatchTimer = null
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    this.includePartialOnDispatch = false
    this.utteranceParts = []
    if (commit) {
      commit.latest = combined
      if (!pureGrowth) commit.finalExtended = true
      if (this.currentCall || this.planning || this.busy) this.goal = combined
      this.#pushTranscript(combined, true)
      return
    }
    if (follow) {
      follow.latest = combined
      this.#pushTranscript(combined, true)
      // The final only completed a longer label for the same already-executed
      // step ("点击保存" -> "点击保存按钮"). Keep the follow window open for a
      // possible next clause, but never dispatch the same step a second time.
      if (pureGrowth) return
      const history = follow.history.slice()
      this.earlyFollowUp = null
      this.#pushTranscript(combined, true)
      this.#handleUtterance(combined, { history, steps: history.length })
    }
  }

  #onSpeech(text, final) {
    if (this.closed) return
    const now = Date.now()
    let clean = cleanTranscript(text)
    if (isNoiseTranscript(clean)) return
    if (this.micPrefs.hotwordsEnabled && this.speechConfig.hotwords) {
      try {
        clean = applySpeechHotwords(clean, this.speechConfig.hotwords) || clean
      } catch {}
    }

    if (this.micTesting) {
      try {
        this.live?.handlers?.onMicTest?.({ text: clean, final: Boolean(final) })
      } catch {}
      return
    }

    // Whole-utterance stop words always cut through — never treated as echo.
    if (isStopUtterance(clean)) {
      if (now - this.lastStopAt < 1500 && clean === this.lastStopText) return
      this.lastStopAt = now
      this.lastStopText = clean
      this.#executeStop()
      return
    }

    if (!final) {
      // Same-utterance continuation / ASR revision after an early streaming
      // commit must not barge-in or restart the action that just started.
      // Strong relations are checked before echo filtering because the user
      // may still be saying the committed prefix while TTS acknowledges it.
      const strong = this.#earlyRelation(clean, { strongOnly: true })
      if (strong) {
        if (strong.kind === 'same' || strong.kind === 'shrink') return
        this.#acceptEarlyPartial(strong, clean)
        return
      }
      // Drop TTS acoustic self-echo (neither triggers barge-in nor executes).
      if (this.#isEchoText(clean)) return
      const inFlight = Boolean(this.planning || this.currentCall || this.busy)
      let barged = false
      const early = this.earlyCommit || this.earlyFollowUp
      if (early) {
        if (clean.length < 2) return
        const fuzzy = this.#earlyRelation(clean)
        if (fuzzy) {
          if (fuzzy.kind === 'same' || fuzzy.kind === 'shrink') return
          this.#acceptEarlyPartial(fuzzy, clean)
          return
        }
        // Same-utterance trailing fragments must not abort an in-flight click.
        // A genuinely new utterance (two consistent partials) is a real
        // barge-in: stop the current plan/input, switch the HUD back to
        // listening, and start recognizing the replacement command.
        if (this.earlyCommit && inFlight) {
          if (this.#trackVoiceBarge(clean, now) && now - this.lastPartialBargeAt > 500) {
            this.lastPartialBargeAt = now
            this.#resetBargeTracking()
            this.#clearEarlyState()
            this.#bargeInLive('barge_in')
            this.utteranceParts = []
            this.currentPartial = ''
            barged = true
          } else return
        } else {
          this.#clearEarlyState()
          this.currentPartial = ''
          this.utteranceParts = []
        }
      }
      if (clean === this.lastPartial && now - this.lastPartialAt < 100) return
      // Speaking a new command while planning or acting interrupts the old
      // turn. Explicit correction/cancel words interrupt on the first partial;
      // other new commands require two consistent partials.
      if ((this.planning || this.currentCall || this.busy) && clean.length >= 2 && !barged &&
          now - this.lastPartialBargeAt > 500) {
        if (explicitVoiceChange(clean) || this.#trackVoiceBarge(clean, now)) {
          this.lastPartialBargeAt = now
          this.#resetBargeTracking()
          this.#clearEarlyState()
          this.#bargeInLive('barge_in')
          this.utteranceParts = []
          this.currentPartial = ''
        }
      }
      this.lastPartial = clean
      this.lastPartialAt = now
      this.currentPartial = clean
      const partialText = joinUtteranceParts([...this.utteranceParts, clean])
      this.#pushTranscript(partialText, false)
      this.#kickPartialIdle()
      if (this.speculative) this.#scheduleSpeculative(partialText)
      this.#scheduleEarlyCommit()
      return
    }

    // Early-committed turn: absorb its final. Same text is already executing;
    // an extended goal ("然后确认") is queued for the next step or a follow-up
    // turn carrying the already-executed action history.
    const strongFinal = this.#earlyRelation(clean, { strongOnly: true })
    if (strongFinal) {
      if (strongFinal.kind === 'same' || strongFinal.kind === 'shrink') {
        // Partials already extended the committed goal; this final confirms
        // that extension. If the first action already finished, start the
        // follow-up turn now with its history. Otherwise mark the extension
        // final so #afterToolOutcome continues immediately once it completes.
        if (this.earlyFollowUp) {
          const follow = this.earlyFollowUp
          if (normalizeGoalKey(follow.latest) !== normalizeGoalKey(follow.goal)) {
            this.lastFinal = clean
            this.lastFinalAt = now
            this.#acceptEarlyFinal({ kind: 'same', combined: follow.latest })
            return
          }
        }
        if (this.earlyCommit && strongFinal.kind === 'same') this.earlyCommit.finalExtended = true
        this.currentPartial = ''
        clearTimeout(this.partialIdleTimer)
        this.partialIdleTimer = null
        this.#pushTranscript(strongFinal.combined, true)
        return
      }
      this.lastFinal = clean
      this.lastFinalAt = now
      this.#acceptEarlyFinal(strongFinal)
      return
    }
    if (this.#isEchoText(clean)) return
    if (this.earlyCommit || this.earlyFollowUp) {
      const late = this.#earlyRelation(clean)
      if (late && late.kind !== 'same' && late.kind !== 'shrink') {
        this.lastFinal = clean
        this.lastFinalAt = now
        this.#acceptEarlyFinal(late)
        return
      }
      // Do not cancel a click/type already in flight because the recognizer
      // finalized unrelated trailing words. Run that command after the current
      // action finishes instead of dropping or aborting it.
      if (this.earlyCommit && (this.currentCall || this.planning || this.busy) && !explicitVoiceChange(clean)) {
        this.queuedUtterance = clean
        this.#pushTranscript(clean, true)
        return
      }
      this.#clearEarlyState()
    }

    if (clean === this.lastFinal && now - this.lastFinalAt < 500) return
    this.lastFinal = clean
    this.lastFinalAt = now
    this.lastPartial = ''
    this.currentPartial = ''
    clearTimeout(this.partialIdleTimer)
    this.partialIdleTimer = null

    // Replacement command arriving while previous command is still executing:
    // let the in-flight input finish and queue the new command unless the user
    // explicitly corrected or cancelled it. Planning-only turns can be replaced
    // immediately because no input has been dispatched yet.
    if ((this.planning || this.currentCall) && !goalsMatch(clean, this.goal)) {
      if (this.currentCall && !explicitVoiceChange(clean)) {
        this.queuedUtterance = clean
        this.#pushTranscript(clean, true)
        return
      }
      this.utteranceParts = []
      this.#handleUtterance(clean)
      return
    }

    if (this.utteranceParts.at(-1) !== clean) this.utteranceParts.push(clean)
    const finalText = joinUtteranceParts(this.utteranceParts)
    this.#pushTranscript(finalText, true)
    // Receive-immediately execution: when a ready speculative plan already
    // matches this stable final, commit it now instead of waiting for the VAD
    // hangover, worker drain or coalescing timer.
    if (this.speculativeExec && this.#canEarlyCommit(finalText)) {
      this.#commitEarly(finalText)
      return
    }
    // A clause final can arrive while the user is already speaking the next
    // clause ("点击保存按钮，然后确认"). Hold it until the next VAD endpoint so
    // both clauses are planned as one utterance.
    if (!this.vad.speechActive) this.#scheduleDispatch(this.finalCoalesceMs)
  }

  #kickPartialIdle() {
    clearTimeout(this.partialIdleTimer)
    this.partialIdleTimer = setTimeout(() => {
      this.partialIdleTimer = null
      if (this.closed || this.vad.speechActive || this.micTesting) return
      this.#onVadUtteranceEnd()
    }, this.partialIdleMs)
    this.partialIdleTimer.unref?.()
  }

  #canEarlyCommit(text) {
    if (!this.speculativeExec || this.closed || this.micTesting) return false
    if (this.planning || this.currentCall || this.busy || this.earlyCommit) return false
    if (!this.live?.ready || !this.live?.screenSharing) return false
    const spec = this.specPlan
    if (!spec || !spec.actions?.length) return false
    if (Date.now() - spec.at > 12_000) return false
    if (!text || text.length < 2 || isNoiseTranscript(text)) return false
    if (unfinished(text) || amendSpeech(text).pending || localControl(text)) return false
    if (isSequenceExtension(spec.goal, text)) {
      const prefixStep = spec.actions.filter((action) => action?.name !== 'done')
      if (!prefixStep.length || !prefixStep.some(isInputAction) || !isLocalLiveSequence(prefixStep)) return false
    } else if (!goalsMatch(spec.goal, text)) return false
    if (!isLocalLiveSequence(spec.actions)) return false
    if (!spec.actions.some(isInputAction)) return false
    return true
  }

  #scheduleEarlyCommit() {
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    if (!this.speculativeExec || this.closed || this.micTesting) return
    if (this.planning || this.currentCall || this.busy || this.earlyCommit) return
    const text = joinUtteranceParts([...this.utteranceParts, this.currentPartial])
    if (!this.#canEarlyCommit(text)) return
    // "点击保存按钮然后确认": as soon as the second clause begins, the first
    // clause is linguistically complete and its plan is already ready. Run it
    // right now instead of waiting for the user to finish the whole sentence.
    if (this.specPlan && isSequenceExtension(this.specPlan.goal, text)) {
      this.#commitEarly(text)
      return
    }
    const alreadyStable = Date.now() - this.lastPartialAt
    const wait = Math.max(0, this.speculativeExecStableMs - alreadyStable)
    this.earlyTimer = setTimeout(() => {
      this.earlyTimer = null
      if (this.closed || this.micTesting || this.planning || this.currentCall || this.busy || this.earlyCommit) return
      const current = joinUtteranceParts([...this.utteranceParts, this.currentPartial])
      if (current !== text) {
        this.#scheduleEarlyCommit()
        return
      }
      if (!this.#canEarlyCommit(current)) return
      if (Date.now() - this.lastPartialAt < this.speculativeExecStableMs - 15) {
        this.#scheduleEarlyCommit()
        return
      }
      this.#commitEarly(current)
    }, wait)
    this.earlyTimer.unref?.()
  }

  #commitEarly(text) {
    if (!this.#canEarlyCommit(text)) return false
    this.earlyCommit = { goal: text, latest: text, at: Date.now() }
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    clearTimeout(this.partialIdleTimer)
    this.partialIdleTimer = null
    clearTimeout(this.dispatchTimer)
    this.dispatchTimer = null
    clearTimeout(this.specTimer)
    this.specTimer = null
    this.includePartialOnDispatch = false
    this.utteranceParts = []
    this.currentPartial = ''
    this.lastPartial = ''
    this.#handleUtterance(text, { keepEarly: true })
    return true
  }

  #onVadUtteranceEnd() {
    if (this.closed || this.micTesting) return
    if (!this.utteranceParts.length && !this.currentPartial) return
    // Silence endpoint reached with a ready speculative plan for the stable
    // partial: execute immediately. Skip softDrain/final coalescing because
    // the speculative plan already fixes the text and frame; any late worker
    // final is absorbed as a duplicate continuation.
    if (this.speculativeExec && this.currentPartial) {
      const readyText = joinUtteranceParts([...this.utteranceParts, this.currentPartial])
      if (this.#canEarlyCommit(readyText)) {
        this.#commitEarly(readyText)
        return
      }
    }
    // Already executing the only clause of this utterance: still finalize the
    // recognizer stream so the next utterance starts from a clean generation,
    // but never dispatch the duplicate final.
    if (!this.utteranceParts.length && !this.currentPartial && (this.earlyCommit || this.earlyFollowUp)) {
      try {
        if (typeof this.speech?.softDrain === 'function') void this.speech.softDrain()
        else this.speech?.flush?.()
      } catch {}
      return
    }
    const epoch = this.taskEpoch
    const finalAt = this.lastFinalAt
    const partialAt = this.currentPartial
    // The user has stopped speaking. Switch the island to "working" right
    // now, even while the local ASR finishes draining the tail of the audio.
    this.#setDispatching(true)
    let drain = null
    try {
      if (typeof this.speech?.softDrain === 'function') drain = this.speech.softDrain()
      else if (typeof this.speech?.drain === 'function' && !this.speechFactory) drain = this.speech.drain()
    } catch {}
    // Give non-terminating worker drain a short window to deliver its final.
    // When a real softDrain promise is available, wait for the worker FIFO to
    // finish first: on a busy CPU the queued PCM can take longer than 220ms,
    // and dispatching the partial early would execute a truncated command and
    // then treat the real final as a second command.
    if (drain && typeof drain.then === 'function') {
      void drain
        .then(() => {
          if (this.closed || this.micTesting || epoch !== this.taskEpoch) return
          if (this.lastFinalAt !== finalAt || this.currentPartial !== partialAt || this.vad.speechActive ||
              (!partialAt && !this.utteranceParts.length)) {
            if (!this.planning && !this.currentCall && !this.busy) this.#setDispatching(false)
            return
          }
          this.#scheduleDispatch(Math.max(12, this.finalCoalesceMs), { includePartial: true })
        })
        .catch(() => { this.#setDispatching(false) })
      return
    }
    if (this.vad.speechActive) {
      this.#setDispatching(false)
      return
    }
    const hasPendingSegments = this.utteranceParts.length > 0
    this.#scheduleDispatch(hasPendingSegments ? this.finalCoalesceMs : Math.max(90, this.finalCoalesceMs + 25), { includePartial: true })
  }

  #clearUtteranceTimers() {
    clearTimeout(this.dispatchTimer)
    this.dispatchTimer = null
    clearTimeout(this.partialIdleTimer)
    this.partialIdleTimer = null
    clearTimeout(this.specTimer)
    this.specTimer = null
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    this.includePartialOnDispatch = false
    this.repairWaiting = false
    this.continuedOnce = false
  }

  #scheduleDispatch(delayMs, { includePartial = false } = {}) {
    if (includePartial) this.includePartialOnDispatch = true
    this.#setDispatching(true)
    clearTimeout(this.dispatchTimer)
    this.dispatchTimer = setTimeout(() => {
      this.dispatchTimer = null
      void this.#flushUtterance()
    }, Math.max(0, delayMs))
    this.dispatchTimer.unref?.()
  }

  async #flushUtterance() {
    if (this.closed || this.micTesting) return
    const parts = this.utteranceParts.slice()
    if (this.includePartialOnDispatch && this.currentPartial) parts.push(this.currentPartial)
    this.includePartialOnDispatch = false
    const text = joinUtteranceParts(parts)
    if (!text || isNoiseTranscript(text)) {
      this.utteranceParts = []
      this.#setDispatching(false)
      return
    }
    if (this.earlyCommit || this.earlyFollowUp) {
      const rel = this.#earlyRelation(text)
      if (rel) {
        if (rel.kind === 'same' || rel.kind === 'shrink') {
          this.currentPartial = ''
          this.utteranceParts = []
          this.#setDispatching(false)
          return
        }
        this.#acceptEarlyFinal(rel)
        return
      }
      this.#clearEarlyState()
    }
    const amended = amendSpeech(text)
    if (amended.pending && this.repairPauseMs > 0) {
      if (this.repairWaiting) {
        // Still no replacement after the repair pause: ask instead of executing
        // the retracted prefix.
        this.repairWaiting = false
        this.utteranceParts = []
        this.currentPartial = ''
        await this.#respond(this.taskEpoch, '请告诉我需要改成什么。')
        return
      }
      // User paused mid-correction ("点击保存不对..."). Give time to supply
      // replacement; never execute the retracted prefix.
      this.utteranceParts = parts
      this.repairWaiting = true
      this.#scheduleDispatch(this.repairPauseMs)
      return
    }
    this.repairWaiting = false
    if (unfinished(text) && !this.continuedOnce && this.continuationMs > 0) {
      this.continuedOnce = true
      this.utteranceParts = parts
      this.#scheduleDispatch(this.continuationMs, { includePartial: true })
      return
    }
    this.utteranceParts = []
    this.currentPartial = ''
    this.continuedOnce = false
    this.#handleUtterance(amended.text || text)
  }

  #scheduleSpeculative(partialText) {
    if (!this.speculative || !partialText || partialText.length < 2) return
    if (isNoiseTranscript(partialText) || unfinished(partialText) || amendSpeech(partialText).pending) return
    if (this.planning || this.currentCall || this.micTesting || this.closed) return
    // A ready plan already covers a short suffix of growth: keep its pinned
    // frame alive and reuse it instead of racing another vision request.
    const ready = this.specPlan
    if (ready?.goal && goalsMatch(ready.goal, partialText) && (partialText.startsWith(ready.goal) || ready.goal.startsWith(partialText))) {
      this.#holdSpecFrame()
      return
    }
    if (this.speculating) {
      // Keep this request alive while the same sentence continues. Streaming
      // ASR changes the partial every 100-160ms; aborting and restarting on
      // every few extra characters meant a slow vision model never finished
      // before the user stopped talking. Remember only the newest wording for
      // one bounded retry if the completed plan does not cover it.
      this.specRefreshText = partialText
      return
    }
    if (this.specCount >= 4) return
    this.pendingSpecText = partialText
    if (this.specTimer) return
    // Do not reset this timer on every incoming partial. Streaming ASR emits a
    // new partial every 100-160ms; resetting would starve speculative planning
    // until the user stops talking. Fire once shortly after the first partial
    // and always plan the newest accumulated wording available at that time.
    this.specTimer = setTimeout(() => {
      this.specTimer = null
      const text = this.pendingSpecText
      this.pendingSpecText = ''
      void this.#startSpeculative(text)
    }, this.speculativeDelayMs)
    this.specTimer.unref?.()
  }

  #holdSpecFrame(ms = 2600) {
    clearTimeout(this.specHoldTimer)
    this.specHoldTimer = setTimeout(() => {
      this.specHoldTimer = null
      if (!this.planning && !this.currentCall) {
        this.freezeFrames = false
        this.#notifyActivity()
      }
    }, ms)
    this.specHoldTimer.unref?.()
  }

  #abortSpeculative({ preservePlan = false } = {}) {
    clearTimeout(this.specTimer)
    this.specTimer = null
    clearTimeout(this.specHoldTimer)
    this.specHoldTimer = null
    this.specController?.abort()
    this.specController = null
    if (!preservePlan) this.specPlan = null
    this.speculating = false
    this.specGoal = ''
    this.pendingSpecText = ''
    this.specRefreshText = ''
    if (!this.planning && !preservePlan) this.freezeFrames = false
    this.#notifyActivity()
  }

  async #startSpeculative(text) {
    if (this.closed || !this.live?.ready || !this.live.screenSharing || !text) return
    if (this.planning || this.currentCall || this.micTesting || this.busy) return
    if (this.specCount >= 4) return
    const frame = this.#frame()
    if (!frame) return
    this.specCount += 1
    this.speculating = true
    this.specGoal = text
    this.#notifyActivity()
    const controller = (this.specController = new AbortController())
    const signal = controller.signal
    this.freezeFrames = true
    let produced = false
    try {
      const actions = await this.plan({
        goal: text,
        history: [],
        rounds: 1,
        image: frame.dataUrl,
        frameId: frame.frameId,
        signal,
        speculative: true,
      })
      if (signal.aborted || this.closed || this.micTesting) return
      if (Array.isArray(actions) && actions.length) {
        this.specPlan = { key: normalizeGoalKey(text), goal: text, actions, frameId: frame.frameId, at: Date.now() }
        produced = true
      }
    } catch {
      // Speculative failures are silent; committed turn will plan normally.
    } finally {
      if (this.specController === controller) this.specController = null
      this.speculating = false
      if (!this.closed && this.specPlan) {
        // Hold the tagged frame through the remaining utterance so final speech
        // reuses this exact plan instead of paying a second vision round-trip.
        // A short safety timer unfreezes the screen if no command follows.
        this.#holdSpecFrame()
      } else if (!this.planning) {
        this.freezeFrames = false
      }
      this.#notifyActivity()
      this.#scheduleEarlyCommit()
      const latest = this.specRefreshText
      this.specRefreshText = ''
      const covered = this.specPlan && latest && (
        goalsMatch(this.specPlan.goal, latest) || isSequenceExtension(this.specPlan.goal, latest) ||
        latest.startsWith(this.specPlan.goal)
      )
      if (!signal.aborted && !covered && latest && this.specCount < 4 &&
          !this.closed && !this.planning && !this.currentCall && !this.busy && !this.micTesting) {
        // The wording moved past a ready-but-stale speculative goal. Keep the
        // useful prefix only if it still matches; otherwise refresh against
        // the newer wording while the user is still speaking.
        if (this.specPlan) this.specPlan = null
        this.#scheduleSpeculative(latest)
      }
    }
  }

  #handleUtterance(text, { keepEarly = false, history = null, steps = 0 } = {}) {
    if (this.closed) return
    if (isStopUtterance(text)) {
      this.#executeStop()
      return
    }
    if (localControl(text) === 'pause') {
      this.#bargeInLive('pause')
      this.onStopCommand?.('pause')
      void this.#respond(this.taskEpoch, '已暂停。')
      return
    }
    if (this.live?.speaking || this.planning || this.currentCall) {
      this.#bargeInLive('barge_in')
    }
    if (!keepEarly) this.#clearEarlyState()
    this.taskEpoch += 1
    this.runController?.abort()
    this.runController = null
    this.goal = text
    this.history = Array.isArray(history) ? history.map((action) => ({ ...action })) : []
    this.steps = Math.max(0, Number(steps) || 0)
    this.staleRetries = 0
    this.turnActive = true
    this.dispatching = false
    this.busy = true
    this.#resetBargeTracking()
    this.#notifyActivity()

    // Reuse an already-computed speculative plan if it matches the final goal
    // and its exact frame is still the current bound frame.
    const spec = this.specPlan
    this.#abortSpeculative()
    this.specCount = 0
    if (spec && this.history.length === 0 && Date.now() - spec.at < 12_000) {
      const ctx = this.live?.frameContext
      const maxAge = Number(this.live?.maxFrameAgeMs) || 5_000
      const freshEnough = ctx && ctx.reliable && ctx.frameId === spec.frameId && Date.now() - ctx.capturedAt <= maxAge - 300
      const sequence = isSequenceExtension(spec.goal, text)
      const exact = !sequence && goalsMatch(spec.goal, text) && spec.actions.some(isInputAction) && isLocalLiveSequence(spec.actions)
      const prefixStep = sequence
        ? spec.actions.filter((action) => action?.name !== 'done')
        : null
      const prefix = prefixStep?.length && prefixStep.some(isInputAction) && isLocalLiveSequence(prefixStep)
      if (freshEnough && (exact || prefix)) {
        const epoch = this.taskEpoch
        if (!this.live?.screenSharing) {
          void this.#respond(epoch, '请先开启共享画面，然后再说一次指令。')
          return
        }
        this.freezeFrames = true
        if (exact) {
          const nonDone = spec.actions.filter((a) => a?.name !== 'done')
          const last = spec.actions.at(-1)
          const includesDone = last?.name === 'done'
          this.#emitToolCall(epoch, { frameId: spec.frameId }, spec.actions, {
            doneText: includesDone ? last?.text : '',
            nonDoneCount: nonDone.length,
          })
        } else {
          // Execute the first clause now; the next plan step receives the full
          // compound instruction plus the already-executed action history.
          this.#emitToolCall(epoch, { frameId: spec.frameId }, prefixStep, { nonDoneCount: prefixStep.length })
        }
        return
      }
    }

    if (!this.live?.screenSharing) {
      const epoch = this.taskEpoch
      void this.#respond(epoch, '请先开启共享画面，然后再说一次指令。')
      return
    }
    void this.#planNext()
  }

  submit(text) {
    const clean = typeof text === 'string' ? cleanTranscript(text) : ''
    if (this.closed || !clean) return false
    this.utteranceParts = []
    this.currentPartial = ''
    this.#clearUtteranceTimers()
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
      // Throttle fresh-frame requests so a slow screenshot is not starved.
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

  #emitToolCall(epoch, frame, actions, { doneText = '', nonDoneCount } = {}) {
    const callId = 'local-' + randomUUID().replace(/-/g, '').slice(0, 12)
    const last = actions.at(-1)
    const includesDone = last?.name === 'done'
    this.currentCall = {
      id: callId,
      epoch,
      actions,
      includesDone,
      doneText: includesDone ? last?.text : doneText,
      frameId: frame.frameId,
    }
    this.planning = false
    this.#notifyActivity()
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
    void nonDoneCount
  }

  async #planNext({ retryStale = false, freshAfter = 0 } = {}) {
    if (this.closed || !this.live?.ready || !this.live.screenSharing) return
    this.#abortSpeculative()
    const epoch = this.taskEpoch
    const controller = (this.runController = new AbortController())
    const signal = controller.signal
    this.planning = true
    this.busy = true
    this.freezeFrames = false
    this.#notifyActivity()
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
        this.freezeFrames = false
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
          this.freezeFrames = false
          void this.#planNext({ retryStale: true, freshAfter: Date.now() })
        } else {
          this.planning = false
          await this.#respond(epoch, '画面已经变化，请重新说一次指令。')
        }
        return
      }
      this.#emitToolCall(epoch, frame, actions)
    } catch {
      if (!signal.aborted && !this.closed && epoch === this.taskEpoch) {
        this.planning = false
        this.busy = false
        this.freezeFrames = false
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
    this.#notifyActivity()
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
        const queued = this.queuedUtterance
        this.queuedUtterance = null
        if (this.earlyCommit) {
          const early = this.earlyCommit
          const history = executed.map((action) => ({ ...action }))
          if (queued) {
            const text = isShortVoiceContinuation(queued)
              ? joinUtteranceParts([early.latest || early.goal, '然后', queued])
              : queued
            this.earlyCommit = null
            this.earlyFollowUp = null
            this.#handleUtterance(text, { history, steps: history.length })
            return
          }
          // The user finished a second clause while the first action was still
          // executing. Continue immediately with the full goal and the
          // already-executed action history instead of waiting for another
          // final transcript that will never arrive.
          if (early.finalExtended && normalizeGoalKey(early.latest) !== normalizeGoalKey(early.goal) &&
            !this.#isPureEarlyGrowth(early.goal, early.latest)) {
            this.earlyCommit = null
            this.earlyFollowUp = null
            this.#handleUtterance(early.latest, { history, steps: history.length })
            return
          }
          this.earlyFollowUp = {
            goal: early.goal,
            latest: early.latest,
            history,
            at: Date.now(),
          }
        } else if (queued) {
          const history = executed.map((action) => ({ ...action }))
          const text = isShortVoiceContinuation(queued)
            ? joinUtteranceParts([this.goal, '然后', queued])
            : queued
          this.earlyCommit = null
          this.earlyFollowUp = null
          this.#handleUtterance(text, { history, steps: history.length })
          return
        }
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
      // Give the UI a brief settle window before grabbing the post-action
      // frame; this also avoids racing the next frame capture against the
      // tool-result acknowledgement.
      await this.#sleep(Math.max(35, this.stepDelayMs), controller.signal)
      if (controller.signal.aborted || this.closed || epoch !== this.taskEpoch) return
      // Never plan the next step from a pre-action screenshot: wait for a frame
      // captured after the previous input settled.
      void this.#planNext({ freshAfter: Date.now() })
      return
    }
    if (response.reason === 'frame_binding_unavailable' && this.staleRetries < 2) {
      this.staleRetries++
      void this.#planNext({ freshAfter: Date.now() })
      return
    }
    if (response.status === 'failed' && !response.executed && this.staleRetries < 2 &&
      /目标已变化|无法绑定当前观察帧|持续变化|stale|frame/i.test(String(response.error || response.reason || ''))) {
      this.staleRetries++
      void this.#planNext({ freshAfter: Date.now() })
      return
    }
    await this.#respond(epoch, failureSpeech(response))
  }

  async #respond(epoch, rawText) {
    if (this.closed || epoch !== this.taskEpoch) return
    this.earlyCommit = null
    clearTimeout(this.earlyTimer)
    this.earlyTimer = null
    this.planning = false
    this.currentCall = null
    this.busy = false
    this.turnActive = false
    this.dispatching = false
    this.#resetBargeTracking()
    this.freezeFrames = false
    this.goal = ''
    this.history = []
    this.steps = 0
    this.staleRetries = 0
    this.#notifyActivity()
    const text = speechNormalize(rawText).slice(0, 220)
    if (text) {
      this.#deliver({ serverContent: { outputTranscription: { text } } })
    }
    const ttsController = new AbortController()
    this.ttsController = ttsController
    const signal = ttsController.signal
    if (text) {
      let pcm = null
      try {
        if (this.speak) pcm = await this.speak(text, signal)
        else if (this.platform === 'win32' && this.synth) pcm = await this.synth(text, signal, { language: this.speechConfig.language || 'zh' })
        else if (this.synth) pcm = await this.synth(text, signal, { language: this.speechConfig.language || 'zh' })
      } catch {
        if (signal.aborted || this.closed || epoch !== this.taskEpoch) return
      }
      if (this.closed || signal.aborted || epoch !== this.taskEpoch) return
      if (pcm?.length) {
        const durationMs = Math.ceil((Buffer.byteLength(pcm) / 2 / 16000) * 1000)
        this.lastSpoken = text
        this.lastSpokenAt = Date.now()
        this.ttsTailUntil = this.lastSpokenAt + durationMs + 900
        this.echo.add(text, { at: this.lastSpokenAt, durationMs })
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
    if (this.closed || signal.aborted || epoch !== this.taskEpoch) return
    if (this.ttsController === ttsController) this.ttsController = null
    this.#deliver({ serverContent: { turnComplete: true } })
    const queued = this.queuedUtterance
    this.queuedUtterance = null
    if (queued && !this.closed) {
      this.earlyCommit = null
      this.earlyFollowUp = null
      this.#handleUtterance(queued)
    }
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
        if (samples.length) this.pushPcm(samples)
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
