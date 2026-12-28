// Pure voice-activity, endpoint and transcript helpers for Local Live.
// Driven by sample counts rather than wall-clock timers so real-time microphone
// chunks and prerecorded test streams behave identically.
import { localControl } from '../voice-intent.mjs'
import { amendSpeech } from '../voice-flow.mjs'

export const DEFAULT_MIC_PREFS = Object.freeze({
  sensitivity: 'normal', // 'high' | 'normal' | 'low'
  endpointMs: 260,
  bargeIn: true,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  hotwordsEnabled: true,
})

const SENSITIVITY_PRESETS = {
  high: { marginDb: 8.0, minRms: 0.0030, startMs: 55, bargeStartMs: 90 },
  normal: { marginDb: 10.5, minRms: 0.0042, startMs: 75, bargeStartMs: 120 },
  low: { marginDb: 15.5, minRms: 0.0075, startMs: 130, bargeStartMs: 190 },
}

export function normalizeMicPrefs(prefs = {}, base = DEFAULT_MIC_PREFS) {
  const src = prefs && typeof prefs === 'object' ? prefs : {}
  const merged = { ...base, ...src }
  const sensitivity = Object.hasOwn(SENSITIVITY_PRESETS, merged.sensitivity) ? merged.sensitivity : 'normal'
  return {
    sensitivity,
    endpointMs: Math.round(Math.max(160, Math.min(900, Number(merged.endpointMs) || base.endpointMs || 260))),
    bargeIn: merged.bargeIn !== false,
    echoCancellation: merged.echoCancellation !== false,
    noiseSuppression: merged.noiseSuppression !== false,
    autoGainControl: merged.autoGainControl !== false,
    hotwordsEnabled: merged.hotwordsEnabled !== false,
  }
}

export function cleanTranscript(text) {
  let s = String(text ?? '')
    .normalize('NFC')
    .replace(/<\|[^|]*\|>/g, ' ')
    .replace(/\[(?:\s*(?:blank_audio|music|music playing|applause|laughter|laughing|cough|coughing|noise|silence|inaudible|sighs?|breathing)\s*)\]/gi, ' ')
    .replace(/\((?:\s*(?:music|applause|laughter|cough|coughing|noise|silence|sighs?)\s*)\)/gi, ' ')
    .replace(/[【\[（(]\s*(?:音乐|背景音|掌声|笑声|咳嗽|静音)\s*[】\]）)]/g, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  // Strip standalone leading discourse fillers once a real request follows.
  s = s.replace(/^(?:(?:嗯+|呃+|额+|那个+|就是+|um+|uh+|well|so)[，,。.!！\s]+){1,2}/iu, '').trim() || s
  return s
}

export function isNoiseTranscript(text) {
  const s = cleanTranscript(text)
  if (!s) return true
  const letters = s.match(/[\p{L}\p{N}]/gu)
  if (!letters) return true
  const compact = letters.join('')
  if (compact.length <= 6 && /^(?:嗯+|呃+|额+|啊+|哦+|噢+|唔+|哼+|嗯哼+|er+|um+|uh+|hmm+|mhm+|ah+)$/iu.test(compact)) return true
  return false
}

const STOP_PREFIXES = /^(?:请|请你|麻烦你|麻烦|先|现在|立刻|马上|hey|ok(?:ay)?|sidiver|小深|助手)+$/i
const EXTRA_STOP_PHRASES = new Set([
  '停停停',
  '算了',
  '不要了',
  '不用了',
  '别说了',
  'stopit',
  'stopnow',
  'stopplease',
  'nevermind',
  'forgetit',
  'halt',
  'abort',
  'cancelthat',
  'cancelit',
  'cancelplease',
])

// Whole-utterance stop/cancel only. Commands like "停止计时器" or "stop the
// timer" are tasks, not barge-in stop commands.
export function isStopUtterance(text) {
  let s = cleanTranscript(text).replace(/[\s。.!！,，、]+/g, ' ').trim()
  if (!s || s.length > 40) return false
  for (let i = 0; i < 4; i++) {
    const parts = s.split(' ')
    if (parts.length < 2) break
    if (STOP_PREFIXES.test(parts.slice(0, -1).join('').replace(/\s+/g, '')) || /^(?:hey|ok|okay|请|请小深)$/i.test(parts[0])) {
      s = parts.slice(1).join(' ')
    } else {
      break
    }
  }
  const ctrl = localControl(s)
  if (ctrl === 'stop' || ctrl === 'cancel') return true
  const compact = s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
  const stripped = compact.replace(/(?:吧|了|啊|呀)$/u, '')
  return EXTRA_STOP_PHRASES.has(compact) || EXTRA_STOP_PHRASES.has(stripped)
}

export function normalizeGoalKey(text) {
  return cleanTranscript(text)
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .slice(0, 240)
}

export function goalsMatch(a, b) {
  const ka = normalizeGoalKey(a)
  const kb = normalizeGoalKey(b)
  if (!ka || !kb) return false
  if (ka === kb) return true
  const amendA = amendSpeech(a).text
  const amendB = amendSpeech(b).text
  if (normalizeGoalKey(amendA) === normalizeGoalKey(amendB) && normalizeGoalKey(amendA)) return true
  // Prefix growth during speaking: partial "打开记事本" -> final "打开记事本并输入你好"
  // only matches if the tail is merely completion of the same clause, not a reversal.
  const shorter = ka.length <= kb.length ? ka : kb
  const longer = ka.length <= kb.length ? kb : ka
  if (shorter.length >= 4 && longer.startsWith(shorter) && (longer.length - shorter.length) <= 4 && !/(?:不|别|换|改)/.test(longer.slice(shorter.length))) {
    return true
  }
  return false
}

function tokenize(text) {
  return String(text || '').toLowerCase().match(/[\u3400-\u9fff]|[a-z0-9]+/g) || []
}

function lcsLength(a, b) {
  const n = Math.min(a.length, 120)
  const m = Math.min(b.length, 160)
  if (!n || !m) return 0
  let prev = new Uint16Array(m + 1)
  let cur = new Uint16Array(m + 1)
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    }
    const tmp = prev
    prev = cur
    cur = tmp
  }
  return prev[m]
}

