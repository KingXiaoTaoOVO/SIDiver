import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { win32 } from 'node:path'
import { promisify } from 'node:util'
import { streamVoxModelInfo } from './streamvox.mjs'

const TTS_MODES = new Set(['auto', 'streamvox', 'system'])

export function normalizeTtsMode(value, fallback = 'auto') {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (raw === 'neural' || raw === 'local' || raw === 'streamvox-local') return 'streamvox'
  return TTS_MODES.has(raw) ? raw : fallback
}

const execFileAsync = promisify(execFile)

const MAX_SPOKEN_CHARS = 140
const DEFAULT_SPEAKER_TAIL_MS = 450
const DEFAULT_ECHO_WINDOW_MS = 1800
const DEFAULT_KILL_ESCALATION_MS = 80
const MAX_QUEUE_LENGTH = 3

const NETWORK_VOICE_RE = /\b(?:siri|network|cloud|remote|online|neural)\b/i
const MAC_NOVELTY_VOICES = new Set([
  'albert',
  'bad news',
  'bahh',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'good news',
  'jester',
  'organ',
  'superstar',
  'trinoids',
  'whisper',
  'wobble',
  'zarvox',
])

const MAC_PREFERRED_ZH = ['tingting', 'ting-ting', 'meijia', 'sinji', 'lili', 'yu-shu']
const MAC_PREFERRED_EN = ['samantha', 'daniel', 'alex', 'karen', 'moira', 'tessa', 'ava', 'allison', 'victoria', 'fred']

// Static PowerShell scripts: text is ALWAYS supplied via UTF-8 stdin and voice via env var.
// No spoken text or user data is ever interpolated into a command string.
const WIN_LIST_VOICES_SCRIPT =
  'Add-Type -AssemblyName System.Speech; ' +
  '(New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | ' +
  'Where-Object { $_.Enabled } | ' +
  'ForEach-Object { ($_.VoiceInfo.Name) + "|" + ($_.VoiceInfo.Culture.Name) }'

const WIN_SPEAK_SCRIPT =
  '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; ' +
  'Add-Type -AssemblyName System.Speech; ' +
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
  'if ($env:SKYDIVE_TTS_VOICE) { $s.SelectVoice($env:SKYDIVE_TTS_VOICE) }; ' +
  '$text = [Console]::In.ReadToEnd(); ' +
  'if ($text) { $s.Speak($text) }'

const SECRET_TOKEN_RE =
  /(?:\bsk-[A-Za-z0-9_-]{8,}\b|\b(?:ghp|gho|ghu|ghs|ghr|github_pat|xoxb|xoxp|AKIA|AIza)[A-Za-z0-9_-]{6,}\b|\bBearer\s+[A-Za-z0-9._-]{8,}\b|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|-----BEGIN [A-Z ]+ PRIVATE KEY-----)/i

const SENSITIVE_FIELD_RE =
  /(?:密码|口令|密钥|验证码|令牌|私钥|卡号|身份证|手机号|银行卡|\b(?:password|passcode|passwd|pin|secret|api[_ -]?key|access[_ -]?token|auth[_ -]?token|private[_ -]?key|otp|cvv|ssn|verification code)\b)/i

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/
const LONG_DIGITS_RE = /(?:\d[ -]?){6}/
const URL_OR_PATH_RE = /(?:\b(?:https?|file|ftp):\/\/|\bwww\.|[a-z]:[\\/]|\\\\|(?:^|[\s=])(?:~|\.{1,2})?\/[^\s])/i
const TYPED_ECHO_RE = /^(?:输入|填入|写入|粘贴|键入|(?:type|enter|paste)\b)/i
const OCR_DUMP_RE = /(?:\bocrRows\b|"\s*x\s*"\s*:\s*\d+|(?:\[\s*\d+\s*,\s*\d+\s*\].*){3,})/i

const BARGE_IN_STOP_RE =
  /^(?:请?(?:停|停止|停下|暂停|先暂停|取消|别说了|闭嘴|安静)(?:播报|朗读|说话|操作|任务|执行)?|(?:please )?(?:stop|cancel|pause|quiet|be quiet|shut up)(?: speaking| talking| reading| now)?)[。.!！?？,，]*$/i

function readWindowsEnv(env, name) {
  if (!env || typeof env !== 'object') return undefined
  if (env[name] !== undefined) return env[name]
  const lower = name.toLowerCase()
  const key = Object.keys(env).find((k) => k.toLowerCase() === lower && env[k] !== undefined)
  return key === undefined ? undefined : env[key]
}

export function ttsSubprocessEnv(env = process.env, platform = process.platform, extra = {}) {
  const clean = {}
  if (platform === 'win32') {
    const pathValue = readWindowsEnv(env, 'PATH')
    if (pathValue) clean.PATH = pathValue
    const systemRoot = readWindowsEnv(env, 'SystemRoot')
    if (systemRoot) clean.SystemRoot = systemRoot
    const windir = readWindowsEnv(env, 'WINDIR')
    if (windir) clean.WINDIR = windir
    const pathext = readWindowsEnv(env, 'PATHEXT')
    if (pathext) clean.PATHEXT = pathext
    const temp = readWindowsEnv(env, 'TEMP')
    if (temp) clean.TEMP = temp
    const tmp = readWindowsEnv(env, 'TMP')
    if (tmp) clean.TMP = tmp
  } else {
    if (typeof env?.PATH === 'string' && env.PATH) clean.PATH = env.PATH
    if (typeof env?.HOME === 'string' && env.HOME) clean.HOME = env.HOME
    if (typeof env?.XDG_RUNTIME_DIR === 'string' && env.XDG_RUNTIME_DIR) clean.XDG_RUNTIME_DIR = env.XDG_RUNTIME_DIR
    if (typeof env?.LANG === 'string' && env.LANG) clean.LANG = env.LANG
  }
  for (const [k, v] of Object.entries(extra)) {
    if (typeof v === 'string' && v) clean[k] = v
  }
  return clean
}

export function resolvePowerShellCommand({ env = process.env, exists = existsSync } = {}) {
  const systemRoot =
    [readWindowsEnv(env, 'SystemRoot'), readWindowsEnv(env, 'WINDIR')]
      .find((value) => typeof value === 'string' && value.trim())
      ?.trim() || 'C:\\Windows'
  const candidate = win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return exists(candidate) ? candidate : 'powershell.exe'
}

export function isOfflineVoiceName(name) {
  if (typeof name !== 'string') return false
  const trimmed = name.trim()
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false
  return !NETWORK_VOICE_RE.test(trimmed)
}

export function parseMacVoices(stdout) {
  const voices = []
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const match = /^(.+?)\s+([a-z]{2,3}(?:[-_][A-Za-z0-9]+)*)\s+#/.exec(line)
    if (!match) continue
    const name = match[1].trim()
    const locale = match[2].replace('_', '-')
    if (!isOfflineVoiceName(name)) continue
    voices.push({
      name,
      locale,
      lang: locale.split('-')[0].toLowerCase(),
      novelty: MAC_NOVELTY_VOICES.has(name.toLowerCase()),
    })
  }
  return voices
}

export function parseWindowsVoices(stdout) {
  const voices = []
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const sep = line.lastIndexOf('|')
    if (sep <= 0) continue
    const name = line.slice(0, sep).trim()
    const locale = line.slice(sep + 1).trim().replace('_', '-')
    if (!isOfflineVoiceName(name) || !/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/i.test(locale)) continue
    voices.push({
      name,
      locale,
      lang: locale.split('-')[0].toLowerCase(),
      novelty: false,
    })
  }
  return voices
}

export function parseEspeakVoices(stdout) {
  const voices = []
  const lines = String(stdout || '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || (i === 0 && /^Pty\b/i.test(line))) continue
    const parts = line.split(/\s+/)
    if (parts.length < 4) continue
    const locale = parts[1]
    const name = parts[3]
    if (!/^[a-z]{2,3}(?:[-_][A-Za-z0-9]+)*$/i.test(locale)) continue
    if (!isOfflineVoiceName(name)) continue
    const langBase = locale.split(/[-_]/)[0].toLowerCase()
    const lang = langBase === 'cmn' || langBase === 'yue' ? 'zh' : langBase
    voices.push({ name: locale, displayName: name, locale, lang, novelty: false })
  }
  return voices
}