// Clause-aware transcript echo filter: never filters stop words, never treats
// a short command merely sharing a few words with a long TTS sentence as echo,
// but drops exact short repeats and high-overlap bleed from our own playback.
export class TranscriptEcho {
  constructor({ retainMs = 35_000 } = {}) {
    this.retainMs = retainMs
    this.entries = []
  }

  add(text, { at = Date.now(), durationMs } = {}) {
    const clean = cleanTranscript(text)
    if (!clean) return
    const clauses = clean.split(/[,，。！？!?;；\n]+/).map((c) => c.trim()).filter(Boolean)
    const totalTokens = tokenize(clean).length
    const totalDur = durationMs ?? Math.max(900, totalTokens * 260)
    let offset = 0
    for (const clause of clauses) {
      const tokens = tokenize(clause).slice(0, 160)
      if (!tokens.length) continue
      const share = totalTokens ? tokens.length / totalTokens : 1 / clauses.length
      const dur = Math.max(700, totalDur * share)
      this.entries.push({ tokens, at: at + offset, until: at + offset + dur })
      offset += dur * 0.7
    }
    this.#prune(at)
  }

  #prune(now) {
    const cutoff = now - this.retainMs
    while (this.entries.length && (this.entries[0].until < cutoff || this.entries.length > 40)) this.entries.shift()
  }

  isEcho(text, { activeTts = false, now = Date.now() } = {}) {
    const clean = cleanTranscript(text)
    if (!clean || isStopUtterance(clean)) return false
    this.#prune(now)
    const a = tokenize(clean).slice(0, 120)
    if (!a.length) return false
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i]
      if (now < entry.at - 300) continue
      const b = entry.tokens
      const lcs = lcsLength(a, b)
      const exact = lcs === a.length && lcs === b.length
      if (exact && now <= entry.until + 2_000) return true
      // Short responses ("好的", "完成") are protected from fuzzy suppression;
      // only an exact repeat within the tail window above is dropped.
      if (a.length < 4 || b.length < 4) continue
      if (now > entry.until + (activeTts ? 600 : 400)) continue
      const coverA = lcs / a.length
      const coverB = lcs / b.length
      const maxRatio = activeTts ? 2.1 : 1.5
      // Require high mutual coverage, so a user repeating a short command that
      // happens to be a substring of a long assistant reply is not swallowed.
      if (
        coverA >= (activeTts ? 0.78 : 0.86) &&
        coverB >= (activeTts ? 0.62 : 0.72) &&
        b.length <= Math.ceil(a.length * maxRatio) &&
        a.length <= Math.ceil(b.length * 2.0)
      ) {
        return true
      }
    }
    return false
  }
}