export function detectTextLanguage(text, fallback = 'en') {
  if (typeof text === 'string') {
    if (/\p{Script=Han}/u.test(text)) return 'zh'
    if (/[áéíóúüñ¿¡]/iu.test(text)) return 'es'
    if (/[A-Za-z]/.test(text)) return String(fallback || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'
  }
  const fb = String(fallback || 'en').toLowerCase()
  return fb.startsWith('zh') ? 'zh' : fb.startsWith('es') ? 'es' : 'en'
}

export function pickOfflineVoice(voices, lang, platform = process.platform) {
  if (!Array.isArray(voices) || !voices.length) return null
  const raw = String(lang || 'en').toLowerCase()
  const target = raw.startsWith('zh') ? 'zh' : raw.startsWith('es') ? 'es' : 'en'
  const matchesLang = voices.filter((v) => v.lang === target && !v.novelty)
  if (target === 'es') {
    for (const pref of ['es-419', 'es-ar', 'es-mx', 'es-us', 'es-es']) {
      const hit = matchesLang.find((v) => v.locale?.toLowerCase() === pref)
      if (hit) return hit
    }
  }
  if (platform === 'darwin') {
    const preferred = target === 'zh' ? MAC_PREFERRED_ZH : MAC_PREFERRED_EN
    for (const wanted of preferred) {
      const hit = matchesLang.find((v) => v.name.toLowerCase() === wanted)
      if (hit) return hit
    }
    const regionFirst = target === 'zh' ? 'zh-cn' : 'en-us'
    const regional = matchesLang.find((v) => v.locale.toLowerCase() === regionFirst)
    if (regional) return regional
  }
  if (platform === 'linux' && target === 'en') {
    // espeak-ng lists en-029 (Caribbean) before en-us.
    const hit = matchesLang.find((v) => v.locale.toLowerCase() === 'en-us')
    if (hit) return hit
  }
  if (matchesLang.length) return matchesLang[0]
  const anyMatching = voices.find((v) => v.lang === target)
  if (anyMatching) return anyMatching
  const anyNatural = voices.find((v) => !v.novelty)
  return anyNatural || voices[0]
}

export async function probeLocalTts({
  platform = process.platform,
  env = process.env,
  exec = execFileAsync,
  exists = existsSync,
} = {}) {
  // When unit tests check another platform without mocking exec, avoid invoking foreign OS binaries.
  if (platform !== process.platform && exec === execFileAsync) {
    return { available: false, platform, engine: null, voices: [], reason: 'unavailable' }
  }
  const cleanEnv = ttsSubprocessEnv(env, platform)

  if (platform === 'darwin') {
    try {
      const { stdout } = await exec('/usr/bin/say', ['-v', '?'], {
        timeout: 8000,
        windowsHide: true,
        env: cleanEnv,
      })
      const voices = parseMacVoices(stdout)
      if (!voices.length) {
        return { available: false, platform, engine: 'say', voices: [], reason: 'no_voices' }
      }
      return { available: true, platform, engine: 'say', command: '/usr/bin/say', voices }
    } catch {
      return { available: false, platform, engine: null, voices: [], reason: 'missing_engine' }
    }
  }

  if (platform === 'win32') {
    try {
      const ps = resolvePowerShellCommand({ env, exists })
      const { stdout } = await exec(ps, ['-NoProfile', '-NonInteractive', '-Command', WIN_LIST_VOICES_SCRIPT], {
        timeout: 8000,
        windowsHide: true,
        env: cleanEnv,
      })
      const voices = parseWindowsVoices(stdout)
      if (!voices.length) {
        return { available: false, platform, engine: 'sapi', voices: [], reason: 'no_voices' }
      }
      return { available: true, platform, engine: 'sapi', command: ps, voices }
    } catch {
      return { available: false, platform, engine: null, voices: [], reason: 'missing_engine' }
    }
  }

  if (platform === 'linux') {
    // Speech Dispatcher may use a remote module and cannot cancel just our
    // message via spd-say. Use an offline synthesizer we can stop by PID.
    let reason = 'missing_engine'
    for (const bin of ['espeak-ng', 'espeak']) {
      try {
        const { stdout } = await exec(bin, ['--voices'], { timeout: 2500, windowsHide: true, env: cleanEnv })
        const voices = parseEspeakVoices(stdout)
        if (voices.length) return { available: true, platform, engine: bin, command: bin, voices }
        reason = 'no_voices'
      } catch {
        // Try next engine.
      }
    }
    return { available: false, platform, engine: null, voices: [], reason }
  }

  return { available: false, platform, engine: null, voices: [], reason: 'unsupported' }
}

// Sanitize and vet assistant status text before handing it to an OS speech synthesizer.
// Rejects secrets, credentials, OTPs, emails, typed sensitive input echoes, and OCR dumps.
export function prepareSpeechText(raw, { typedTexts = [], maxChars = MAX_SPOKEN_CHARS } = {}) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''

  // Reject multi-line screen/OCR dumps or oversized raw payloads.
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length >= 4) return ''
  if (trimmed.length > 320 && lines.length >= 2) return ''
  if (OCR_DUMP_RE.test(trimmed)) return ''

  // Reject typed-payload echoes and sensitive content.
  if (TYPED_ECHO_RE.test(trimmed)) return ''
  if (SECRET_TOKEN_RE.test(trimmed)) return ''
  if (SENSITIVE_FIELD_RE.test(trimmed)) return ''
  if (EMAIL_RE.test(trimmed)) return ''
  if (LONG_DIGITS_RE.test(trimmed)) return ''
  if (URL_OR_PATH_RE.test(trimmed)) return ''

  // Never repeat text the user or assistant recently typed into a form/app.
  if (Array.isArray(typedTexts) && typedTexts.length) {
    const lower = trimmed.toLowerCase()
    for (const typed of typedTexts) {
      if (typeof typed !== 'string') continue
      const needle = typed.trim().toLowerCase()
      if (needle && lower.includes(needle)) return ''
    }
  }

  // Strip macOS say embedded command delimiters [[ / ]], control chars, and markdown noise.
  let clean = trimmed
    .replace(/\[\[|\]\]/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!clean) return ''
  if (clean.length > maxChars) {
    const slice = clean.slice(0, maxChars)
    const boundary = Math.max(
      slice.lastIndexOf('。'),
      slice.lastIndexOf('！'),
      slice.lastIndexOf('？'),
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf(' '),
    )
    clean = (boundary >= Math.floor(maxChars * 0.5) ? slice.slice(0, boundary + 1) : slice).trim()
  }
  return clean
}

// Model replies and error messages can contain screen or user data.
// Only speak app-owned phrases, never state.text or review payloads.
export function summarizeStateForSpeech(state, { lang = 'zh' } = {}) {
  if (!state || typeof state !== 'object') return ''
  const code = String(lang || 'zh').toLowerCase()
  const en = code.startsWith('en')
  const es = code.startsWith('es')
  if (state.phase === 'review') {
    if (state.messageReview)
      return es ? 'Confirma antes de enviar el mensaje.' : en ? 'Please review before sending.' : '请确认发送消息'
    if (state.taskReview)
      return es ? 'Confirma la escritura continua.' : en ? 'Please confirm typing.' : '请确认连续输入'
    return es ? 'Confirma la acción.' : en ? 'Please confirm the action.' : '请确认操作'
  }
  if (state.phase === 'done') return es ? 'Listo.' : en ? 'Done.' : '已完成'
  if (state.phase === 'error')
    return es ? 'La tarea se detuvo. Intenta de nuevo.' : en ? 'The task stopped. Please try again.' : '操作已中断，请重新下令'
  return ''
}

function normalizeEchoUnits(text) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  const units = []
  for (const part of cleaned.split(' ')) {
    if (!part) continue
    if (/[\p{Script=Han}]/u.test(part)) {
      for (const ch of part) {
        if (/[\p{Script=Han}\p{L}\p{N}]/u.test(ch)) units.push(ch)
      }
    } else {
      units.push(part)
    }
  }
  return units
}

// Protects against speaker-to-microphone feedback loops:
// 1. In speaker mode (headphones = false), gates mic PCM while TTS is speaking plus
//    a short acoustic tail so OS-process speech never triggers self-barge-in or self-commands.
// 2. In both speaker and headphone modes, tracks recently spoken TTS text so leaked echo
//    transcripts cannot be submitted as desktop commands, while explicit stop commands pass.
export class EchoGuard {
  constructor({
    headphones = false,
    tailMs = DEFAULT_SPEAKER_TAIL_MS,
    windowMs = DEFAULT_ECHO_WINDOW_MS,
    now = () => performance.now(),
  } = {}) {
    this.headphones = Boolean(headphones)
    this.tailMs = tailMs
    this.windowMs = windowMs
    this.now = now
    this.speaking = false
    this.lastStoppedAt = -Infinity
    this.recent = []
  }

  setHeadphones(enabled) {
    this.headphones = Boolean(enabled)
  }

  onStart(text) {
    const t = this.now()
    this.speaking = true
    const units = normalizeEchoUnits(text)
    if (units.length) {
      this.recent.push({ units, raw: units.join(' '), startedAt: t, endedAt: Infinity })
      if (this.recent.length > 6) this.recent.shift()
    }
    this.prune(t)
  }

  onStop() {
    const t = this.now()
    if (this.speaking) {
      this.speaking = false
      this.lastStoppedAt = t
      for (const entry of this.recent) {
        if (!Number.isFinite(entry.endedAt)) entry.endedAt = t
      }
    }
    this.prune(t)
  }

  clear() {
    this.speaking = false
    this.lastStoppedAt = -Infinity
    this.recent = []
  }

  prune(t = this.now()) {
    this.recent = this.recent.filter((entry) => !Number.isFinite(entry.endedAt) || t - entry.endedAt <= this.windowMs)
  }

  // Returns true when incoming mic PCM should be gated to prevent OS-TTS self-triggering.
  shouldGateMic() {
    if (this.headphones) return false
    if (this.speaking) return true
    return this.now() - this.lastStoppedAt < this.tailMs
  }

  // Preserve the echo window at capture time. A slow final may arrive
  // seconds after the narration has aged out of the live window.
  snapshot() {
    this.prune()
    const recent = this.recent.slice()
    return text => {
      if (!this.isEcho(text, recent)) return false
      // Substrings and word overlap can hide a veto or drop the first
      // half of a command. They suppress submission, never authorize input.
      const normalized = normalizeEchoUnits(text).join(' ')
      if (recent.some(entry => entry.raw === normalized)) return true
      return 'uncertain'
    }
  }