// Adaptive energy VAD over 20 ms frames with percentile noise floor tracking,
// crest-factor noise escape and hysteresis hangover.
export class AdaptiveVad {
  constructor({ sensitivity = 'normal', endpointMs = DEFAULT_MIC_PREFS.endpointMs, sampleRate = 16000, bargeStartMs } = {}) {
    this.sampleRate = sampleRate
    this.frameSamples = Math.round(sampleRate * 0.02)
    this.pending = new Float32Array(0)
    this.history = []
    this.hangoverMs = Math.max(200, Math.min(1200, Number(endpointMs) || 380))
    this.bargeStartMsOverride = Number.isFinite(bargeStartMs) ? bargeStartMs : null
    this.speechActive = false
    this.voicedRunMs = 0
    this.silenceMs = 0
    this.bargeNotified = false
    this.setPrefs({ sensitivity })
  }

  setPrefs({ sensitivity, endpointMs, bargeStartMs } = {}) {
    if (sensitivity && SENSITIVITY_PRESETS[sensitivity]) this.sensitivity = sensitivity
    const preset = SENSITIVITY_PRESETS[this.sensitivity || 'normal']
    this.marginRatio = 10 ** (preset.marginDb / 20)
    this.minRms = preset.minRms
    this.startMs = preset.startMs
    this.bargeStartMs = this.bargeStartMsOverride ?? bargeStartMs ?? preset.bargeStartMs
    if (Number.isFinite(endpointMs)) this.setHangover(endpointMs)
  }

  setHangover(ms) {
    this.hangoverMs = Math.max(180, Math.min(1500, Number(ms) || 380))
  }

  reset() {
    this.pending = new Float32Array(0)
    this.speechActive = false
    this.voicedRunMs = 0
    this.silenceMs = 0
    this.bargeNotified = false
  }

  #floorRms() {
    const h = this.history
    if (h.length < 4) return 0.0012
    const sorted = [...h].sort((x, y) => x - y)
    const idx = Math.max(0, Math.floor(sorted.length * 0.2) - 1)
    return Math.max(0.0003, sorted[idx])
  }

  push(samples) {
    const out = { rms: 0, level: 0, speechActive: this.speechActive, started: false, ended: false, bargeStarted: false }
    if (!samples?.length) return out
    const merged = new Float32Array(this.pending.length + samples.length)
    merged.set(this.pending, 0)
    merged.set(samples, this.pending.length)
    let offset = 0
    const fs = this.frameSamples
    while (offset + fs <= merged.length) {
      const frame = merged.subarray(offset, offset + fs)
      offset += fs
      let sum = 0, min = Infinity, max = -Infinity
      for (let i = 0; i < frame.length; i++) {
        const v = frame[i]
        sum += v * v
        if (v < min) min = v
        if (v > max) max = v
      }
      const rawRms = Math.sqrt(sum / fs)
      const span = max - min
      // Pure DC / constant buffers are not speech modulation.
      const rms = span < this.minRms * 2 ? 0 : rawRms
      const crest = rms > 0 ? max / rms : 0
      const floor = this.#floorRms()
      const threshold = Math.max(this.minRms, floor * this.marginRatio)
      // Steady low-crest noise (fans, hum) escapes as noise rather than speech.
      const hum = crest < 2.4 && rms < threshold * 2.5
      const voiced = !hum && rms >= threshold && max >= threshold * 1.3
      // Freeze the ambient-noise estimate while voiced speech (or an active
      // utterance) is present; otherwise a continuous vowel would raise the
      // floor to its own RMS and cut the sentence off after ~1.5s, and a user
      // who speaks immediately after enabling the mic would never be detected.
      if (!voiced && !this.speechActive) {
        this.history.push(rms)
        if (this.history.length > 75) this.history.shift()
      }
      out.rms = Math.max(out.rms, rms)
      out.level = Math.max(out.level, Math.min(1, Math.sqrt(rms / 0.12)))
      if (voiced) {
        this.silenceMs = 0
        this.voicedRunMs += 20
        if (!this.speechActive && this.voicedRunMs >= this.startMs) {
          this.speechActive = true
          out.started = true
        }
        if (this.speechActive && !this.bargeNotified && this.voicedRunMs >= this.bargeStartMs) {
          this.bargeNotified = true
          out.bargeStarted = true
        }
      } else {
        this.voicedRunMs = Math.max(0, this.voicedRunMs - 40)
        if (this.speechActive) {
          this.silenceMs += 20
          if (this.silenceMs >= this.hangoverMs) {
            this.speechActive = false
            this.silenceMs = 0
            this.voicedRunMs = 0
            this.bargeNotified = false
            out.ended = true
          }
        } else {
          this.bargeNotified = false
        }
      }
    }
    this.pending = merged.slice(offset)
    out.speechActive = this.speechActive
    return out
  }
}