  // Returns true if an ASR transcript appears to be an acoustic echo of recent TTS output.
  isEcho(transcript, recent) {
    const trimmed = String(transcript || '').trim()
    if (!trimmed) return false
    // Explicit stop/pause/quiet commands must always be allowed to interrupt.
    if (BARGE_IN_STOP_RE.test(trimmed)) return false
    if (!recent) {
      this.prune()
      recent = this.recent
    }
    if (!recent.length) return false

    const heard = normalizeEchoUnits(trimmed)
    if (!heard.length) return false
    const normalized = heard.join(' ')

    for (const entry of recent) {
      // A whole cue can be a single word (e.g. "Done.") even after playback stops.
      if (entry.raw === normalized || (heard.length >= 2 && entry.raw.includes(normalized))) return true
      const spokenSet = new Set(entry.units)
      let matched = 0
      for (const unit of heard) {
        if (spokenSet.has(unit)) matched++
      }
      const ratio = matched / heard.length
      if (heard.length >= 2 && ratio >= 0.72) return true
      // A delayed one-word fragment must not resume a paused task.
      if (heard.length === 1 && (this.speaking || normalized === 'resume') && ratio === 1) return true
    }
    return false
  }
}

export class LocalTts {
  constructor({
    platform = process.platform,
    env = process.env,
    exec = execFileAsync,
    spawnImpl = spawn,
    exists = existsSync,
    enabled = false,
    headphones = false,
    language = 'zh',
    killEscalationMs = DEFAULT_KILL_ESCALATION_MS,
    now = () => performance.now(),
    onStart = null,
    onState = null,
    onStopLatency = null,
    neural = null,
    neuralMode = 'auto',
    onNeuralChunk = null,
    onNeuralStop = null,
  } = {}) {
    this.platform = platform
    this.env = env
    this.exec = exec
    this.spawnImpl = spawnImpl
    this.exists = exists
    this.enabled = Boolean(enabled)
    this.language = language
    this.killEscalationMs = killEscalationMs
    this.now = now
    this.onStart = onStart
    this.onState = onState
    this.onStopLatency = onStopLatency
    this.neural = neural
    this.neuralMode = normalizeTtsMode(neuralMode)
    this.onNeuralChunk = onNeuralChunk
    this.onNeuralStop = onNeuralStop
    this.echo = new EchoGuard({ headphones, now })

    this.probeResult = null
    this.systemProbeResult = null
    this.probePromise = null
    this.neuralProbePromise = null
    this.child = null
    this.neuralActive = null
    this.neuralSeq = 0
    this.speaking = false
    this.queue = []
    this.generation = 0
  }

  get headphones() {
    return this.echo.headphones
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled)
    if (!this.enabled) {
      this.stop('disabled')
      return
    }
    // Restoring preferences must not block the renderer on OS voice discovery.
    if (!this.probeResult?.available) {
      this.probeResult = null
      void this.probe()
    }
    this.kickNeuralProbe()
    this.emitState()
  }

  setHeadphones(enabled) {
    this.echo.setHeadphones(enabled)
    this.emitState()
  }

  setLanguage(lang) {
    const code = String(lang || 'zh').toLowerCase()
    this.language = code.startsWith('en') ? 'en' : code.startsWith('es') ? 'es' : 'zh'
  }

  setNeuralMode(mode) {
    const next = normalizeTtsMode(mode, this.neuralMode)
    if (next === this.neuralMode) return this.neuralMode
    if (this.speaking || this.neuralActive || this.child) this.stop('neural-mode')
    this.neuralMode = next
    this.probeResult = this.composeProbeResult()
    if (next !== 'system') this.kickNeuralProbe()
    this.emitState()
    return this.neuralMode
  }

  setNeuralConfig(patch = {}) {
    if (!this.neural?.setConfig) return this.status()
    this.neural.setConfig(patch)
    this.probeResult = this.composeProbeResult()
    this.emitState()
    return this.status()
  }

  neuralModelUsable(neuralStatus = this.neural?.status?.()) {
    if (!neuralStatus?.ready) return false
    const info = streamVoxModelInfo(neuralStatus.model)
    if (info.needsReference && !neuralStatus.referenceAudio) return false
    return true
  }

  shouldUseNeural() {
    if (!this.neural || this.neuralMode === 'system') return false
    return this.neuralModelUsable()
  }

  systemInfo() {
    return this.systemProbeResult || { available: false, platform: this.platform, engine: null, voices: [], reason: 'unavailable' }
  }

  composeProbeResult() {
    const base = this.systemInfo()
    const neural = this.neural?.status ? this.neural.status() : null
    const usable = Boolean(this.neural && neural && this.neuralModelUsable(neural))
    let engine = base.engine
    let available = Boolean(base.available)
    let reason = base.reason ?? null
    if (this.neuralMode === 'streamvox') {
      engine = usable ? 'streamvox' : null
      available = usable
      reason = usable ? null : neural?.error || (neural?.configured ? 'neural_starting' : 'missing_runtime')
      if (!usable && neural?.configured && neural.error === 'missing_runtime') reason = 'missing_runtime'
      if (!usable && neural?.model && streamVoxModelInfo(neural.model).needsReference && !neural.referenceAudio) {
        reason = 'reference_required'
      }
    } else if (this.neuralMode === 'auto' && usable) {
      engine = 'streamvox'
      available = true
      reason = null
    }
    return {
      ...base,
      available,
      engine,
      systemEngine: base.engine ?? null,
      reason,
      neural,
      neuralUsable: usable,
    }
  }

  notifyNeuralState(neuralStatus = null) {
    if (neuralStatus && this.neural?.status) {
      // Keep the adapter as the single source of truth; callers pass status for convenience only.
    }
    this.probeResult = this.composeProbeResult()
    this.emitState()
  }

  kickNeuralProbe(force = false) {
    if (!this.neural || this.neuralMode === 'system') return null
    if (!force && this.neural.status?.().ready) return null
    if (!this.neural.status?.().configured) return null
    if (this.neuralProbePromise) return this.neuralProbePromise
    const job = Promise.resolve()
      .then(() => this.neural.probe(force))
      .catch(() => null)
      .then(() => {
        if (this.neuralProbePromise === job) this.neuralProbePromise = null
        this.probeResult = this.composeProbeResult()
        this.emitState()
        return this.probeResult
      })
    this.neuralProbePromise = job
    return job
  }

  isGatingMic() {
    return this.echo.shouldGateMic()
  }

  isEcho(transcript) {
    return this.echo.isEcho(transcript)
  }

  status() {
    const probe = this.probeResult
    return {
      available: probe ? Boolean(probe.available) : null,
      enabled: this.enabled,
      headphones: this.headphones,
      speaking: this.speaking,
      engine: probe?.engine ?? null,
      voices: probe?.voices?.length ?? 0,
      reason: probe?.reason ?? null,
      mode: this.neuralMode,
      systemEngine: probe?.systemEngine ?? null,
      neural: this.neural?.status ? this.neural.status() : null,
    }
  }

  emitState() {
    this.onState?.(this.status())
  }

  async probe(force = false) {
    if (!force && this.probeResult) {
      this.kickNeuralProbe(force)
      return this.probeResult
    }
    if (!force && this.probePromise) return this.probePromise
    const job = probeLocalTts({
      platform: this.platform,
      env: this.env,
      exec: this.exec,
      exists: this.exists,
    }).then((info) => {
      if (this.probePromise === job) this.probePromise = null
      this.systemProbeResult = info
      this.probeResult = this.composeProbeResult()
      // Start the optional neural sidecar in the background. It never blocks
      // speaking: auto mode falls back to the system voice until it is ready.
      this.kickNeuralProbe(force)
      this.emitState()
      return this.probeResult
    })
    this.probePromise = job
    return job
  }

  // Only current, visible notifications can start playback. Never queue a
  // notification behind a slow voice probe or replay it when the window opens.
  async speakStatus(state, win) {
    if (!this.enabled || !this.probeResult?.available) return false
    if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return false
    const text = summarizeStateForSpeech(state, { lang: this.language })
    return this.speak(text, { replace: true })
  }

  // Enqueue and speak a concise sanitized string. Returns true if accepted for playback.
  async speak(rawText, { lang, typedTexts = [], replace = false } = {}) {
    if (!this.enabled) return false
    const text = prepareSpeechText(rawText, { typedTexts })
    if (!text) return false

    const gen = replace ? ++this.generation : this.generation
    const replaced = replace ? this.stopInternal('replace', false, false) : false

    const info = await this.probe()
    const live = this.composeProbeResult()
    if (!this.enabled || gen !== this.generation || (!live?.available && !this.shouldUseNeural())) {
      if (replaced && !this.speaking) this.emitState()
      return false
    }

    const targetLang = lang || detectTextLanguage(text, this.language)
    const item = {
      text,
      lang: targetLang,
      generation: gen,
      neural: this.neuralMode !== 'system' && this.shouldUseNeural(),
    }

    if (this.child || this.neuralActive) {
      if (this.queue.length >= MAX_QUEUE_LENGTH) this.queue.shift()
      this.queue.push(item)
      return true
    }
    const started = this.startItem(item, this.composeProbeResult())
    if (!started && replaced) this.emitState()
    return started
  }

  buildInvocation(item, info) {
    const cleanEnv = ttsSubprocessEnv(this.env, this.platform)
    const voice = pickOfflineVoice(info.voices, item.lang, this.platform)

    if (info.engine === 'say') {
      // Read text from stdin via `-f -` so text can never be parsed as flags or shell commands.
      const args = [...(voice ? ['-v', voice.name] : []), '-f', '-']
      return { command: info.command || '/usr/bin/say', args, stdin: item.text, env: cleanEnv }
    }

    if (info.engine === 'sapi') {
      const env = ttsSubprocessEnv(
        this.env,
        this.platform,
        voice ? { SKYDIVE_TTS_VOICE: voice.name } : {},
      )
      return {
        command: info.command || resolvePowerShellCommand({ env: this.env, exists: this.exists }),
        args: ['-NoProfile', '-NonInteractive', '-Command', WIN_SPEAK_SCRIPT],
        stdin: item.text,
        env,
      }
    }

    if (info.engine === 'espeak-ng' || info.engine === 'espeak') {
      const voiceArg = voice?.name || (item.lang === 'zh' ? 'zh' : 'en')
      return {
        command: info.command || info.engine,
        args: ['--stdin', '-v', voiceArg],
        stdin: item.text,
        env: cleanEnv,
      }
    }

    return null
  }

  startItem(item, info) {
    if (!this.enabled || item.generation !== this.generation) return false
    if (item.neural) {
      if (this.startNeuralItem(item, info)) return true
      if (this.neuralMode === 'streamvox') return false
      item.neural = false
    }
    return this.startSystemItem(item, this.systemInfo())
  }

  startNeuralItem(item, info) {
    if (!this.neural?.speak || !this.shouldUseNeural()) return false
    const id = `tts-${++this.neuralSeq}`
    const sessionId = `neural-${id}`
    const entry = {
      id,
      sessionId,
      item,
      info,
      started: false,
      done: false,
      cancelled: false,
      finished: false,
      waitTimer: null,
      estimatedDurationMs: 0,
    }
    this.neuralActive = entry

    const fail = (err) => {
      if (this.neuralActive !== entry) return
      this.neuralActive = null
      if (entry.waitTimer) clearTimeout(entry.waitTimer)
      if (entry.started) {
        // Some audio already played: close the stream and stop the turn.
        this.onNeuralStop?.({ id, sessionId, reason: 'error', error: String(err?.message || err) })
        this.finishNeuralEntry(entry, 'error')
        return
      }
      if (this.neuralMode === 'auto' && item.generation === this.generation && this.enabled) {
        item.neural = false
        if (this.startSystemItem(item, this.systemInfo())) return
      }
      this.advanceAfterItem(item)
    }

    try {
      const status = this.neural.status?.() || {}
      this.neural.speak(
        {
          id,
          text: item.text,
          lang: item.lang,
          model: status.model,
          device: status.device,
        },
        {
          onChunk: (chunk) => {
            if (this.neuralActive !== entry || item.generation !== this.generation || !this.enabled) return
            if (!entry.started) {
              entry.started = true
              entry.startedAt = this.now()
              this.speaking = true
              this.echo.onStart(item.text)
              this.emitState()
              this.onStart?.()
            }
            this.onNeuralChunk?.({
              id,
              sessionId,
              pcm: chunk.pcm,
              sampleRate: chunk.sampleRate,
            })
          },
          onDone: (result) => {
            if (this.neuralActive !== entry) return
            entry.done = true
            const sampleRate = Number(result?.sampleRate) || 24000
            const samples = Number(result?.samples) || 0
            entry.estimatedDurationMs = Math.max(400, Math.ceil((samples / sampleRate) * 1000) + 4000)
            const stopped = result?.cancelled || item.generation !== this.generation
            this.onNeuralStop?.({
              id,
              sessionId,
              reason: stopped ? 'cancelled' : 'done',
              telemetry: result?.telemetry || null,
            })
            if (stopped || !entry.started || !this.onNeuralStop) {
              // Nothing to play (or no renderer to report playback end).
              this.finishNeuralEntry(entry, stopped ? 'cancelled' : 'done')
              return
            }
            if (entry.waitTimer) clearTimeout(entry.waitTimer)
            entry.waitTimer = setTimeout(() => {
              entry.waitTimer = null
              if (this.neuralActive === entry) this.finishNeuralEntry(entry, 'playback_timeout')
            }, entry.estimatedDurationMs)
            entry.waitTimer.unref?.()
          },
          onError: (err) => fail(err),
        },
      )
    } catch (err) {
      fail(err)
      return false
    }
    return true
  }

  // Called by the renderer when its WebAudio queue for a neural utterance drained.
  notifyNeuralPlaybackEnded(sessionId) {
    const entry = this.neuralActive
    if (!entry || entry.sessionId !== String(sessionId || '')) return false
    if (!entry.done) return false // ignore early idle callbacks from a previous queue
    this.finishNeuralEntry(entry, 'done')
    return true
  }

  finishNeuralEntry(entry, reason = 'done') {
    if (entry.finished) return
    entry.finished = true
    if (entry.waitTimer) {
      clearTimeout(entry.waitTimer)
      entry.waitTimer = null
    }
    if (this.neuralActive === entry) this.neuralActive = null
    const wasStarted = entry.started || this.speaking
    if (wasStarted) this.speaking = false
    this.advanceAfterItem(entry.item, reason)
  }

  advanceAfterItem(item, reason = 'done') {
    if (!this.enabled || item.generation !== this.generation) {
      if (!this.child && !this.neuralActive && !this.speaking) this.echo.onStop()
      if (reason !== 'replace' && !this.child && !this.neuralActive) {
        this.speaking = false
        this.echo.onStop()
        this.emitState()
      }
      return
    }
    if (this.queue.length) {
      const next = this.queue.shift()
      if (next && next.generation === this.generation && this.startItem(next, this.composeProbeResult())) return
    }
    this.speaking = false
    this.echo.onStop()
    this.emitState()
  }

  startSystemItem(item, info) {
    if (!this.enabled || item.generation !== this.generation) return false
    const spec = this.buildInvocation(item, info)
    if (!spec) return false

    let child
    try {
      child = this.spawnImpl(spec.command, spec.args, {
        stdio: [spec.stdin != null ? 'pipe' : 'ignore', 'ignore', 'ignore'],
        windowsHide: true,
        shell: false,
        env: spec.env,
      })
    } catch {
      return false
    }

    this.child = child
    // A missing executable emits error without spawn. Only interrupt input
    // after the OS has actually started the playback process.
    child.once('spawn', () => {
      if (this.child !== child) return
      this.speaking = true
      this.echo.onStart(item.text)
      this.emitState()
      this.onStart?.()
    })

    const finish = () => {
      if (child.__skydiveKillTimer) {
        clearTimeout(child.__skydiveKillTimer)
        child.__skydiveKillTimer = null
      }
      if (this.child !== child) return
      this.child = null
      this.advanceAfterItem(item)
    }

    child.once('error', finish)
    child.once('close', finish)
    child.once('exit', finish)

    if (spec.stdin != null && child.stdin) {
      child.stdin.on('error', () => {})
      try {
        child.stdin.end(spec.stdin, 'utf8')
      } catch {
        // Ignore broken pipe if process exited immediately.
      }
    }
    return true
  }

  stopInternal(reason = 'manual', bumpGeneration = true, emit = true) {
    if (bumpGeneration) this.generation++
    const neural = this.neuralActive
    const hadWork = Boolean(this.child || this.neuralActive || this.queue.length || this.speaking)
    this.queue.length = 0

    if (neural) {
      this.neuralActive = null
      neural.finished = true
      if (neural.waitTimer) {
        clearTimeout(neural.waitTimer)
        neural.waitTimer = null
      }
      if (!neural.done) {
        try {
          this.neural?.cancel?.(reason)
        } catch {}
      }
      this.onNeuralStop?.({ id: neural.id, sessionId: neural.sessionId, reason, cancelled: true })
      if (this.onStopLatency) {
        const stopStartedAt = this.now()
        this.onStopLatency(Math.max(0, this.now() - stopStartedAt), reason)
      }
    }

    const child = this.child
    this.child = null
    this.speaking = false
    this.echo.onStop()

    if (child) {
      const stopStartedAt = this.now()
      if (this.onStopLatency) {
        let reported = false
        const reportLatency = () => {
          if (reported) return
          reported = true
          this.onStopLatency(Math.max(0, this.now() - stopStartedAt), reason)
        }
        if (child.exitCode !== null || child.signalCode !== null) reportLatency()
        else {
          child.once('exit', reportLatency)
          child.once('close', reportLatency)
          child.once('error', reportLatency)
        }
      }
      try {
        child.stdin?.destroy?.()
      } catch {}
      try {
        child.kill(this.platform === 'win32' ? undefined : 'SIGTERM')
      } catch {}

      if (this.platform !== 'win32' && this.killEscalationMs > 0) {
        const timer = setTimeout(() => {
          child.__skydiveKillTimer = null
          if (child.exitCode === null && child.signalCode === null) {
            try {
              child.kill('SIGKILL')
            } catch {}
          }
        }, this.killEscalationMs)
        timer.unref?.()
        child.__skydiveKillTimer = timer
      }
    }

    if (hadWork && emit) this.emitState()
    return hadWork
  }

  stop(reason = 'manual') {
    return this.stopInternal(reason, true, true)
  }

  dispose() {
    this.stop('dispose')
    this.echo.clear()
    try {
      this.neural?.dispose?.()
    } catch {}
  }
}
