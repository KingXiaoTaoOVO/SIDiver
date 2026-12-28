import './react-shell.js'
import './dawn.mjs'
import { installStudio } from './studio.mjs'
import { codexEffortFor, DEFAULT_OPENAI_MODEL, OPENAI_MODELS } from '../src/openai-models.mjs'
import { inspectApiKey, isLoopbackUrl, providerHost, requiresProviderConfirmation } from '../src/key-detect.mjs'
import { downloadPoster } from './poster-file.mjs'
import { en, lang, pick, t, localize, connectionMessage, probeMessage } from './language.mjs'
import { visibleOnly } from '../src/actions.mjs'
import { sanitizeLivePaused } from '../src/live-paused.mjs'
import { defaults, Session } from '../src/session.mjs'
import {
  assertWorkflowScope,
  canvasStateChanged,
  exportWorkflowJson,
  extractWorkflowDraft,
  findWorkflowByNameOrId,
  importWorkflowJson,
  parseWorkflowTrigger,
  renderWorkflowSteps,
  resolveCanvasWorkflowStep,
  resolveWorkflowParams,
  validateWorkflow,
  validateWorkflowStore,
} from '../src/workflows.mjs'
import { isSafeVerifiedSourceUrl } from '../src/background-browser.mjs'
import { showReport } from './activity.mjs'
import { icons } from './icons.mjs'
import { installAtelier, showSettingsTab } from './atelier.mjs'
import { ink } from './ink.mjs'
import { anchors, bounds, canvasControls, perform, setupLab, cancelLab } from './lab.mjs'
import {
  askPolicyNote,
  askPolicyPreference,
  axDisclosure,
  axSlotSupported,
  codexPrepareErrorMessage,
  confirmCodexLogin,
  createLaunch,
  displayShortName,
  dualDisclosure,
  formatCodexAssetMeta,
  formatCodexProgress,
  hasValidCustomBaseUrl as isValidCustomBaseUrl,
  LAUNCH_MODELS,
  localAxDisclosure,
  openKeylessTrial,
  preferredAskPolicy,
  preferredBrain,
  preferredMoveTakeover,
  revokeScopeConsent,
  saveAskPolicy,
  syncDisplayOptions,
} from './launch.mjs'
import { LiveAudioPlayer } from './live-audio.mjs'
import { openMic, endMic, listMicrophones } from './media.mjs'
import { createPttController } from './ptt.mjs'
import {
  SHORTCUT_SLOTS,
  VISIBLE_SHORTCUT_SLOTS,
  acceleratorFromKeyEvent,
  defaultShortcuts,
  formatAccelerator,
  validateShortcut,
  validateShortcutMap,
} from '../src/shortcuts.mjs'

import { openWindowPreview } from './window-preview.mjs'
import { initLiquidGlassTheme } from './liquid-glass.mjs'

const $ = (id) => document.getElementById(id)
const field = $('prompt')
const revisionPrefix = pick('Revise: ', '改口：', 'Modificar: ')
const native = window.sky
const practiceHint = $('hint').textContent
let caps = {},
  onSettingsCodexProgress = null,
  cfg = { ...defaults },
  phase = 'idle',
  walkthroughState = null,
  currentKind = '',
  reviewId,
  region = null,
  selectedDisplayId = null,
  settingsOpen = false,
  workflowsOpen = false,
  workflows = [],
  canSaveLastWorkflow = false,
  editingWorkflow = null,
  pendingWorkflowParamReq = null,
  settingsThemeSnapshot = null,
  windowMaximized = false
const MIC_DEVICE_KEY = 'micDeviceId'
const VOICE_TRIGGER_KEY = 'voiceInputMode'
function readSavedVoiceTriggerMode() {
  try {
    return localStorage.getItem(VOICE_TRIGGER_KEY) === 'ptt' ? 'ptt' : 'toggle'
  } catch {
    return 'toggle'
  }
}
function saveVoiceTriggerMode(mode) {
  try {
    localStorage.setItem(VOICE_TRIGGER_KEY, mode === 'ptt' ? 'ptt' : 'toggle')
  } catch {}
}
function resolveApprovalTier(settings) {
  if (['always', 'smart', 'auto', 'turbo'].includes(settings?.askPolicy)) return settings.askPolicy
  if (settings?.turbo === true) return 'turbo'
  if (settings?.autoOrdinary === true) return 'smart'
  return 'always'
}
function readSavedMicDeviceId() {
  try {
    const value = localStorage.getItem(MIC_DEVICE_KEY)
    return typeof value === 'string' && value.trim() && value.trim() !== 'default' ? value.trim() : ''
  } catch {
    return ''
  }
}
function saveMicDeviceId(id) {
  try {
    if (id) localStorage.setItem(MIC_DEVICE_KEY, id)
    else localStorage.removeItem(MIC_DEVICE_KEY)
  } catch {}
}
const LIVE_MIC_PREFS_KEY = 'liveMicPrefs'
const LIVE_MIC_DEFAULTS = Object.freeze({
  sensitivity: 'normal',
  endpointMs: 260,
  bargeIn: true,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  hotwordsEnabled: true,
})
function readLiveMicPrefs() {
  let saved = {}
  try {
    saved = JSON.parse(localStorage.getItem(LIVE_MIC_PREFS_KEY) || '{}') || {}
  } catch {
    saved = {}
  }
  const endpoint = Number(saved.endpointMs)
  const legacyFast =
    saved.prefsVersion !== 2 && endpoint === 380
  return {
    sensitivity: ['high', 'normal', 'low'].includes(saved.sensitivity) ? saved.sensitivity : LIVE_MIC_DEFAULTS.sensitivity,
    endpointMs: legacyFast
      ? 260
      : [180, 260, 380, 520, 700].includes(endpoint)
        ? endpoint
        : LIVE_MIC_DEFAULTS.endpointMs,
    bargeIn: saved.bargeIn !== false,
    echoCancellation: saved.echoCancellation !== false,
    noiseSuppression: saved.noiseSuppression !== false,
    autoGainControl: saved.autoGainControl !== false,
    hotwordsEnabled: saved.hotwordsEnabled !== false,
  }
}
function saveLiveMicPrefs() {
  try {
    localStorage.setItem(LIVE_MIC_PREFS_KEY, JSON.stringify({ ...liveMicPrefs, prefsVersion: 2 }))
  } catch {}
}
function syncLiveMicControls() {
  if ($('liveMicSensitivity')) $('liveMicSensitivity').value = liveMicPrefs.sensitivity
  if ($('liveMicEndpoint')) $('liveMicEndpoint').value = String(liveMicPrefs.endpointMs)
  for (const [id, key] of [
    ['liveMicAec', 'echoCancellation'],
    ['liveMicNs', 'noiseSuppression'],
    ['liveMicAgc', 'autoGainControl'],
    ['liveMicBargeIn', 'bargeIn'],
    ['liveMicHotwords', 'hotwordsEnabled'],
  ]) {
    if ($(id)) $(id).checked = liveMicPrefs[key] !== false
  }
  const device = $('liveMicDevice')
  if (device) device.value = micDeviceId || ''
}
function setLiveMicMeter(level = 0) {
  if ($('liveMicLevel')) $('liveMicLevel').value = Math.max(0, Math.min(1, level))
}
function liveMicOptions() {
  return {
    owner: 'live',
    deviceId: micDeviceId,
    echoCancellation: liveMicPrefs.echoCancellation !== false,
    noiseSuppression: liveMicPrefs.noiseSuppression !== false,
    autoGainControl: liveMicPrefs.autoGainControl !== false,
    onFallback() {
      micDeviceId = ''
      saveMicDeviceId('')
      if ($('micDevice')) $('micDevice').value = ''
      if ($('liveMicDevice')) $('liveMicDevice').value = ''
    },
    onSamples(samples) {
      if (!liveState.ready) return
      let sum = 0
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
      const rms = Math.sqrt(sum / Math.max(1, samples.length))
      const next = Math.max(Number($('liveMicLevel')?.value || 0) * 0.93, Math.min(1, rms / 0.25))
      setLiveMicMeter(next)
    },
    onEnded() {
      if (!liveState.ready) return
      liveAudio.stop()
      call('liveStop').catch(() => {})
    },
  }
}
async function reopenLiveMic() {
  if (!liveState.ready || !liveState.micActive) return true
  try {
    const opened = await openMic(liveSampleRate || 16000, liveMicOptions())
    if (!opened) {
      liveAudio.stop()
      await call('liveStop').catch(() => {})
      return false
    }
    return true
  } catch (e) {
    liveAudio.stop()
    await call('liveStop').catch(() => {})
    report(e?.name === 'NotAllowedError' ? '请允许使用麦克风并重试' : e?.message || '麦克风打开失败')
    return false
  }
}
function pushLiveMicPrefs({ restart = false } = {}) {
  saveLiveMicPrefs()
  call('liveMicConfig', { prefs: liveMicPrefs }).catch(() => {})
  if (restart && liveState.ready) void reopenLiveMic()
}
function stopLiveMicTest() {
  if (!liveMicTestActive) return
  liveMicTestActive = false
  call('liveMicTest', { active: false }).catch(() => {})
  if ($('liveMicTestBtn')) $('liveMicTestBtn').textContent = '测试麦克风'
  if ($('liveMicTestResult')) $('liveMicTestResult').textContent = ''
}
let liveModelWarmRequested = false
function warmLocalLiveModel() {
  if (!native || liveModelWarmRequested) return
  liveModelWarmRequested = true
  call('liveWarm')
    .then((ok) => { if (!ok) liveModelWarmRequested = false })
    .catch(() => { liveModelWarmRequested = false })
}
function appendLiveTranscriptLog(role, text) {
  const log = $('liveTranscriptLog')
  if (!log || !text) return
  const cls = role === 'user' ? 'liveTranscriptUser' : 'liveTranscriptModel'
  const last = log.lastElementChild
  if (role === 'user' && last && last.classList.contains('liveTranscriptUser')) {
    last.textContent = text
    return
  }
  const row = document.createElement('div')
  row.className = 'liveTranscriptRow ' + cls
  row.textContent = (role === 'user' ? '你：' : '助手：') + text
  log.appendChild(row)
  while (log.children.length > 8) log.removeChild(log.firstElementChild)
  log.scrollTop = log.scrollHeight
}
let acting,
  micOn = false,
  micDeviceId = native ? readSavedMicDeviceId() : '',
  liveMicPrefs = readLiveMicPrefs(),
  liveSampleRate = 16000,
  liveMicTestActive = false,
  voiceTriggerMode = native ? readSavedVoiceTriggerMode() : 'toggle',
  pttState = 'idle',
  globalPttState = 'idle',
  activeGlobalPttId = null,
  recordingShortcutSlot = null,
  shortcutErrorText = '',
  settingsReturnFocus = null,
  micListRun = 0,
  voiceReady = false,
  retryHint = '',
  compactVoice = false,
  axReservedHeight = 0,
  axReservedWidth = 0,
  launch,
  desktopFromLaunch = false,
  probeVersion = 0,
  voiceState = 'idle',
  voiceProgress = '',
  voiceError = '',
  speechPack = 'zh-en',
  speechLanguage = en ? 'en' : 'zh',
  speechHotwords = '',
  speechWarmup = true,
  ttsMode = 'auto',
  ttsNeuralModel = 'moss-tts-nano-onnx',
  ttsNeuralDevice = 'auto',
  ttsReferenceAudio = '',
  ttsReferenceText = '',
  ttsState = { available: null, enabled: false, headphones: false, speaking: false, engine: null, voices: 0, reason: null, mode: 'auto', neural: null },
  mossVlState = { state: 'disconnected', connected: false, starting: false, endpoint: 'ws://127.0.0.1:8000/v1/realtime', framesSent: 0, framesAcked: 0, observations: 0, lastObservation: null, partialText: '', errorCode: null, lastError: null },
  mossVlLogs = [],
  mossVlConfig = { endpoint: 'ws://127.0.0.1:8000/v1/realtime', fps: 1, prompt: '' },
  mossVlCaptureError = '',
  updateState = null,
  liveState = { provider: null, state: 'disconnected', ready: false, screenSharing: false, speaking: false, working: false, micActive: false, paused: null },
  liveCaptionText = '',
  liveReplyText = '',
  liveDoneUntil = 0,
  liveDoneTimer = 0,
  liveRevision = null,
  liveChoicePending = false,
  liveProviderChoice = '',
  liveVoiceTouched = false,
  liveBusy = false,
  blockedAudioTurn = '',
  mcpBridgeState = null,
  mcpBridgeBusy = false,
  hideTimer,
  countdownTimer
const liveAudio = new LiveAudioPlayer(undefined, {
  onIdle(meta) {
    if (native) call('livePlaybackEnded', meta).catch(() => {})
  },
})
let ttsAudioSession = ''
let ttsAudioFinished = false
let ttsAudioReported = false
function reportTtsAudioEnded(sessionId) {
  if (!native || !sessionId || ttsAudioReported) return
  ttsAudioReported = true
  call('ttsAudioEnded', { sessionId }).catch(() => {})
}
const ttsAudio = new LiveAudioPlayer(undefined, {
  onIdle(meta) {
    const sid = meta?.sessionId || ''
    if (!sid || sid !== ttsAudioSession || !ttsAudioFinished) return
    reportTtsAudioEnded(sid)
  },
})
const TTS_NEURAL_MODELS = [
  {
    id: 'moss-tts-nano-onnx',
    label: pick('MOSS-TTS-Nano · 100M ultra-fast (Apache-2.0)', 'MOSS-TTS-Nano · 100M 极速离线（Apache-2.0）', 'MOSS-TTS-Nano · 100M ultrarrápido (Apache-2.0)'),
    needsReference: false,
  },
  {
    id: 'qwen3-tts-clone-0.6b-gguf',
    label: pick('Qwen3-TTS 0.6B clone (Apache-2.0)', 'Qwen3-TTS 0.6B 声音克隆（Apache-2.0）', 'Qwen3-TTS 0.6B clonación (Apache-2.0)'),
    needsReference: true,
  },
  {
    id: 'qwen3-tts-clone-1.7b-gguf',
    label: pick('Qwen3-TTS 1.7B HQ clone (Apache-2.0)', 'Qwen3-TTS 1.7B 高质量克隆（Apache-2.0）', 'Qwen3-TTS 1.7B clonación alta calidad (Apache-2.0)'),
    needsReference: true,
  },
]
function normalizeTtsModeValue(value) {
  return ['auto', 'streamvox', 'system'].includes(value) ? value : 'auto'
}
function normalizeTtsNeuralModelValue(value) {
  return TTS_NEURAL_MODELS.some((m) => m.id === value) ? value : 'moss-tts-nano-onnx'
}
function normalizeTtsNeuralDeviceValue(value) {
  return ['auto', 'cpu', 'gpu'].includes(value) ? value : 'auto'
}
const local = native
  ? null
  : new Session(
      {
        anchors,
        perform,
        cancel: cancelLab,
        exit: () => {
          endListening()
          $('ink').replaceChildren()
          field.blur()
        },
      },
      render,
    )

const LOCAL_WORKFLOWS_KEY = 'skydive_workflows_v1'
function readLocalWorkflows() {
  try {
    const raw = localStorage.getItem(LOCAL_WORKFLOWS_KEY)
    if (!raw) return []
    return validateWorkflowStore(JSON.parse(raw)).workflows
  } catch {
    return []
  }
}
function writeLocalWorkflows(list) {
  const store = validateWorkflowStore({ version: 1, workflows: list })
  localStorage.setItem(LOCAL_WORKFLOWS_KEY, JSON.stringify(store))
  return store.workflows
}
function resolveLocalCanvasStep(step) {
  const before = canvasControls()
  return { ...resolveCanvasWorkflowStep(step, before), meta: { before } }
}
function triggerLocalWorkflow(idOrName, { params = {}, voice = false, source = 'ui' } = {}) {
  const list = readLocalWorkflows()
  const wf = findWorkflowByNameOrId(list, idOrName, { byId: source === 'ui' })
  if (!wf) throw Error(`未找到名为“${idOrName}”的工作流`)
  assertWorkflowScope(wf, false)
  const { values, missing } = resolveWorkflowParams(wf, params)
  if (missing.length > 0) {
    openWorkflowParamPrompt({ workflow: wf, missing, providedParams: { ...params }, voice, source })
    return { status: 'needs_params', workflow: wf, missing, voice }
  }
  const steps = renderWorkflowSteps(wf, values)
  closeWorkflowsPanel()
  local.submitWorkflow(
    {
      id: wf.id,
      name: wf.name,
      goal: `运行工作流：${wf.name}`,
      steps,
      resolveStep: resolveLocalCanvasStep,
      verifyStep: (step, action, index, { meta }) => ({
        ok: !step.expectedEffect || visibleOnly.has(action.name) || canvasStateChanged(meta.before, canvasControls()),
      }),
    },
    { voice },
  )
  return { status: 'started', workflow: wf, voice }
}

async function call(op, data) {
  if (native) {
    const result = await native.call(op, data)
    if (result?.error) throw Error(result.error)
    return result
  }
  switch (op) {
    case 'submit': {
      const trigger = !local.isFollowUp(data) && parseWorkflowTrigger(data)
      if (trigger) {
        return triggerLocalWorkflow(trigger.name, { params: trigger.inlineParams, voice: false, source: 'text' })
      }
      return local.submit(data)
    }
    case 'workflowList':
      return readLocalWorkflows()
    case 'workflowLastDraft':
      return local.lastCompletedTask ? extractWorkflowDraft(local.lastCompletedTask) : null
    case 'workflowSave': {
      const existing = readLocalWorkflows()
      const idx = data?.id ? existing.findIndex((w) => w.id === data.id) : -1
      const saved = validateWorkflow({ ...data, updatedAt: new Date().toISOString() })
      const next = existing.slice()
      if (idx >= 0) next[idx] = saved
      else next.unshift(saved)
      workflows = writeLocalWorkflows(next)
      return saved
    }
    case 'workflowDelete': {
      const next = readLocalWorkflows().filter((w) => w.id !== data)
      workflows = writeLocalWorkflows(next)
      return { removed: true, workflows }
    }
    case 'workflowExport': {
      const all = readLocalWorkflows()
      const selected = Array.isArray(data) ? all.filter((w) => data.includes(w.id)) : data ? all.filter((w) => w.id === data) : all
      return exportWorkflowJson(selected)
    }
    case 'workflowImport': {
      const rawJson = typeof data === 'string' ? data : data?.json
      const imported = importWorkflowJson(rawJson)
      const byId = new Map(readLocalWorkflows().map((w) => [w.id, w]))
      for (const wf of imported) byId.set(wf.id, wf)
      workflows = writeLocalWorkflows([...byId.values()])
      return { imported, workflows }
    }
    case 'workflowRun':
      return triggerLocalWorkflow(data?.id, {
        params: data?.params || {},
        voice: data?.voice === true,
        source: 'ui',
      })
    case 'workflowDisambiguate':
      local.resolveWorkflowDisambiguation(data?.candidateId)
      return { ok: true }
    case 'workflowCancelPending':
      pendingWorkflowParamReq = null
      return { ok: true }
    case 'pause':
      local.takeOver()
      break
    case 'resume':
      return local.resume()
    case 'reset':
      local.forget()
      canSaveLastWorkflow = false
      break
    case 'stop':
      local.stop()
      $('ink').replaceChildren()
      break
    case 'escape':
      local.escape()
      break
    case 'configure':
      local.forget()
      local.config = { ...data, desktop: false, mode: 'local' }
      configure(local.config)
      break
  }
}

function refreshVoiceIsland() {
  const island = $('voiceIsland')
  if (!island) return
  const manualOn = Boolean(micOn || pttState !== 'idle' || globalPttState !== 'idle')
  // Live voice is a standalone mode: it must stay visible (with captions) on
  // the launch/standby surface too, not only after desktop control is active.
  const liveOn = Boolean(
    native &&
      liveState.ready &&
      (liveState.micActive || liveState.speaking || liveState.working),
  )
  const islandOn = native && (manualOn || liveOn) && (cfg.desktop || $('launch').hidden || liveOn)
  if (island.hidden === islandOn) island.hidden = !islandOn
  document.body.classList.toggle('voice-live', islandOn)
  const preparing = (micOn && !voiceReady) || pttState === 'arming' || globalPttState === 'starting'
  const processing = pttState === 'committing' || globalPttState === 'committing'
  let state = 'listening'
  if (liveOn) {
    if (liveState.speaking === true) state = 'speaking'
    else if (liveState.working === true) state = 'working'
    else if (liveDoneUntil > Date.now()) state = 'done'
    else state = 'listening'
  } else if (preparing) {
    state = 'preparing'
  } else if (processing) {
    state = 'processing'
  }
  island.dataset.state = state
  island.dataset.live = String(liveOn)
  const label =
    state === 'speaking'
      ? pick('Speaking…', '正在播报…', 'Hablando…')
      : state === 'working'
        ? pick('Working…', '正在执行…', 'Trabajando…')
        : state === 'done'
          ? pick('Done', '已完成', 'Listo')
          : state === 'preparing'
            ? pick('Preparing voice…', '正在准备语音…', 'Preparando voz…')
            : state === 'processing'
              ? pick('Processing voice…', '正在处理语音…', 'Procesando voz…')
              : pick('Listening…', '正在聆听…', 'Escuchando…')
  island.setAttribute('aria-label', label.replace(/[…\s.]+$/u, ''))
  const islandTitle = $('voiceIslandTitle')
  if (islandTitle) islandTitle.textContent = label
  const caption = $('voiceIslandCaption')
  if (caption) {
    const text = String(liveCaptionText || '').replace(/\s+/g, ' ').trim()
    const showCaption = Boolean(text && (liveOn || manualOn))
    caption.hidden = !showCaption
    caption.textContent = showCaption ? '“' + text + '”' : ''
    caption.title = showCaption ? text : ''
    island.dataset.hasCaption = String(showCaption)
  }
  const reply = $('voiceIslandReply')
  if (reply) {
    const text = String(liveReplyText || '').replace(/\s+/g, ' ').trim()
    const showReply = Boolean(text && liveOn && !liveState.speaking)
    reply.hidden = !showReply
    reply.textContent = showReply ? text.slice(0, 180) : ''
    reply.title = showReply ? text : ''
  }
  const hint = $('voiceIslandHint')
  if (hint) {
    let hintText = ''
    if (liveOn && !liveState.screenSharing) {
      hintText = cfg.desktop
        ? pick(
            'Screen sharing is off · enable it in Live settings to let SIDiver act.',
            '画面共享未开启 · 在实时语音设置中勾选“共享当前画面”后才能执行操作',
            'Pantalla no compartida · activa compartir pantalla en Vivo para que SIDiver actúe.',
          )
        : pick(
            'Desktop control is off · click “Allow screen capture and start desktop control”, then enable screen sharing to act.',
            '尚未进入桌面控制 · 请先点击“允许截图并开启桌面控制”，再开启画面共享即可执行',
            'Control de escritorio desactivado · pulsa “Permitir captura y activar control” y comparte pantalla para actuar.',
          )
    }
    hint.hidden = !hintText
    hint.textContent = hintText
    hint.title = hintText
  }
}

function refresh() {
  const active = ['running', 'thinking', 'paused', 'review'].includes(phase)
  const demo = cfg.mode === 'local' && !cfg.desktop && !cfg.guide
  studio.enable(demo && !active)
  studio.setMic(!!native, micOn)
  $('runDemo').hidden = !demo
  $('runDemo').disabled = active || micOn
  $('connectLabel').hidden = !native || cfg.mode !== 'local'
  $('guideDesktop').hidden = !native || cfg.desktop
  $('setupVoice').hidden = !native || cfg.desktop || !!caps.voice
  $('hint').textContent = t(
    demo
      ? practiceHint
      : cfg.guide
        ? '只标注已开启。试试“圈出收藏按钮”。'
        : cfg.incremental && caps.voice
          ? cfg.continuous
            ? '试说“点击日落，然后点击收藏”。说后半句时，第一步就可以执行。'
            : '试说“点击日落”。蓝圈表示预览，说完才执行。'
          : '在这里试用语音或文字指令，操作仅作用于这张海报。',
  )
  $('home').disabled = active || micOn || $('mic').disabled
  $('pause').hidden = !(cfg.desktop || walkthroughState?.active) || !['running', 'thinking'].includes(phase) || currentKind === 'background-browser'
  $('stop').hidden = !active
  $('revise').disabled = field.value.length + revisionPrefix.length > field.maxLength
  const turn = pausedLiveTurn()
  const canEdit = turn && !liveState.paused.uncertain && !spokenLiveChoice()
  // A revision belongs to the exact paused turn that opened the editor.
  // Clear it on replacement or disconnect before ordinary submission can resume.
  if (liveRevision && (!canEdit || turn.sessionId !== liveRevision.sessionId || turn.turnId !== liveRevision.turnId)) {
    liveRevision = null
    field.value = ''
  }
  $('liveContinue').disabled = !canEdit || liveChoicePending || Boolean(liveRevision && field.value.trim())
  $('liveRevise').disabled = !canEdit || liveChoicePending ||
    (!field.value.startsWith(revisionPrefix) && field.value.length + revisionPrefix.length > field.maxLength)
  $('liveStopPaused').disabled = !turn
  $('stopTts').hidden = !native || !ttsState.speaking
  $('submit').hidden = active && !field.value.trim()
  $('submit').disabled = liveRevision
    ? liveChoicePending || !revisionText(field.value)
    : !field.value.trim() || (!$('revise').hidden && field.value.trim() === revisionPrefix.trim())
  const isPtt = native && voiceTriggerMode === 'ptt'
  const pttActive = pttState !== 'idle'
  const globalPttActive = globalPttState !== 'idle'
  const toggleActiveInPtt = isPtt && micOn && !pttActive && !globalPttActive
  const listeningNow = micOn || pttActive || globalPttActive
  $('mic').dataset.voiceMode = isPtt ? 'ptt' : 'toggle'
  $('mic').dataset.ptt = globalPttActive ? globalPttState : pttState
  $('mic').setAttribute('aria-pressed', String(listeningNow))
  // The recognizer can take seconds to load. Audio queues meanwhile, so say so.
  $('mic').setAttribute(
    'aria-busy',
    String(
      (micOn && !voiceReady) ||
        pttState === 'arming' ||
        pttState === 'committing' ||
        globalPttState === 'starting' ||
        globalPttState === 'committing',
    ),
  )
  $('mic').title = isPtt
    ? toggleActiveInPtt
      ? t('断开语音')
      : t('按住说话（松开提交，Esc 取消）')
    : t(micOn ? '断开语音' : '开始说话')
  $('mic').setAttribute('aria-label', $('mic').title)
  $('mic').querySelector('i').hidden = listeningNow
  $('mic').querySelector('.wave').hidden = !listeningNow
  const policyBadge = $('panelPolicyBadge')
  if (policyBadge) {
    const showPolicy = cfg.desktop && !cfg.guide && (!$('panelPolicy') || $('panelPolicy').hidden)
    const tier = resolveApprovalTier(cfg)
    policyBadge.hidden = !showPolicy
    policyBadge.dataset.policy = tier
    policyBadge.textContent = showPolicy
      ? tier === 'turbo'
        ? 'Turbo'
        : t(tier === 'auto' ? '全自动' : tier === 'smart' ? '智能审批' : '逐次确认')
      : ''
  }
  const audioPill = $('panelAudioState')
  if (audioPill) {
    let audioText = ''
    let audioKind = ''
    if (ttsState.speaking) {
      audioText = t('播报中')
      audioKind = 'speaking'
    } else if (globalPttState === 'holding') {
      audioText = t('全局按住说话中…')
      audioKind = 'global-ptt'
    } else if (globalPttState === 'starting') {
      audioText = t('准备全局语音…')
      audioKind = 'preparing'
    } else if (globalPttState === 'committing') {
      audioText = t('处理语音…')
      audioKind = 'global-ptt'
    } else if (pttState === 'holding') {
      audioText = t('按住说话中…')
      audioKind = 'ptt'
    } else if (pttState === 'committing') {
      audioText = t('处理语音…')
      audioKind = 'ptt'
    } else if (pttState === 'arming' || (micOn && !voiceReady)) {
      audioText = t('准备语音…')
      audioKind = 'preparing'
    } else if (micOn) {
      audioText = t('录音中')
      audioKind = 'listening'
    }
    audioPill.hidden = !cfg.desktop || !audioText
    audioPill.dataset.audio = audioKind
    audioPill.textContent = audioText
  }
  refreshVoiceIsland()
  if (compactVoice) {
    $('voiceStage').textContent = t('正在规划…')
    $('voiceStage').hidden = !!field.value
  } else if (field.value) $('voiceStage').hidden = true
  field.placeholder = retryHint || t(
    globalPttState === 'holding'
      ? '全局按住说话中…'
      : globalPttState === 'committing'
        ? '处理语音…'
        : pttState === 'holding'
          ? '按住说话中…'
          : pttState === 'committing'
            ? '处理语音…'
            : micOn
              ? voiceReady
                ? '正在聆听…'
                : '正在准备语音…'
              : active
                ? $('pausedLabel').hidden
                  ? '输入新的指令以调整…'
                  : '询问进度或原因…'
                : cfg.desktop && cfg.mode === 'local' && cfg.guide
                  ? '试试“圈出 500,500 中心”'
                  : native
                    ? '说出或输入你想做的事…'
                    : en
                      ? 'Type a command…'
                      : '输入你想做的事…',
  )
}

function renderBackgroundApproval(approval) {
  const card = $('backgroundApprovalCard')
  if (!card) return
  if (!approval) {
    card.hidden = true
    card.replaceChildren()
    return
  }
  card.hidden = false
  card.replaceChildren()
  const rows = [
    [t('目标域名'), approval.domain],
    [t('入口地址'), approval.entryUrl],
    [t('查询词'), approval.query],
    [t('只读范围'), t('独立无登录临时浏览器 · 仅限当前批准域名 · 禁止提交、下载、弹窗和登录')],
  ]
  for (const [label, value] of rows) {
    const row = document.createElement('div')
    row.className = 'bgRow'
    const key = document.createElement('span')
    key.className = 'bgKey'
    key.textContent = label
    const val = document.createElement('span')
    val.className = 'bgVal'
    val.textContent = String(value || '')
    row.append(key, val)
    card.append(row)
  }
}

function renderBackgroundResult(result) {
  const card = $('backgroundResultCard')
  if (!card) return
  if (!result) {
    card.hidden = true
    card.replaceChildren()
    return
  }
  const labels = {
    matched: t('已核验命中'),
    no_results: t('无匹配结果'),
    unrelated: t('内容无关'),
    blocked: t('已安全拦截'),
    timeout: t('检索超时'),
  }
  card.hidden = false
  card.dataset.status = result.status || 'unknown'
  card.replaceChildren()

  const head = document.createElement('div')
  head.className = 'bgResultHead'
  const pill = document.createElement('span')
  pill.className = 'bgStatusPill'
  pill.dataset.status = result.status || 'unknown'
  pill.textContent = labels[result.status] || String(result.status || '')
  const meta = document.createElement('span')
  meta.className = 'bgMeta'
  meta.textContent = [result.domain, result.query].filter(Boolean).join(' · ')
  meta.title = meta.textContent
  head.append(pill, meta)
  card.append(head)

  if (Array.isArray(result.sources) && result.sources.length > 0) {
    const allowLoopbackHttp = Boolean(cfg.backgroundBrowserAllowLoopback)
    const safeSources = result.sources.filter(
      (src) => src?.url && isSafeVerifiedSourceUrl(src.url, { allowLoopbackHttp }),
    )
    if (safeSources.length > 0) {
      const list = document.createElement('div')
      list.className = 'bgSources'
      const label = document.createElement('div')
      label.className = 'bgSourcesTitle'
      label.textContent = t('已核验来源链接')
      list.append(label)
      for (const src of safeSources) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'bgSourceLink'
        btn.title = src.url
        const titleSpan = document.createElement('span')
        titleSpan.className = 'bgSourceTitle'
        titleSpan.textContent = src.title || src.url
        const urlSpan = document.createElement('span')
        urlSpan.className = 'bgSourceUrl'
        urlSpan.textContent = src.url
        btn.append(titleSpan, urlSpan)
        btn.onclick = () => {
          if (!isSafeVerifiedSourceUrl(src.url, { allowLoopbackHttp: Boolean(cfg.backgroundBrowserAllowLoopback) })) return
          call('openVerifiedSource', src.url).catch(report)
        }
        list.append(btn)
      }
      card.append(list)
    }
  }
}

function render(state) {
  clearTimeout(hideTimer)
  clearInterval(countdownTimer)
  countdownTimer = null
  const prevPhase = phase
  phase = state.phase
  const liveActive = Boolean(
    native && liveState.ready && (liveState.micActive || liveState.working || liveState.speaking),
  )
  if (native && liveState.ready && phase === 'done' && ['running', 'thinking', 'review', 'paused'].includes(prevPhase)) {
    liveDoneUntil = Date.now() + 1700
    clearTimeout(liveDoneTimer)
    liveDoneTimer = setTimeout(() => {
      liveDoneUntil = 0
      refreshVoiceIsland()
    }, 1750)
  }
  walkthroughState = state.walkthrough?.active ? state.walkthrough : null
  currentKind = state.kind || ''
  // The first fresh desktop frame must mask the same panel bounds as the
  // draft. Reserve any previous report's height before replacing its DOM.
  if (
    state.compactVoice === true &&
    phase === 'thinking' &&
    cfg.desktop &&
    cfg.incremental &&
    !settingsOpen &&
    !liveActive
  ) {
    if (!compactVoice) $('dock').style.minHeight = $('dock').offsetHeight + 'px'
    compactVoice = true
  } else if (compactVoice) clearVoiceHints()
  showReport(state.report)
  if (liveActive && state.report && !$('activity').hidden) $('activity').open = true
  const prefs = state.preferences
  $('activePreferences').hidden = !prefs
  $('activePreferences').textContent = prefs ? [prefs.app, ...prefs.notes].join(' · ') : ''
  const review = phase === 'review'
  // The launch pane hides the dock. Keep the same review details, IDs and
  // approval handlers in view while a trial command awaits a decision.
  const feedback = $('feedback')
  if (review && launch?.isTrialActive()) {
    $('trialStatus').before(feedback)
  } else if (feedback.parentElement === $('launchTrial')) {
    $('panel').before(feedback)
  }
  if (review || phase === 'error') clearVoiceHints()
  $('feedback').dataset.phase = isLivePaused() && ['idle', 'done'].includes(phase) ? 'paused' : phase
  $('feedback').dataset.walkthrough = state.walkthrough?.status || ''
  $('feedback').hidden = compactVoice || (!state.text && !state.backgroundResult && !isLivePaused())
  if (state.text) {
    const wt = state.walkthrough
    let prefix = ''
    if (wt?.status === 'guiding') {
      const stepNum = Number.isInteger(wt.stepNumber) && wt.stepNumber > 0 ? wt.stepNumber : 1
      prefix = pick(`Step ${stepNum}  ·  `, `第 ${stepNum} 步  ·  `, `Paso ${stepNum}  ·  `)
    } else if (wt?.status === 'observing') {
      prefix = pick('Guide  ·  ', '引导观察  ·  ', 'Guía  ·  ')
    } else if (wt?.status === 'paused') {
      prefix = pick('Guide paused  ·  ', '引导已暂停  ·  ', 'Guía en pausa  ·  ')
    } else if (wt?.status === 'complete') {
      prefix = pick('Guide complete  ·  ', '引导完成  ·  ', 'Guía completada  ·  ')
    } else {
      prefix =
        (en
          ? {
              done: state.report?.requests.length ? 'Model reply  ·  ' : '',
              thinking: 'Observing  ·  ',
              review: 'Review  ·  ',
              running: state.kind === 'background-browser' ? '' : 'Acting  ·  ',
            }
          : {
              done: state.report?.requests.length ? '模型回复  ·  ' : '',
              thinking: '正在观察  ·  ',
              review: '请确认  ·  ',
              running: state.kind === 'background-browser' ? '' : '执行中  ·  ',
            })[phase] || ''
    }
    $('status').textContent = prefix + t(state.text)
  } else $('status').textContent = ''
  $('status').title = state.text || ''
  const wtMeta = $('walkthroughMeta')
  if (wtMeta) {
    const wt = state.walkthrough
    if (wt?.active) {
      wtMeta.hidden = false
      const metaText =
        wt.status === 'guiding'
          ? t('请你操作 — 等待界面变化确认')
          : wt.status === 'paused'
            ? t('已暂停 — 准备好后点击「继续引导」')
            : t('只读观察中 — 不会控制鼠标或键盘')
      wtMeta.textContent = wt.escapeUnavailable ? t('全局 Esc 不可用，请点击停止或在面板内按 Esc') : metaText
      wtMeta.title = wtMeta.textContent
    } else {
      wtMeta.hidden = true
      wtMeta.textContent = ''
    }
  }
  const badge = $('approvedApp')
  badge.hidden = !state.approvedApp
  badge.textContent = state.approvedApp ? t('已允许连续输入') + ' · ' + state.approvedApp : ''
  badge.title = badge.textContent
  renderBackgroundResult(state.backgroundResult || null)
  $('review').hidden = !review
  $('messageRecipient').hidden = !review || !state.messageReview
  if ($('messageRecipient').hidden) $('messageRecipient').textContent = ''
  renderBackgroundApproval(review ? state.backgroundApproval || null : null)
  const canRevise = phase === 'paused' && state.canRevise === true
  if (!liveRevision && !$('revise').hidden && !canRevise && field.value === revisionPrefix) field.value = ''
  $('revise').hidden = !canRevise
  $('pausedLabel').hidden = $('stopLabel').hidden = !canRevise && !state.followUp
  if (state.followUp) $('status').scrollTop = 0
  const resumeLabel = $('resumeLabel')
  if (resumeLabel) resumeLabel.textContent = t(walkthroughState?.active ? '继续引导' : '继续执行')
  const disambigCandidates =
    phase === 'paused' && Array.isArray(state.workflowPause?.candidates) && state.workflowPause.candidates.length
      ? state.workflowPause.candidates
      : null
  const disambigBox = $('wfDisambig')
  if (disambigBox) {
    disambigBox.hidden = !disambigCandidates
    if (disambigCandidates) {
      $('wfDisambigHint').textContent = t('找到多个同名控件，请选择要操作的目标后再继续：')
      const listEl = $('wfDisambigList')
      listEl.replaceChildren()
      for (const c of disambigCandidates) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'outline'
        btn.dataset.candidateId = c.id
        const parts = [c.name || c.id]
        if (c.role) parts.push(c.role)
        if (c.context) parts.push(c.context)
        btn.textContent = parts.join(' · ')
        btn.onclick = () => call('workflowDisambiguate', { candidateId: c.id }).catch(report)
        listEl.append(btn)
      }
    } else {
      $('wfDisambigList').replaceChildren()
    }
  }
  if (phase === 'done') {
    canSaveLastWorkflow = Boolean(state.canSaveWorkflow)
  }
  if ($('saveWorkflowBtn')) {
    const save = $('saveWorkflowBtn')
    save.hidden = !(phase === 'done' && canSaveLastWorkflow)
    if (!save.hidden) {
      save.lastChild.textContent = state.suggestWorkflow
        ? pick('Done twice · Save workflow?', '已核验两次，存为工作流？', 'Hecho dos veces · ¿Guardar flujo?')
        : t('存为工作流')
    }
  }
  if ($('wfNewFromLast')) {
    $('wfNewFromLast').disabled = !canSaveLastWorkflow
  }
  $('resume').hidden = phase !== 'paused' || Boolean(disambigCandidates)
  $('dismiss').hidden = review || ['paused', 'running', 'thinking'].includes(phase) || isLivePaused()
  $('verifyInputOption').hidden = !review || !state.verifyInputAvailable
  if (!review || reviewId !== state.id) $('verifyInput').checked = false
  $('verifyInputOption').lastChild.textContent = pick(
    ' Allow local verification of this input if interrupted',
    ' 允许在本机核验本次输入，以便中断后继续',
    ' Permitir verificación local de esta entrada si se interrumpe',
  )
  if (review) {
    const ms = state.countdownMs > 0 ? state.countdownMs : 0
    const groupedLabel = state.kind === 'click' ? '确认点击并允许输入' : '允许连续输入'
    $('allow').textContent = t(
      state.backgroundApproval
        ? '确认后台检索'
        : state.messageReview
          ? '确认发送'
          : state.taskReview
            ? groupedLabel
            : ms
              ? '立即执行'
              : '确认执行',
    )
    if (state.backgroundApproval) {
      $('why').textContent = t(state.review || '将在独立无登录临时浏览器中只读检索。')
    } else if (state.messageReview) {
      const { recipient, text } = state.messageReview
      $('messageRecipient').textContent = t('收件人') + ' · ' + recipient
      $('why').textContent = text
    } else if (state.taskReview) {
      $('why').textContent = t('允许本条指令在当前应用连续输入文字和使用导航键。需复核的点击和提交将另行确认。')
    } else if (ms) {
      const deadline = performance.now() + ms
      const tick = () => {
        const left = Math.max(0.1, (deadline - performance.now()) / 1000).toFixed(1)
        $('why').textContent = en
          ? `Auto-approving in ${left} s — move pointer or press Esc to cancel.`
          : `${left} 秒后自动执行 — 移动鼠标或按 Esc 取消。`
      }
      tick()
      countdownTimer = setInterval(tick, 100)
    } else {
      $('why').textContent = t(state.review || '请检查执行目标和内容。')
    }
    if (reviewId !== state.id) {
      $('why').scrollTop = 0
      $('feedback').scrollTop = 0
    }
  }
  reviewId = state.id
  if (review && launch?.isTrialActive()) feedback.scrollIntoView({ block: 'nearest' })
  if (!isLivePaused() && !state.backgroundResult && !state.report?.requests.length && ['done', 'idle'].includes(phase) && state.text?.length < 28)
    hideTimer = setTimeout(() => {
      if (!$('activity').open && !isLivePaused()) $('feedback').hidden = true
    }, 5000)
  launch?.onTrialState?.(state)
  refresh()
}

function report(e) {
  render({ phase: 'error', text: e.message || String(e) })
}

function modeChoice(settings) {
  if (
    settings.mode === 'vision' &&
    ['alternate', 'deepseek', 'gemini', 'valen', 'anthropic', 'chat', 'codex'].includes(settings.modelSlot)
  )
    return settings.modelSlot
  return settings.mode
}

function visionProfile(choice) {
  if (choice === 'vision') return caps
  if (['alternate', 'deepseek', 'gemini', 'valen', 'anthropic', 'chat', 'codex'].includes(choice)) return caps[choice]
}

function refreshPreset() {
  $('fastVoice').hidden =
    $('incrementalBox').hidden ||
    $('brainBox').hidden ||
    ($('speed').value === 'fast' && $('incremental').checked)
}

function canRunSteps() {
  const model = visionProfile($('mode').value)
  return (
    !$('incrementalBox').hidden &&
    $('incremental').checked &&
    $('speed').value === 'fast' &&
    !!model &&
    !model.textOnly &&
    !$('instructions').value
  )
}

function canPrelocate() {
  return (
    $('mode').value === 'deepseek' &&
    $('continuous').checked &&
    $('target').value === 'desktop' &&
    !$('guide').checked &&
    !$('axTree').checked &&
    ($('ocrBox').hidden || !$('localOcr').checked)
  )
}

function incrementalOptions(model, desktop) {
  const supported = !!model
  $('brainBox').hidden = !native || !supported || model.textOnly
  const verifying = !$('verifyGoalBox').hidden && $('verifyGoal').checked
  $('incrementalBox').hidden = !native || !supported || verifying
  $('continuousBox').hidden = !canRunSteps()
  if ($('continuousBox').hidden) $('continuous').checked = false
  // Sending an image before any speech needs fresh consent for this exact
  // configuration. Never inherit it from a preset or a prior settings draft.
  $('prelocateBox').hidden = !canPrelocate()
  $('prelocate').checked = false
  refreshPreset()
  $('speedLabel').textContent = t('感知速度')
  if ($('incrementalBox').hidden) {
    $('incremental').checked = false
    return
  }
  const data = t(!model?.textOnly ? '当前截图' : desktop ? '当前 OCR 文字和位置' : '当前画布控件和文字')
  const info = en
    ? `If enabled, the same model may receive stable transcript fragments and ${data} before you finish speaking. Extra API charges may apply.`
    : `开启后，可能在您说完前将稳定的转写片段和${data}发给同一模型，可能额外计费。`
  $('incrementalNote').textContent =
    info +
    ($('continuous').checked ? '' : t('提前拟定的操作须与最终指令一致，并按原有规则通过审批后才能执行。'))
}

function clearAxDockReservation() {
  axReservedHeight = 0
  axReservedWidth = 0
  document.body.classList.remove('ax-stable')
  $('dock').style.minHeight = ''
  $('feedback').style.maxHeight = ''
}

// Last measured height for the compact floating panel, mirrored by the
// in-page approval dropdown below.
let pickerExtraHeight = 0

async function syncDesktopLayout() {
  if (!native || !cfg.desktop || !$('launch').hidden) return
  const base =
    axReservedHeight && !settingsOpen ? Math.max(axReservedHeight, $('dock').offsetHeight) : $('dock').offsetHeight
  await call('layout', base + pickerExtraHeight).catch(() => {})
}

// The desktop panel is a tiny transparent window (~128px tall). A native
// select picker cannot fit in that viewport and gets clipped/overlapped by the
// composer. Use a body-level, fully styled listbox and temporarily grow the
// window just enough to show the complete menu; shrink it back on close.
function installPolicyPicker() {
  const sel = $('panelPolicy')
  const wrap = sel?.closest('.policyPicker')
  const btn = wrap?.querySelector('.policyTrigger')
  const label = wrap?.querySelector('.policyLabel')
  if (!sel || !wrap || !btn || !label) return

  const menu = document.createElement('div')
  menu.id = 'panelPolicyMenu'
  menu.className = 'policyMenu'
  menu.hidden = true
  menu.setAttribute('role', 'listbox')
  menu.setAttribute('aria-label', sel.getAttribute('aria-label') || '审批档位')
  document.body.append(menu)

  let menuOpen = false
  let expandToken = 0

  const options = () => [...menu.querySelectorAll('.policyOption')]

  function renderOptions() {
    const frag = document.createDocumentFragment()
    for (const opt of sel.options) {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = 'policyOption'
      item.setAttribute('role', 'option')
      item.dataset.value = opt.value
      item.setAttribute('aria-selected', String(opt.value === sel.value))
      item.disabled = !!(opt.disabled || opt.hidden)
      item.textContent = opt.textContent
      item.addEventListener('click', () => choose(opt.value))
      frag.append(item)
    }
    menu.replaceChildren(frag)
  }

  function sync() {
    const hidden = sel.hidden
    wrap.hidden = hidden
    if (hidden && menuOpen) closeMenu(false)
    const current = sel.options[sel.selectedIndex]
    const text = current ? current.textContent : ''
    if (label.textContent !== text) label.textContent = text
    const title = sel.title || sel.getAttribute('aria-label') || '审批档位'
    btn.title = title
    btn.setAttribute('aria-label', `${title}：${text}`)
    if (menuOpen) renderOptions()
  }

  function placeMenu() {
    const rect = btn.getBoundingClientRect()
    const width = menu.offsetWidth
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8))
    menu.style.left = `${Math.round(left)}px`
    menu.style.top = `${Math.round(rect.bottom + 7)}px`
    menu.style.transformOrigin = `${Math.round(Math.max(14, rect.left - left + 14))}px top`
  }

  async function openMenu() {
    if (menuOpen || btn.hidden || wrap.hidden) return
    menuOpen = true
    const token = ++expandToken
    renderOptions()
    menu.classList.remove('isOpen')
    menu.style.visibility = 'hidden'
    menu.hidden = false
    const menuHeight = menu.offsetHeight
    const rect = btn.getBoundingClientRect()
    const needed = Math.ceil(rect.bottom + 7 + menuHeight + 14)
    const dockHeight = $('dock').offsetHeight
    pickerExtraHeight = Math.max(0, Math.min(300, needed - dockHeight))
    if (pickerExtraHeight > 0) await syncDesktopLayout()
    if (!menuOpen || token !== expandToken) return
    placeMenu()
    menu.style.visibility = ''
    btn.setAttribute('aria-expanded', 'true')
    requestAnimationFrame(() => {
      if (menuOpen) menu.classList.add('isOpen')
    })
    const selected = menu.querySelector('[aria-selected="true"]:not(:disabled)') || options().find((item) => !item.disabled)
    selected?.focus({ preventScroll: true })
  }

  function closeMenu(restoreFocus) {
    if (!menuOpen) return
    menuOpen = false
    expandToken++
    menu.classList.remove('isOpen')
    menu.hidden = true
    btn.setAttribute('aria-expanded', 'false')
    if (restoreFocus) btn.focus({ preventScroll: true })
    if (pickerExtraHeight) {
      pickerExtraHeight = 0
      void syncDesktopLayout()
    }
  }

  function choose(value) {
    const changed = sel.value !== value
    if (changed) {
      sel.value = value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    }
    closeMenu(true)
  }

  btn.addEventListener('click', () => {
    if (menuOpen) closeMenu(true)
    else void openMenu()
  })
  btn.addEventListener('keydown', (event) => {
    if (menuOpen) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      void openMenu()
    }
  })
  menu.addEventListener('keydown', (event) => {
    const items = options().filter((item) => !item.disabled)
    if (!items.length) return
    const index = items.indexOf(document.activeElement)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = index < 0 ? 0 : (index + step + items.length) % items.length
      items[next].focus({ preventScroll: true })
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      items[event.key === 'Home' ? 0 : items.length - 1].focus({ preventScroll: true })
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu(true)
    } else if (event.key === 'Tab') {
      closeMenu(false)
    }
  })
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!menuOpen) return
      if (menu.contains(event.target) || btn.contains(event.target)) return
      closeMenu(false)
    },
    true,
  )
  window.addEventListener('blur', () => closeMenu(false))
  window.addEventListener('resize', () => {
    if (menuOpen) placeMenu()
  })
  sel.addEventListener('change', sync)
  new MutationObserver(sync).observe(sel, {
    attributes: true,
    attributeFilter: ['hidden', 'data-policy', 'title', 'disabled', 'selected'],
    childList: true,
    subtree: true,
  })
  sync()
  return sync
}

const syncPolicyPicker = installPolicyPicker()

// Reserve enough height in the floating dock for review controls before the
// first AX capture so review/checking/running never resize or shift the panel.
function reserveAxDock() {
  if (
    !cfg.desktop ||
    !(cfg.axTree || cfg.localAx) ||
    settingsOpen ||
    workflowsOpen ||
    !$('launch').hidden ||
    document.body.classList.contains('starting')
  ) {
    clearAxDockReservation()
    return
  }
  const dock = $('dock')
  const feedback = $('feedback')
  const review = $('review')
  const status = $('status')
  const recipient = $('messageRecipient')
  const why = $('why')
  const dismiss = $('dismiss')
  const resume = $('resume')
  const activity = $('activity')
  const prev = {
    dockMin: dock.style.minHeight,
    fbMax: feedback.style.maxHeight,
    fbHidden: feedback.hidden,
    revHidden: review.hidden,
    recipientHidden: recipient.hidden,
    recipientText: recipient.textContent,
    dismissHidden: dismiss.hidden,
    resumeHidden: resume.hidden,
    activityHidden: activity.hidden,
    statusText: status.textContent,
    whyText: why.textContent,
  }
  dock.style.minHeight = ''
  feedback.style.maxHeight = ''
  feedback.hidden = false
  review.hidden = false
  recipient.hidden = false
  dismiss.hidden = true
  resume.hidden = true
  activity.hidden = true
  status.textContent = pick('Review  ·  Click (500, 500)', '请确认  ·  点击 (500, 500)', 'Revisar  ·  Clic (500, 500)')
  recipient.textContent = t('收件人') + ' · Sample'
  why.textContent = t('检测到发送、删除、支付、发布或授权类操作，需要你明确确认。')
  const fbHeight = Math.ceil(feedback.getBoundingClientRect().height)
  const dockHeight = Math.ceil(dock.getBoundingClientRect().height)
  const dockWidth = Math.ceil(dock.getBoundingClientRect().width)
  feedback.hidden = prev.fbHidden
  review.hidden = prev.revHidden
  recipient.hidden = prev.recipientHidden
  recipient.textContent = prev.recipientText
  dismiss.hidden = prev.dismissHidden
  resume.hidden = prev.resumeHidden
  activity.hidden = prev.activityHidden
  status.textContent = prev.statusText
  why.textContent = prev.whyText
  if (fbHeight <= 0 || dockHeight <= 0) {
    clearAxDockReservation()
    return
  }
  axReservedHeight = dockHeight
  axReservedWidth = dockWidth
  document.body.classList.add('ax-stable')
  dock.style.minHeight = dockHeight + 'px'
  feedback.style.maxHeight = fbHeight + 'px'
  if (native) call('layout', dockHeight)
}

function configure(settings) {
  if (!cfg.desktop && settings.desktop) desktopFromLaunch = !$('launch').hidden
  const leaving = cfg.desktop && !settings.desktop
  cfg = settings
  clearVoiceHints()
  clearAxDockReservation()
  document.body.classList.toggle('desktop', cfg.desktop)
  syncWindowControlAvailability()
  const choice = modeChoice(cfg)
  const model = visionProfile(choice)
  if (native) $('mic').hidden = choice === 'qwen-live'
  $('model').textContent = choice === 'qwen-live' ? 'Qwen Live' : model?.model || t('本地模式')
  $('panelBrain').hidden = !model || model.textOnly
  $('panelBrain').textContent = t(cfg.brain === 'dual' ? '双脑' : '单脑')
  const canPanelPolicy = cfg.desktop && !!model && !model.textOnly && !cfg.guide
  const activePolicy = cfg.askPolicy || (cfg.turbo ? 'turbo' : cfg.autoOrdinary ? 'smart' : 'auto')
  $('panelPolicy').hidden = !canPanelPolicy
  if (canPanelPolicy) {
    const canPanelTurbo = cfg.brain !== 'dual' || !!cfg.fastDecision
    $('panelPolicy').querySelector('[value=turbo]').disabled = !canPanelTurbo
    $('panelPolicy').value = !canPanelTurbo && activePolicy === 'turbo' ? 'auto' : activePolicy
    $('panelPolicy').dataset.policy = $('panelPolicy').value
    $('panelPolicy').title = askPolicyNote($('panelPolicy').value, { dual: cfg.brain === 'dual' })
    syncPolicyPicker()
  }
  if (native && model && !model.textOnly) localStorage.setItem('brain', cfg.brain || 'single')
  $('model').title = $('model').textContent
  const screenName = displayShortName(caps.displays, cfg.displayId ?? cfg.region?.displayId ?? null)
  $('scope').textContent =
    (cfg.region ? screenName + ' · ' + t('工作区') + ' ' + cfg.region.width + '×' + cfg.region.height : screenName) +
    '  ·  ' +
    $('model').textContent +
    (cfg.axTree ? '  ·  AX' : cfg.localAx ? pick('  ·  Local AX', '  ·  本地 AX', '  ·  AX local') : '') +
    (cfg.dryRun ? pick('  ·  Dry-run', '  ·  预演', '  ·  Previsualización') : '') +
    (cfg.guide ? pick('  ·  Guide only', '  ·  仅标注', '  ·  Solo guía') : '')
  $('scope').title = $('scope').textContent
  $('prompt').value = ''
  $('ink').replaceChildren()
  closeSettings()
  closeWorkflowsPanel()
  render({ phase: 'idle' })
  refreshLive()
  launch?.onTrialConfigured?.(cfg)
  const inTrial = Boolean(launch?.isTrialActive?.())
  if (inTrial && cfg.desktop) requestAnimationFrame(fitLaunchPanel)
  if (!inTrial && leaving && caps.macOnboarding && desktopFromLaunch) {
    const resumeVision = Boolean(caps.defaultVisionSlot) && localStorage.getItem('macLastDesktop') === 'vision'
    launch.show(true, resumeVision ? 'desktop' : 'bar')
  }
  else if (!inTrial && (cfg.desktop || leaving)) launch?.show(leaving && desktopFromLaunch && cfg.mode === 'local', 'desktop')
  if (!inTrial && cfg.desktop && (cfg.axTree || cfg.localAx)) reserveAxDock()
  if ($('launch').hidden) field.focus({ preventScroll: true })
}

function notice() {
  const desktop = $('target').value === 'desktop'
  const mode = $('mode').value
  const model = visionProfile(mode)
  selectedDisplayId = syncDisplayOptions($('display'), caps.displays, selectedDisplayId)
  const missingDisplay = desktop && selectedDisplayId === ''
  if (missingDisplay) {
    region = null
    revokeScopeConsent($('axTree'), $('askPolicy'), $('prelocate'), $('localAx'))
  }
  $('apply').disabled = $('askPolicy').disabled = missingDisplay
  const screenName = displayShortName(caps.displays, selectedDisplayId)
  const area = desktop
    ? region
      ? en
        ? `the selection on ${screenName}`
        : `${screenName}所选区域`
      : en
        ? `Full ${screenName}`
        : `整个${screenName}`
    : t('练习画布')
  const liveOnly = mode === 'qwen-live'
  if (liveOnly && !desktop) $('apply').disabled = true
  $('quickBox').hidden = !desktop || liveOnly
  $('voiceBox').hidden = !native
  $('micDeviceBox').hidden = !native
  $('voiceTriggerBox').hidden = !native
  $('voiceTriggerMode').value = voiceTriggerMode
  $('pttNote').hidden = !native || voiceTriggerMode !== 'ptt'
  if (!$('pttNote').hidden) {
    $('pttNote').textContent = t(
      '按住麦克风按钮，或聚焦麦克风按钮后按住空格键说话，松开后提交；失焦、按 Esc 或断开麦克风会立即取消且不发送残缺语句。全局快捷键仍保持切换模式。',
    )
  }
  refreshShortcuts()
  refreshSpeechPrefs()
  $('voiceNote').hidden = $('voiceBox').hidden || (caps.voice && voiceState !== 'ready')
  $('ocrBox').hidden = !desktop || mode !== 'local'
  $('displayBox').hidden = !desktop || !Array.isArray(caps.displays)
  $('regionBox').hidden = !desktop || missingDisplay
  $('fullScreen').hidden = !region
  $('regionLabel').textContent = region ? region.width + ' × ' + region.height : pick(`Full ${screenName}`, `整个${screenName}`, `Toda ${screenName}`)
  $('moveTakeoverBox').hidden = !desktop || $('guide').checked
  $('preferences').hidden = mode === 'local' || liveOnly
  $('verifyGoalBox').hidden = !native || !model?.textOnly || !caps.goalVerifier || $('guide').checked
  incrementalOptions(model, desktop)
  $('advancedMode').textContent = $('continuous').checked ? t('语音分步执行') : ''
  const dual = !$('brainBox').hidden && $('brain').value === 'dual'
  const slot = mode === 'vision' ? 'primary' : mode
  const localAxPlatformReady = !!caps.axTree?.supported && desktop
  const canLocalAx = localAxPlatformReady && !missingDisplay
  $('localAxBox').hidden = !localAxPlatformReady
  if (!canLocalAx) $('localAx').checked = false
  $('localAx').disabled = !canLocalAx
  refreshPointing()
  $('localAxNote').textContent = localAxPlatformReady ? localAxDisclosure(caps, { area }) : ''
  const axPlatformReady = !!caps.axTree?.supported && desktop && axSlotSupported(slot, model)
  const canAx = axPlatformReady && !dual && !missingDisplay
  $('axBox').hidden = !axPlatformReady
  if (!canAx) $('axTree').checked = false
  $('axTree').disabled = !canAx
  $('backgroundBrowserBox').hidden = !native || !caps.backgroundBrowser?.supported
  const axEnabled = canAx && $('axTree').checked
  if (axEnabled) {
    $('prelocate').checked = false
    $('prelocateBox').hidden = true
  }
  const axEndpoint = model
    ? ['deepseek', 'gemini', 'valen', 'anthropic', 'chat', 'codex'].includes(mode)
      ? model.endpoint
      : caps.endpoint
    : ''
  $('axNote').textContent = axPlatformReady
    ? axDisclosure(caps, { modelName: model?.model, endpoint: axEndpoint, area, dual })
    : ''
  $('askPolicyBox').hidden = !desktop || !model || $('guide').checked
  const canDualTurbo = !dual || (mode !== 'valen' && !!caps.fastDecider)
  const turboOption = $('askPolicy').querySelector('[value=turbo]')
  if (turboOption) turboOption.disabled = !canDualTurbo
  if (!canDualTurbo && $('askPolicy').value === 'turbo') $('askPolicy').value = 'auto'
  const askPolicy = !$('askPolicyBox').hidden ? $('askPolicy').value : 'always'
  const pref = askPolicyPreference()
  $('askPolicyNote').textContent = !$('askPolicyBox').hidden
    ? askPolicyNote(askPolicy, { dual, migrated: pref.migrated && askPolicy === pref.policy })
    : ''
  const parts = []
  const localPlanner = mode === 'chat' && !!model?.local
  if (dual && !$('guide').checked) parts.push(dualDisclosure(mode !== 'valen' && caps.fastDecider, localPlanner))
  if (desktop && $('continuous').checked && !$('guide').checked) parts.push(t('边说边执行，并按当前审批档位核验。'))
  if (!$('askPolicyBox').hidden) parts.push(askPolicyNote(askPolicy, { dual }))
  if (desktop && $('guide').checked) parts.push(t('只在屏幕上标注，不点击或输入。1 秒内双按 Esc 退出。'))
  else if (desktop)
    parts.push(
      $('moveTakeover').checked
        ? en
          ? 'Actual clicks briefly borrow the cursor and may switch the foreground window. Move the mouse to take over. Press Esc twice in one second to exit desktop control.'
          : '将获得鼠标及键盘控制权；实际点击会短暂借用光标并可能切换目标前台窗口。移动鼠标可接管，1 秒内双按 Esc 退出。'
        : en
          ? 'Actual clicks briefly borrow the cursor and may switch the foreground window. Moving the mouse while planning will not interrupt; click, type or press Esc anytime to take over, or press Esc twice in one second to exit.'
          : '实际点击会短暂借用光标并可能切换目标前台窗口。规划期间移动鼠标不中断任务；随时点击、按键或按 Esc 接管，1 秒内双按 Esc 退出。',
    )
  if (model) {
    const endpoint = ['deepseek', 'gemini', 'valen', 'anthropic', 'chat', 'codex'].includes(mode)
      ? model.endpoint
      : caps.endpoint
    const recipient =
      mode === 'deepseek'
        ? 'DeepSeek (' + endpoint + ')'
        : mode === 'gemini'
          ? 'Gemini (' + endpoint + ')'
          : mode === 'anthropic'
            ? 'Anthropic (' + endpoint + ')'
            : mode === 'valen'
              ? 'Valen-Decision (' + endpoint + ')'
              : mode === 'codex'
                ? pick('OpenAI (Codex CLI)', 'OpenAI（Codex CLI）', 'OpenAI (Codex CLI)')
                : model.ollamaCloud ? 'Ollama Cloud (' + endpoint + ')' : endpoint
    if (model.textOnly) {
      const data = desktop
        ? en
          ? 'text and positions from local OCR of ' + area + ' (requires Tesseract)'
          : '本机 Tesseract 从' + area + '提取的文字和位置'
        : en
          ? 'canvas controls and text'
          : '练习画布的控件与文字'
      parts.push(
        en
          ? 'Sends ' + data + ', instructions and recent actions to ' + endpoint + '. No images.'
          : '将' + data + '、指令和近期操作发给 ' + endpoint + '。不发送图片。',
      )
    } else if (localPlanner) {
      parts.push(
        en
          ? 'The local endpoint (' +
              recipient +
              ') receives screenshots of ' +
              area +
              ', locally transcribed instruction text and recent actions. Microphone audio stays local and is never uploaded. Failures never fall back to cloud services.'
          : '本机服务（' +
              recipient +
              '）接收' +
              area +
              '的截图、本机转写后的指令文字和近期操作；麦克风音频留在本机，永不外发。失败时不回退到云端。',
      )
      parts.push(t('请确认该服务在本机推理，服务本身可能转发数据。'))
      if (axEnabled) parts.push(axDisclosure(caps, { modelName: model.model, endpoint: recipient, area }))
    } else {
      parts.push(
        en
          ? 'Each step sends a screenshot of ' +
              area +
              ', locally transcribed instruction text and recent actions to ' +
              recipient +
              '. Microphone audio stays local and is never uploaded.'
          : '每轮会向 ' +
              recipient +
              ' 发送' +
              area +
              '的截图、本机转写后的指令文字和近期操作；麦克风音频留在本机，永不外发。',
      )
      if (axEnabled) parts.push(axDisclosure(caps, { modelName: model.model, endpoint: recipient, area }))
    }
    const verifier = !$('verifyGoalBox').hidden && $('verifyGoal').checked ? caps.goalVerifier : null
    if (verifier)
      parts.push(
        en
          ? 'When model verification is needed, ' + verifier.name + ' (' + verifier.endpoint + ') receives your goal and current ' +
            (desktop ? 'OCR text' : 'canvas state') + ' to check completion.'
          : '需要模型核验时，会将任务目标和当前' + (desktop ? 'OCR 文字' : '画布状态') +
            '发给 ' + verifier.name + '（' + verifier.endpoint + '）核对是否完成。',
      )
    if (endpoint?.startsWith('http:') || verifier?.endpoint.startsWith('http:'))
      parts.push(
        en
          ? 'Unencrypted HTTP. Only test non-sensitive data on a trusted network.'
          : '当前使用明文 HTTP，仅在可信网络测试非敏感内容。',
      )
  } else if (liveOnly) {
    parts.push(pick(
      'Choose Desktop and apply, then connect Qwen in Live and enable screen sharing separately. Desktop input requires approval.',
      '请选择桌面并应用，再在 Live 中连接千问，单独开启画面共享。桌面输入需要审批。',
      'Selecciona Escritorio y aplica los cambios. Conecta Qwen en Live y activa la pantalla compartida por separado. Cada acción requiere aprobación.',
    ))
  } else if (desktop) {
    parts.push(
      en
        ? 'Local mode works offline. Coordinates run from 0 to 1000. Try “mark 500,500 Center”.'
        : '本地模式不连接模型。坐标范围为 0 到 1000，例如“圈出 500,500 中心”。',
    )
  } else {
    parts.push(
      en
        ? 'Try “Use forest then change title to The Summit”. Local mode works offline.'
        : '可试试“换成松林，然后把标题改成 远山”。本地模式不连接模型。',
    )
  }
  if (mode === 'valen')
    parts.push(
      en
        ? 'No API key required on the default endpoint. Deletions, payments and credential fields always require approval.'
        : '默认免费接口无需 API 密钥。删除、付款或凭据等高风险操作始终需要确认。',
    )
  if (mode === 'codex')
    parts.push(
      en
        ? 'Uses your signed-in Codex account through an isolated read-only local Codex CLI session with no API key required on verified versions.'
        : '通过隔离只读的本机 Codex CLI 使用已登录 Codex 账号，在已验证版本下免填 API 密钥。',
    )
  if (mode === 'deepseek' || mode === 'gemini' || mode === 'anthropic' || (mode === 'chat' && !model?.local))
    parts.push(t('可能产生 API 费用。连接失败时不会切换到其他服务。'))
  if (mode === 'chat' && model?.local)
    parts.push(
      en
        ? 'Runs against your local server with no API key required.'
        : '连接本机本地模型服务，无需 API 密钥。',
    )
  if (!$('ocrBox').hidden && $('localOcr').checked)
    parts.push(
      en
        ? 'Tesseract reads a local screen capture to find one exact text match. Try “circle Save note”.'
        : '用 Tesseract 在本机截屏，按文字精确匹配唯一控件。例如“圈出 Save note”。',
    )
  if (model && desktop && $('quick').checked)
    parts.push(
      en
        ? 'Exact shortcuts such as “scroll down” run locally without a model call.'
        : '“向下滚动”等明确快捷指令由本机执行，不调用模型。',
    )
  if (desktop && region)
    parts.push(
      en
        ? 'Pointer targets stay in the selection. Keyboard input still goes to the focused window.'
        : '仅在选区内定位指针。键盘输入仍由焦点窗口接收。',
    )
  if (!$('backgroundBrowserBox').hidden && $('backgroundBrowser').checked)
    parts.push(pick(
      'Approve each background search before it connects. Try “Background search example.com for release notes”.',
      '每次后台检索都会先询问你。示例：“后台搜索 example.com 版本说明”。',
      'Aprueba cada búsqueda en segundo plano antes de conectarte. Prueba “Background search example.com for notas de versión”.',
    ))
  $('notice').textContent = missingDisplay
    ? pick('Select a display to continue.', '请重新选择要共享的屏幕。', 'Selecciona una pantalla para continuar.')
    : parts.join(' ')
  $('apply').textContent =
    model && !model.textOnly
      ? desktop
        ? en
          ? 'Allow screenshots & control'
          : '允许截图并控制'
        : en
          ? 'Allow canvas screenshots'
          : '允许画布截图'
      : t(desktop ? '开启桌面控制' : mode === 'local' ? '应用' : '同意并启用')
  if (desktop && mode === 'local' && $('guide').checked) $('apply').textContent = t('启用桌面标注')
}

function panelReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
function settlePanelMotion(el, reopen = false) {
  if (!el) return
  const wasLeaving = el.classList.contains('sd-leaving')
  el.classList.remove('sd-leaving')
  if (typeof el.getAnimations !== 'function') return
  for (const animation of el.getAnimations()) {
    try {
      animation.cancel()
    } catch {}
  }
  if (wasLeaving && reopen && !panelReducedMotion() && typeof el.animate === 'function') {
    el.animate(
      [
        { opacity: 0, translate: '0 10px', scale: '0.975' },
        { opacity: 1, translate: '0 0', scale: '1' },
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }
}
function hidePanelWithMotion(el) {
  if (!el || el.hidden) return
  if (panelReducedMotion() || typeof el.animate !== 'function') {
    el.hidden = true
    return
  }
  if (el.classList.contains('sd-leaving')) return
  el.classList.add('sd-leaving')
  const animation = el.animate(
    [
      { opacity: 1, translate: '0 0', scale: '1' },
      { opacity: 0, translate: '0 8px', scale: '0.98' },
    ],
    { duration: 150, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' },
  )
  animation.onfinish = () => {
    if (el.classList.contains('sd-leaving')) {
      el.hidden = true
      el.classList.remove('sd-leaving')
    }
    try {
      animation.cancel()
    } catch {}
  }
  animation.oncancel = () => el.classList.remove('sd-leaving')
}

function showSettings(desktop = cfg.desktop) {
  launch?.stopCheck()
  if (workflowsOpen) closeWorkflowsPanel()
  if (settingsOpen) return closeSettings()
  if (pttController.isActive()) void pttController.cancel('open-settings')
  settingsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  call('pause')
  if (micOn || $('mic').disabled) call('mic', false)
  clearVoiceHints()
  clearAxDockReservation()
  settingsOpen = true
  $('launch').inert = true
  $('advanced').open = $('launch').hidden && !cfg.desktop
  settlePanelMotion($('settings'), true)
  $('settings').hidden = false
  $('target').value = desktop ? 'desktop' : 'lab'
  region = cfg.region ?? null
  selectedDisplayId = cfg.displayId ?? region?.displayId ?? null
  $('moveTakeover').checked = desktop === cfg.desktop ? cfg.moveTakeover === true : preferredMoveTakeover()
  $('mode').value = modeChoice(cfg)
  const profile = visionProfile($('mode').value)
  const vision = !!profile && !profile.textOnly
  $('brain').value = vision ? cfg.brain || 'single' : preferredBrain()
  $('speed').value = cfg.speed
  $('actionSpeed').value = ['deliberate', 'balanced', 'fast'].includes(cfg.actionSpeed)
    ? cfg.actionSpeed
    : ({ slow: 'deliberate', normal: 'balanced', fast: 'fast' }[cfg.speed] || 'balanced')
  $('instructions').value = cfg.instructions ?? ''
  if ($('privateApps')) $('privateApps').value = Array.isArray(cfg.privateApps) ? cfg.privateApps.join('\n') : ''
  $('guide').checked = cfg.guide
  $('localOcr').checked = !!cfg.localOcr
  $('quick').checked = cfg.quick !== false
  $('modelHelp').hidden = !native || cfg.desktop
  if ($('reopenLaunchBox')) $('reopenLaunchBox').hidden = !native
  if ($('memoryBox')) $('memoryBox').hidden = !native
  if (native) void loadMemory()
  $('settings').scrollTop = 0
  const glassTheme = $('glassTheme')
  if (glassTheme) glassTheme.checked = liquidGlass.enabled()
  settingsThemeSnapshot = liquidGlass.enabled()
  const sameDesktop = desktop === cfg.desktop
  const currentPolicy =
    sameDesktop && cfg.askPolicy
      ? cfg.askPolicy
      : sameDesktop && cfg.turbo === true
        ? 'turbo'
        : preferredAskPolicy()
  $('askPolicy').value = currentPolicy
  $('verifyGoal').checked = cfg.verifyGoal === true
  $('incremental').checked = cfg.incremental === true && (vision || desktop === cfg.desktop)
  $('continuous').checked = cfg.continuous === true && vision
  $('localAx').checked = cfg.localAx === true && desktop === cfg.desktop
  $('pointAndSpeak').checked = !cfg.localAx || cfg.guide || cfg.pointAndSpeak !== false
  $('axTree').checked = cfg.axTree === true && desktop === cfg.desktop
  $('backgroundBrowser').checked = cfg.backgroundBrowser === true
  notice()
  const initialFocus = $('closeSettings') || $('settings')
  initialFocus.focus({ preventScroll: true })
  if (caps.platform === 'darwin') launch?.permissions()
  refreshMicDevices()
}
function closeSettings(restoreFocus = false) {
  if (native && $('localGuide')?.dataset.busy) void call('cancelLocalGuide')
  settingsOpen = false
  settingsThemeSnapshot = null
  setRecordingSlot(null)
  shortcutErrorText = ''
  $('launch').inert = false
  resetProbe()
  $('modelHelp').open = false
  $('liveBox').open = false
  resetQwenForm()
  $('apiKey').value = ''
  $('providerKeyDetect').hidden = true
  $('providerKeyDetect').replaceChildren()
  $('connectionError').hidden = true
  hidePanelWithMotion($('settings'))
  if (cfg.desktop && (cfg.axTree || cfg.localAx)) reserveAxDock()
  if (restoreFocus && settingsReturnFocus && !settingsReturnFocus.hidden && document.contains(settingsReturnFocus)) {
    settingsReturnFocus.focus({ preventScroll: true })
  }
  settingsReturnFocus = null
}
function cancelSettings() {
  if (settingsThemeSnapshot !== null && $('glassTheme') && $('glassTheme').checked !== settingsThemeSnapshot) {
    $('glassTheme').checked = settingsThemeSnapshot
    liquidGlass.setEnabled(settingsThemeSnapshot)
  }
  closeSettings(true)
}
function clearWorkflowMessages() {
  $('wfError').hidden = true
  $('wfError').textContent = ''
  $('wfNotice').hidden = true
  $('wfNotice').textContent = ''
}

function showWorkflowError(err) {
  $('wfNotice').hidden = true
  $('wfError').textContent = t(err?.message || String(err))
  $('wfError').hidden = false
}

function showWorkflowNotice(msg) {
  $('wfError').hidden = true
  $('wfNotice').textContent = t(msg)
  $('wfNotice').hidden = false
}

function setWorkflowView(view) {
  $('wfListView').hidden = view !== 'list'
  $('wfEditorView').hidden = view !== 'editor'
  $('wfParamView').hidden = view !== 'params'
  $('wfJsonView').hidden = view !== 'json'
}

function renderWorkflowList() {
  const listEl = $('wfList')
  listEl.replaceChildren()
  $('wfEmpty').hidden = workflows.length > 0
  $('wfExportAll').disabled = workflows.length === 0
  $('wfNewFromLast').disabled = !canSaveLastWorkflow
  for (const wf of workflows) {
    const card = document.createElement('div')
    card.className = 'wfCard'
    card.dataset.workflowId = wf.id
    const head = document.createElement('div')
    head.className = 'wfCardHead'
    const title = document.createElement('strong')
    title.textContent = wf.name
    head.append(title)
    const meta = document.createElement('div')
    meta.className = 'wfMeta'
    const stepChip = document.createElement('span')
    stepChip.className = 'wfChip'
    const count = wf.steps.length
    stepChip.textContent = pick(`${count} step${count === 1 ? '' : 's'}`, `${count} 步`, `${count} paso${count === 1 ? '' : 's'}`)
    meta.append(stepChip)
    for (const p of wf.params || []) {
      const chip = document.createElement('span')
      chip.className = 'wfChip'
      chip.textContent = `{{${p.name}}}`
      meta.append(chip)
    }
    const actions = document.createElement('div')
    actions.className = 'wfCardActions'
    const runBtn = document.createElement('button')
    runBtn.type = 'button'
    runBtn.className = 'solid'
    runBtn.dataset.wfAction = 'run'
    runBtn.textContent = t('运行')
    runBtn.onclick = async () => {
      clearWorkflowMessages()
      const needsDesktopLayout = native && cfg.desktop && workflowsOpen
      if (needsDesktopLayout) {
        closeWorkflowsPanel()
        await syncDesktopLayout()
      }
      try {
        const res = await call('workflowRun', { id: wf.id, source: 'ui' })
        if (res?.status === 'started' && workflowsOpen) closeWorkflowsPanel()
      } catch (e) {
        if (needsDesktopLayout && !workflowsOpen) {
          workflowsOpen = true
          settlePanelMotion($('workflowsPanel'), true)
          $('workflowsPanel').hidden = false
          setWorkflowView('list')
        }
        showWorkflowError(e)
      }
    }
    const editBtn = document.createElement('button')
    editBtn.type = 'button'
    editBtn.className = 'outline'
    editBtn.dataset.wfAction = 'edit'
    editBtn.textContent = t('编辑')
    editBtn.onclick = () => openWorkflowEditor({ workflow: structuredClone(wf), warnings: [] }, true)
    const exportBtn = document.createElement('button')
    exportBtn.type = 'button'
    exportBtn.className = 'outline'
    exportBtn.dataset.wfAction = 'export'
    exportBtn.textContent = t('导出')
    exportBtn.onclick = async () => {
      clearWorkflowMessages()
      try {
        const json = await call('workflowExport', [wf.id])
        openWorkflowJsonView('export', json)
      } catch (e) {
        showWorkflowError(e)
      }
    }
    const delBtn = document.createElement('button')
    delBtn.type = 'button'
    delBtn.dataset.wfAction = 'delete'
    delBtn.textContent = t('删除')
    delBtn.onclick = async () => {
      clearWorkflowMessages()
      try {
        const res = await call('workflowDelete', wf.id)
        if (Array.isArray(res?.workflows)) workflows = res.workflows
        renderWorkflowList()
      } catch (e) {
        showWorkflowError(e)
      }
    }
    actions.append(runBtn, editBtn, exportBtn, delBtn)
    card.append(head, meta, actions)
    listEl.append(card)
  }
}

function renderEditorParamsAndSteps() {
  if (!editingWorkflow) return
  const paramsList = $('wfParamsList')
  paramsList.replaceChildren()
  if (!editingWorkflow.params?.length) {
    const p = document.createElement('p')
    p.className = 'wfMuted'
    p.textContent = t('无参数')
    paramsList.append(p)
  } else {
    editingWorkflow.params.forEach((param, idx) => {
      const row = document.createElement('div')
      row.className = 'wfParamRow'
      const label = document.createElement('strong')
      label.textContent = `{{${param.name}}}`
      const defInput = document.createElement('input')
      defInput.type = 'text'
      defInput.value = param.defaultValue || ''
      defInput.placeholder = t('默认值可选')
      defInput.dataset.paramDefault = param.name
      defInput.oninput = () => {
        editingWorkflow.params[idx].defaultValue = defInput.value
      }
      row.append(label, defInput)
      paramsList.append(row)
    })
  }
  const stepsList = $('wfStepsList')
  stepsList.replaceChildren()
  editingWorkflow.steps.forEach((step, idx) => {
    const row = document.createElement('div')
    row.className = 'wfStepRow'
    const head = document.createElement('div')
    head.className = 'wfStepHead'
    const title = document.createElement('span')
    const posText = step.relativePos ? ` (${step.relativePos.x}, ${step.relativePos.y})` : ''
    title.textContent = `${idx + 1}. ${step.name}${step.role ? ' · ' + step.role : ''}${posText}`
    const delBtn = document.createElement('button')
    delBtn.type = 'button'
    delBtn.textContent = t('移除步骤')
    delBtn.disabled = editingWorkflow.steps.length <= 1
    delBtn.onclick = () => {
      editingWorkflow.steps.splice(idx, 1)
      renderEditorParamsAndSteps()
    }
    head.append(title, delBtn)
    const grid = document.createElement('div')
    grid.className = 'wfStepGrid'
    const addInput = (fieldKey, placeholder) => {
      const inp = document.createElement('input')
      inp.type = 'text'
      inp.value = step[fieldKey] ?? ''
      inp.placeholder = t(placeholder)
      inp.dataset.stepField = fieldKey
      inp.oninput = () => {
        if (inp.value) step[fieldKey] = inp.value
        else delete step[fieldKey]
      }
      grid.append(inp)
    }
    addInput('target', '目标控件')
    addInput('context', '父面板上下文')
    addInput('expectedEffect', '预期效果')
    if (step.name === 'type') addInput('text', '输入文本')
    if (step.name === 'scroll') {
      const distance = document.createElement('input')
      distance.type = 'number'
      distance.min = '-1200'
      distance.max = '1200'
      distance.placeholder = pick('Down +300 / up -300', '下滚 300 / 上滚 -300', 'Abajo 300 / arriba -300')
      distance.value = step.dy ?? ''
      distance.oninput = () => { step.dy = distance.valueAsNumber }
      grid.append(distance)
    }
    row.append(head, grid)
    stepsList.append(row)
  })
}

function openWorkflowEditor(draftResult, isEdit = false) {
  if (!draftResult?.workflow) return
  if (settingsOpen) closeSettings()
  workflowsOpen = true
  settlePanelMotion($('workflowsPanel'), true)
  $('workflowsPanel').hidden = false
  clearWorkflowMessages()
  editingWorkflow = structuredClone(draftResult.workflow)
  $('wfEditorTitle').textContent = t(isEdit ? '编辑工作流' : '保存工作流预览')
  const warnText = Array.isArray(draftResult.warnings) ? draftResult.warnings.join(' ') : ''
  $('wfEditorWarning').hidden = !warnText
  $('wfEditorWarning').textContent = warnText
  $('wfName').value = !isEdit && editingWorkflow.name === '新工作流' ? pick('New workflow', '新工作流', 'Nuevo flujo de trabajo') : editingWorkflow.name || ''
  $('wfDesc').value = editingWorkflow.description || ''
  renderEditorParamsAndSteps()
  setWorkflowView('editor')
  $('wfName').focus()
}

function openWorkflowParamPrompt(req) {
  if (!req?.workflow) return
  pendingWorkflowParamReq = {
    workflow: req.workflow,
    missing: req.missing || [],
    providedParams: { ...(req.providedParams || {}) },
    voice: req.voice === true,
    source: req.source || 'ui',
  }
  if (settingsOpen) closeSettings()
  workflowsOpen = true
  settlePanelMotion($('workflowsPanel'), true)
  $('workflowsPanel').hidden = false
  clearWorkflowMessages()
  $('wfParamTitle').textContent = `${t('填写工作流参数')} · ${req.workflow.name}`
  $('wfParamSource').textContent = t(
    req.voice
      ? '来自语音口令触发（将保留语音与工作流安全审批）'
      : '来自工作流面板或文本指令触发（将保留工作流安全审批）',
  )
  const fields = $('wfParamFields')
  fields.replaceChildren()
  for (const param of pendingWorkflowParamReq.missing) {
    const label = document.createElement('label')
    label.className = 'wfField'
    label.textContent = `${param.label || param.name} ({{${param.name}}})`
    const input = document.createElement('input')
    input.type = 'text'
    input.required = true
    input.maxLength = 500
    input.autocomplete = 'off'
    input.dataset.wfParam = param.name
    input.value = pendingWorkflowParamReq.providedParams[param.name] || ''
    label.append(input)
    fields.append(label)
  }
  setWorkflowView('params')
  fields.querySelector('input')?.focus()
}

function openWorkflowJsonView(mode, initialJson = '') {
  if (settingsOpen) closeSettings()
  workflowsOpen = true
  settlePanelMotion($('workflowsPanel'), true)
  $('workflowsPanel').hidden = false
  clearWorkflowMessages()
  $('wfJsonArea').value = initialJson
  $('wfJsonArea').readOnly = mode === 'export'
  $('wfJsonCopy').hidden = mode !== 'export'
  $('wfJsonImportSubmit').hidden = mode !== 'import'
  setWorkflowView('json')
  $('wfJsonArea').focus()
}

async function openWorkflowsPanel(view = 'list') {
  $('wfTeach').hidden = !native || !cfg.desktop || !cfg.localAx
  $('wfTeach').textContent = pick('Record demo', '录制示范', 'Grabar demostración')
  if (settingsOpen) closeSettings()
  workflowsOpen = true
  settlePanelMotion($('workflowsPanel'), true)
  $('workflowsPanel').hidden = false
  clearWorkflowMessages()
  try {
    const list = await call('workflowList')
    if (Array.isArray(list)) workflows = list
  } catch (e) {
    showWorkflowError(e)
  }
  renderWorkflowList()
  setWorkflowView(view)
}

function closeWorkflowsPanel(restoreFocus = false) {
  workflowsOpen = false
  editingWorkflow = null
  if (pendingWorkflowParamReq) {
    pendingWorkflowParamReq = null
    call('workflowCancelPending').catch(() => {})
  }
  clearWorkflowMessages()
  $('wfParamFields').replaceChildren()
  $('wfJsonArea').value = ''
  hidePanelWithMotion($('workflowsPanel'))
  if (restoreFocus) field.focus({ preventScroll: true })
}

function revisionText(value) {
  const prefix = revisionPrefix.trim()
  const text = value.trim()
  return text.startsWith(prefix) ? text.slice(prefix.length).trim() : text
}

async function continueLive(turn, revision) {
  const current = pausedLiveTurn()
  if (!current || !turn || turn.sessionId !== current.sessionId || turn.turnId !== current.turnId ||
      spokenLiveChoice() || liveState.paused.uncertain || liveChoicePending) return
  const { sessionId, turnId } = turn
  liveChoicePending = true
  refresh()
  try {
    await call('liveContinue', revision ? { sessionId, turnId, revision } : { sessionId, turnId })
  } catch (error) {
    report(error)
  } finally {
    liveChoicePending = false
    refresh()
  }
}

async function submit(value) {
  if (!value.trim()) return
  const selected = native && value.trim().match(/^\/(ask|rewrite)\b(.*)$/i)
  if (selected) {
    field.value = ''
    return call('selection', { rewrite: selected[1].toLowerCase() === 'rewrite', instruction: selected[2].trim() }).catch(report)
  }
  if (native && /^\s*\/dictate\b/i.test(value)) {
    field.value = ''
    try {
      const option = value.trim().slice(8).trim()
      const key = 'skydive.dictation.words'
      if (option === 'off') {
        await call('dictation', null)
        return render({phase:'idle',text:pick('Dictation off','听写已关闭','Dictado desactivado')})
      }
      if (option === 'clear') {
        localStorage.removeItem(key)
        await call('dictation', 'clear')
        return render({ phase: 'idle', text: pick('Dictionary cleared', '听写词典已清空', 'Diccionario borrado') })
      }
      const entries = new Map(JSON.parse(localStorage.getItem(key) || '[]'))
      if (option !== 'on') {
        const split = option.indexOf('=')
        if (split < 1 || !option.slice(split + 1).trim()) throw Error('/dictate on | off | clear | open sky dive = SIDiver')
        entries.set(option.slice(0, split).trim().toLowerCase(), option.slice(split + 1).trim())
      }
      await call('dictation', [...entries])
      localStorage.setItem(key, JSON.stringify([...entries]))
      render({phase:'idle',text:pick('Dictation','听写','Dictado') + ' · Control + Option + V · ' + entries.size})
    } catch (error) { report(error) }
    return
  }
  if (native && /^\s*\/handoff\b/i.test(value)) {
    field.value = ''
    return openWindowPreview(call, true).catch(report)
  }
  if (native && /^\s*\/window\b/i.test(value)) {
    field.value = ''
    return openWindowPreview(call).catch(report)
  }
  if (liveRevision) {
    const revision = revisionText(value)
    if (value === field.value && revision) await continueLive(liveRevision, revision)
    return
  }
  if (cfg.mode === 'qwen-live' && !liveState.ready) {
    $('panelLive').click()
    return
  }
  retryHint = ''
  field.value = ''
  const shrunk = native && cfg.desktop && (settingsOpen || workflowsOpen)
  closeSettings()
  if (workflowsOpen) closeWorkflowsPanel()
  refresh()
  if (shrunk) await syncDesktopLayout()
  const toLive = liveState.ready && liveState.provider === 'qwen' && liveState.inputMode !== 'microphone'
  call(toLive ? 'liveSubmit' : 'submit', value).catch(report)
}

function clearVoiceHints() {
  if (compactVoice) {
    compactVoice = false
    $('dock').style.minHeight = axReservedHeight ? axReservedHeight + 'px' : ''
  }
  $('voiceStage').hidden = true
  $('voiceStage').textContent = ''
  ink($('ink'), { name: 'clearPreview' })
}

function acceptsVoiceHints() {
  return micOn && cfg.incremental === true && !settingsOpen && phase !== 'review' && !studio.active
}

function endListening({ keepRetryHint = false } = {}) {
  endMic('local-mic')
  micOn = false
  voiceReady = false
  if (!keepRetryHint) retryHint = ''
  clearVoiceHints()
  $('mic').disabled = false
  refresh()
}

async function refreshMicDevices() {
  if (!native) return
  const run = ++micListRun
  const devices = await listMicrophones()
  if (run !== micListRun) return
  const select = $('micDevice')
  const liveSelect = $('liveMicDevice')
  for (const target of [select, liveSelect]) {
    if (!target) continue
    const options = [new Option(t('系统默认'), '')]
    devices.forEach((device, index) => {
      options.push(new Option(device.label || `${t('麦克风')} ${index + 1}`, device.deviceId))
    })
    target.replaceChildren(...options)
    target.value = micDeviceId && devices.some((d) => d.deviceId === micDeviceId) ? micDeviceId : ''
  }
}

function openSpeechSetup() {
  if (!settingsOpen) showSettings()
  showSettingsTab('model', !$('downloadVoice').hidden ? 'downloadVoice' : null)
}

const pttController = createPttController({
  async onStart(pttId) {
    if (settingsOpen || !$('launch').hidden || !native || studio.active || globalPttState !== 'idle') return false
    if (!caps.voice) {
      if (studio.active) studio.close()
      openSpeechSetup()
      return false
    }
    voiceReady = false
    retryHint = ''
    try {
      const rate = await call('mic', { ptt: true, pttId })
      if (pttController.activeId() !== pttId) return false
      if (!rate || settingsOpen || studio.active) {
        await call('mic', { action: 'cancel', pttId, reason: 'start-aborted' }).catch(() => {})
        return false
      }
      const opened = await openMic(rate, {
        deviceId: micDeviceId,
        onFallback() {
          micDeviceId = ''
          saveMicDeviceId('')
          $('micDevice').value = ''
        },
        onEnded() {
          void pttController.cancel('device-ended')
        },
      })
      if (pttController.activeId() !== pttId) return false
      if (!opened || settingsOpen || studio.active) {
        endMic()
        await call('mic', { action: 'cancel', pttId, reason: 'open-aborted' }).catch(() => {})
        return false
      }
      micOn = true
      refreshMicDevices()
      refresh()
      return true
    } catch (e) {
      if (pttController.activeId() !== pttId) return false
      endMic()
      await call('mic', { action: 'cancel', pttId, reason: 'start-error' }).catch(() => {})
      const message = e.name === 'NotAllowedError' ? '请允许使用麦克风并重试' : e.message
      if (studio.active) studio.status(t(message))
      else report(message)
      return false
    }
  },
  async onCommit(pttId) {
    endMic()
    try {
      await call('mic', { action: 'commit', pttId })
    } catch (e) {
      report(e)
    } finally {
      if (pttController.activeId() === pttId) endListening({ keepRetryHint: true })
    }
  },
  async onCancel(reason, pttId) {
    endListening()
    if (native) {
      await call('mic', { action: 'cancel', pttId, reason }).catch(() => {})
    }
  },
  onStateChange({ state }) {
    pttState = state
    refresh()
  },
})

async function listen() {
  if (settingsOpen || (!cfg.desktop && !$('launch').hidden) || $('mic').disabled || globalPttState !== 'idle') return
  if (!native) return report('浏览器练习页只接收文字。桌面版支持本地中英语音输入。')
  if (micOn) return call('mic', false)
  if (!caps.voice) {
    if (studio.active) studio.close()
    return openSpeechSetup()
  }
  $('mic').disabled = true
  $('home').disabled = true
  try {
    const inStudio = studio.active
    voiceReady = false
    if (!liveState.ready) liveCaptionText = ''
    const rate = await call('mic', inStudio ? 'studio' : true)
    if (settingsOpen || studio.active !== inStudio) return call('mic', false)
    if (
      rate &&
      (await openMic(rate, {
        deviceId: micDeviceId,
        onFallback() {
          micDeviceId = ''
          saveMicDeviceId('')
          $('micDevice').value = ''
        },
      }))
    ) {
      if (settingsOpen || studio.active !== inStudio) {
        endMic()
        return call('mic', false)
      }
      micOn = true
      refreshMicDevices()
      if (inStudio) studio.status(t(voiceReady ? '正在聆听…' : '正在准备语音…'))
      refresh()
    }
  } catch (e) {
    await call('mic', false)
    const message = e.name === 'NotAllowedError' ? '请允许使用麦克风并重试' : e.message
    if (studio.active) studio.status(t(message))
    else report(message)
  } finally {
    $('mic').disabled = false
    refresh()
  }
}

async function reply({ id, op, value }) {
  try {
    let result
    if (op === 'bounds') {
      if (value?.hideInk) {
        $('ink').style.visibility = 'hidden'
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
      result = bounds()
    }
    else if (op === 'selectionPaint') {
      await syncDesktopLayout()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      result = document.visibilityState === 'visible' && $('selectionAnswer').offsetHeight > 0
    }
    else if (op === 'controls') result = canvasControls()
    else if (op === 'stopLiveAudio') result = liveAudio.stopPlayback(value)
    else if (op === 'perform') {
      acting = new AbortController()
      await perform(value.action, value, acting.signal)
    }
    native.reply(id, result)
  } catch (e) {
    native.reply(id, { error: e.message })
  }
}

function event(op, data) {
  switch (op) {
    case 'state':
      render(data)
      break
    case 'windowState':
      syncWindowState(data)
      break
    case 'selectionPreview': {
      $('selectionPreview').hidden = !data
      $('selectionOriginal').textContent = data?.original || ''
      $('selectionAnswer').textContent = data?.answer || ''
      $('selectionHelp').textContent = !data ? '' : data.model
        ? pick('Send selected text to ', '发送选中文本给 ', 'Enviar selección a ') + data.model + ' · Control + Option + S'
        : data.rewrite ? pick('Replace selection', '确认替换选区', 'Reemplazar selección') + ' · Control + Option + R'
          : data.answer ? pick('Answer', '回答', 'Respuesta') : '…'
      $('selectionClose').onclick = () => call('selection', null).catch(report)
      void syncDesktopLayout()
      break
    }
    case 'windowClosed':
      document.querySelector('#windowPreview')?.close()
      break
    case 'demonstration': {
      const finish = $('wfFinish')
      finish.hidden = !data
      if (data) {
        const status = data.ready ? '✓' : '…'
        finish.textContent = status + ' ' + pick('Recording · Finish', '录制中 · 完成', 'Grabando · Finalizar') + ' ' + data.count
        finish.title = pick('Hover until ✓ then click. Esc discards.', '悬停至 ✓ 再点击，Esc 放弃', 'Espera ✓ y haz clic. Esc cancela.')
      }
      break
    }
    case 'configured':
      configure(data)
      break
    case 'privateApps':
      if ($('privateApps')) $('privateApps').value = Array.isArray(data) ? data.join('\n') : ''
      break
    case 'error':
      if (studio.active) studio.status(t(data))
      else {
        report(data)
        if (!$('launch').hidden) {
          $('launchError').textContent = t(data)
          $('launchError').hidden = false
          $('launchError').scrollIntoView({ block: 'nearest' })
        }
      }
      break
    case 'request':
      reply(data)
      break
    case 'cancel':
      clearVoiceHints()
      acting?.abort()
      cancelLab()
      break
    case 'endMic':
      activeGlobalPttId = null
      launch?.stopCheck()
      endListening({ keepRetryHint: pttState === 'committing' || globalPttState === 'committing' })
      break
    case 'globalPttStart': {
      const pttId = data?.pttId
      const sampleRate = data?.sampleRate
      if (!native || !pttId || !sampleRate) break
      if (settingsOpen || studio.active || (!cfg.desktop && !$('launch').hidden)) {
        void call('globalPttEvent', { action: 'cancel', pttId, reason: 'screen-unavailable' }).catch(() => {})
        break
      }
      if (pttController.isActive()) void pttController.cancel('global-ptt')
      activeGlobalPttId = pttId
      voiceReady = false
      retryHint = ''
      openMic(sampleRate, {
        deviceId: micDeviceId,
        onFallback() {
          micDeviceId = ''
          saveMicDeviceId('')
          $('micDevice').value = ''
        },
        onEnded() {
          if (activeGlobalPttId === pttId) {
            void call('globalPttEvent', { action: 'mic-lost', pttId, reason: 'mic-lost' }).catch(() => {})
          }
        },
      })
        .then((opened) => {
          if (activeGlobalPttId !== pttId) return
          if (!opened) {
            void call('globalPttEvent', { action: 'mic-error', pttId, reason: 'mic-open-failed' }).catch(() => {})
            return
          }
          micOn = true
          refreshMicDevices()
          refresh()
        })
        .catch((e) => {
          if (activeGlobalPttId !== pttId) return
          activeGlobalPttId = null
          endMic()
          const reason = e?.name === 'NotAllowedError' ? 'mic-permission-denied' : 'mic-error'
          void call('globalPttEvent', { action: 'mic-error', pttId, reason }).catch(() => {})
          report(e?.name === 'NotAllowedError' ? '请允许使用麦克风并重试' : e?.message || '麦克风打开失败')
        })
      break
    }
    case 'globalPttState': {
      globalPttState = data?.state || 'idle'
      if (globalPttState === 'committing') {
        activeGlobalPttId = null
        endMic()
      } else if (globalPttState === 'idle') {
        activeGlobalPttId = null
        endListening({ keepRetryHint: data?.reason === 'committed' })
      }
      refresh()
      break
    }
    case 'globalPttBlocked': {
      const blockedMessages = {
        'voice-pack-missing': '未安装离线语音包，请先在设置中下载中英语音包（文字输入不受影响）',
        'realtime-active': '实时语音通话进行中，已暂停全局按住说话以避免双重收音',
        'wayland-no-key-state': 'Wayland 会话不支持全局松键检测，已自动降级为面板内按住说话或快捷键点按切换',
        'screen-locked': '屏幕已锁定，已取消全局语音输入',
        'key-state-error': '系统键态读取异常，已安全停止全局收音',
        'capture-blocked': '应用已暂停，请先唤出窗口后再使用语音',
      }
      const message = blockedMessages[data?.reason]
      if (message) report(message)
      break
    }
    case 'shortcutsUpdated':
      syncShortcutsPayload(data)
      break
    case 'powerSuspend':
      launch?.stopCheck()
      if (pttController.isActive()) void pttController.cancel('power-suspend')
      globalPttState = 'idle'
      activeGlobalPttId = null
      endListening()
      break
    case 'trayStatus':
      caps.tray = data
      refreshTray()
      launch?.refresh(caps)
      break
    case 'voiceProgress':
      if (voiceState === 'loading') {
        voiceProgress = data
        showVoiceProgress()
      }
      break
    case 'codexProgress':
      launch?.codexProgress(data)
      onSettingsCodexProgress?.(data)
      break
    case 'voiceReady':
      voiceReady = true
      if (studio.active && micOn) studio.status(t('正在聆听…'))
      refresh()
      break
    case 'voiceTest':
      launch?.phraseTranscript(data)
      break
    case 'studioTranscript':
      if (studio.active && micOn) {
        if (data.final) studio.submit(data.text)
        else studio.status(data.text)
      }
      break
    case 'transcript':
      if (data.final) clearVoiceHints()
      if (micOn || data.ptt) {
        retryHint = data.final && data.hint && data.text ? t(data.text) : ''
        if (data.text) {
          // Show the recognized words in the same voice island used by Live,
          // including partial results while the user is still speaking.
          liveCaptionText = String(data.text).replace(/\s+/g, ' ').trim().slice(0, 180)
          refreshVoiceIsland()
        }
        if (data.final) refresh()
        else field.placeholder = data.text
      }
      break
    case 'voiceStage': {
      if (compactVoice && !['following', 'revising', 'checking'].includes(data)) {
        $('voiceStage').textContent = t('正在规划…')
        break
      }
      const stage = {
        preparing: '正在定位…',
        located: '已找到目标',
        planning: '正在规划…',
        following: '等待后半句',
        revising: '已更新指令',
        checking: '核对结果',
      }[data]
      $('voiceStage').hidden = !acceptsVoiceHints() || !!field.value || !stage
      $('voiceStage').textContent = t(stage) || ''
      break
    }
    case 'walkthroughMark': {
      if (!cfg.desktop && data && ['mark', 'arrow', 'draw', 'clear'].includes(data.name)) {
        $('ink').style.visibility = ''
        ink($('ink'), data)
      }
      break
    }
    case 'restoreInk': {
      $('ink').style.visibility = ''
      break
    }
    case 'voicePreview': {
      const layer = $('ink')
      if (data?.name === 'clearPreview') ink(layer, data)
      else if (!cfg.desktop && acceptsVoiceHints() && data?.name === 'mark' && data.preview === true) {
        ink(layer, { name: 'clearPreview' })
        // ink evicts the oldest annotation at capacity. A preview must never do that.
        if (layer.childElementCount < 32) ink(layer, data)
      }
      break
    }
    case 'voiceToggle':
      // A tray reveal can request listening automatically. It never authorizes desktop control.
      if (!$('macBar').hidden) {
        if (!data?.fromTray && !settingsOpen) $('macSpeak').click()
        return
      }
      if (!$('macIntro').hidden || !$('macTools').hidden) return
      if (globalPttState === 'starting' || globalPttState === 'holding') {
        void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'voice-hotkey' }).catch(() => {})
        break
      }
      if (pttController.isActive()) return pttController.cancel('voice-hotkey')
      if (data?.fromTray && !$('launch').hidden && !cfg.desktop && !settingsOpen) $('launchPractice').click()
      if (native && $('launch').hidden && !$('mic').disabled) {
        if (settingsOpen) closeSettings()
        listen()
      }
      break
    case 'ttsState':
      if (data && typeof data === 'object') {
        ttsState = { ...ttsState, ...data }
        refreshSpeechPrefs()
        refresh()
      }
      break
    case 'ttsAudioChunk':
      if (data && typeof data === 'object' && typeof data.pcm === 'string' && data.sessionId) {
        if (data.sessionId !== ttsAudioSession) {
          ttsAudioSession = data.sessionId
          ttsAudioFinished = false
          ttsAudioReported = false
        }
        if (!ttsAudio.enqueue({ data: data.pcm, sampleRate: data.sampleRate || 24000, sessionId: data.sessionId, itemId: data.id || data.sessionId })) {
          // AudioContext unavailable: report completion so the main process does not wait for its timeout.
          ttsAudioFinished = true
          reportTtsAudioEnded(data.sessionId)
        }
      }
      break
    case 'ttsAudioStop':
      if (data && typeof data === 'object' && data.sessionId) {
        if (data.sessionId === ttsAudioSession) {
          ttsAudioFinished = true
          const reason = data.reason || 'done'
          if (reason !== 'done') {
            ttsAudio.stop()
            reportTtsAudioEnded(data.sessionId)
          } else if (!ttsAudio.playing) {
            reportTtsAudioEnded(data.sessionId)
          }
        } else if (data.reason && data.reason !== 'done') {
          ttsAudio.stop()
        }
      }
      break
    case 'mossVlState':
      if (data && typeof data === 'object') {
        mossVlState = { ...mossVlState, ...data }
        if (Array.isArray(data.observations)) mossVlLogs = data.observations
        refreshMossVl()
      }
      break
    case 'mossVlPartial':
      if (data && typeof data === 'object') {
        mossVlState = { ...mossVlState, partialText: typeof data.text === 'string' ? data.text : '' }
        refreshMossVl()
      }
      break
    case 'mossVlObservation':
      if (data && data.text) {
        mossVlLogs = [...mossVlLogs, data].slice(-20)
        mossVlState = { ...mossVlState, lastObservation: data, observations: mossVlLogs.length, partialText: '' }
        refreshMossVl()
      }
      break
    case 'mossVlCaptureError':
      if (data && data.message) {
        mossVlCaptureError = String(data.message)
        refreshMossVl()
      }
      break
    case 'updateStatus':
      refreshUpdate(data)
      break
    case 'liveState':
      liveState = data
        ? { ...data, paused: sanitizeLivePaused(data.paused) }
        : { provider: null, state: 'disconnected', ready: false, screenSharing: false, speaking: false, working: false, micActive: false, paused: null }
      if (!liveState.ready) {
        liveCaptionText = ''
        liveReplyText = ''
        liveDoneUntil = 0
        clearTimeout(liveDoneTimer)
        blockedAudioTurn = ''
        liveAudio.stop()
        endMic('live')
        setLiveMicMeter(0)
        liveMicTestActive = false
        if ($('liveMicTestBtn')) $('liveMicTestBtn').textContent = '测试麦克风'
        if ($('liveMicTestResult')) $('liveMicTestResult').textContent = ''
      } else if (blockedAudioTurn && `${liveState.sessionId || ''}:${liveState.turnId || ''}` !== blockedAudioTurn) {
        blockedAudioTurn = ''
      }
      refreshLive()
      refreshVoiceIsland()
      break
    case 'liveMicTest':
      if (data?.active === false) {
        liveMicTestActive = false
        if ($('liveMicTestBtn')) $('liveMicTestBtn').textContent = '测试麦克风'
        break
      }
      if (!liveState.ready) break
      liveMicTestActive = true
      if ($('liveMicTestBtn')) $('liveMicTestBtn').textContent = '停止测试'
      if ($('liveMicTestResult')) {
        $('liveMicTestResult').textContent = data?.text
          ? (data.final ? '识别结果：' : '正在识别：') + data.text
          : '请对着麦克风说一句话…'
      }
      break
    case 'liveAudioChunk':
      if (
        liveState.ready &&
        data &&
        data.sessionId === liveState.sessionId &&
        data.turnId === liveState.turnId &&
        `${data.sessionId || ''}:${data.turnId || ''}` !== blockedAudioTurn
      ) {
        if (!liveAudio.enqueue(data) && data.playbackSeq != null) {
          const { sessionId, turnId, playbackSeq } = data
          call('livePlaybackEnded', { sessionId, turnId, playbackSeq }).catch(report)
        }
      }
      break
    case 'liveAudioStop':
      if (liveState.sessionId && liveState.turnId) {
        blockedAudioTurn = `${liveState.sessionId}:${liveState.turnId}`
      }
      liveAudio.stop()
      break
    case 'liveTranscript':
      if (liveState.ready && data?.text) {
        appendLiveTranscriptLog(data.role === 'user' ? 'user' : 'model', data.text)
        if (data.role === 'user') {
          liveCaptionText = String(data.text).replace(/\s+/g, ' ').trim().slice(0, 180)
          liveReplyText = ''
          liveDoneUntil = 0
          clearTimeout(liveDoneTimer)
        } else {
          liveReplyText = String(data.text).replace(/\s+/g, ' ').trim().slice(0, 180)
        }
        refreshVoiceIsland()
        if (phase !== 'review' && !isLivePaused()) {
          const engineName = liveName(data.provider || liveState.provider)
          const prefix = data.role === 'user' ? pick('Live you · ', '实时语音 · ', 'Live tú · ') : `${engineName} · `
          $('feedback').hidden = false
          $('feedback').dataset.phase = phase === 'idle' ? 'done' : phase
          $('status').textContent = prefix + data.text
        }
      }
      break
    case 'displays':
      caps.displays = Array.isArray(data) ? data : []
      refreshLive()
      if (settingsOpen) notice()
      launch?.refresh(caps)
      break
    case 'workflowsChanged':
      workflows = Array.isArray(data) ? data : []
      if (workflowsOpen) renderWorkflowList()
      break
    case 'workflowParamsNeeded':
      openWorkflowParamPrompt(data)
      break
  }
}

function syncWindowState(data = {}) {
  windowMaximized = Boolean(data?.maximized || data?.fullScreen)
  document.documentElement.dataset.maximized = windowMaximized ? 'true' : 'false'
  const button = $('maximize')
  if (button) {
    const label = t(windowMaximized ? '还原窗口' : '最大化')
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', windowMaximized ? 'true' : 'false')
  }
  syncWindowControlAvailability()
}

function syncWindowControlAvailability() {
  const desktopControl = document.body.classList.contains('desktop')
  const unavailable = t('桌面控制期间不可用')
  for (const id of ['minimize', 'maximize']) {
    const button = $(id)
    if (!button) continue
    button.disabled = desktopControl
    const label = desktopControl
      ? unavailable
      : id === 'minimize'
        ? t('最小化')
        : t(windowMaximized ? '还原窗口' : '最大化')
    button.title = label
    button.setAttribute('aria-label', label)
  }
}

function fitLaunchPanel() {
  if (document.body.classList.contains('standby') || document.body.classList.contains('trial-floating'))
    call('layout', document.querySelector('.launchPane').offsetHeight + document.querySelector('header').offsetHeight + 2)
}

installAtelier()
localize()
icons()
const studio = installStudio({
  onChange() {
    if (native && ttsState.speaking) call('stopTts').catch(() => {})
    if (micOn || $('mic').disabled) {
      endListening()
      if (native) call('mic', false).catch(report)
    }
  },
})
$('studioMic').onclick = listen
$('studioExport').onclick = () => {
  if (studio.active) downloadPoster(studio.poster)
}
if (native) {
  document.body.classList.add('native', 'starting')
  native.listen(event)
  caps = await call('boot', lang)
  syncWindowState(caps.windowState)
  syncWindowControlAvailability()
  speechWarmup = caps.speechWarmup !== false && !caps.speechWarmupDisabledByEnv
  if (caps.speechPack) speechPack = caps.speechPack
  if (caps.speechLanguage) speechLanguage = caps.speechLanguage
  if (typeof caps.speechHotwords === 'string') speechHotwords = caps.speechHotwords
  if (caps.tts) ttsState = { ...ttsState, ...caps.tts }
  const savedTts = localStorage.getItem('ttsEnabled') === 'on'
  const savedHeadphones = localStorage.getItem('ttsHeadphones') === 'on'
  const savedWarmupOff = localStorage.getItem('speechWarmup') === 'off'
  const savedSpeechPack = localStorage.getItem('speechPack')
  const savedSpeechLang = localStorage.getItem('speechLanguage')
  const savedSpeechHotwords = localStorage.getItem('speechHotwords')
  const savedTtsMode = localStorage.getItem('ttsMode') || 'auto'
  const savedTtsModel = localStorage.getItem('ttsNeuralModel') || 'moss-tts-nano-onnx'
  const savedTtsDevice = localStorage.getItem('ttsNeuralDevice') || 'auto'
  const savedTtsRefAudio = localStorage.getItem('ttsReferenceAudio') || ''
  const savedTtsRefText = localStorage.getItem('ttsReferenceText') || ''
  ttsMode = normalizeTtsModeValue(savedTtsMode)
  ttsNeuralModel = normalizeTtsNeuralModelValue(savedTtsModel)
  ttsNeuralDevice = normalizeTtsNeuralDeviceValue(savedTtsDevice)
  ttsReferenceAudio = savedTtsRefAudio
  ttsReferenceText = savedTtsRefText
  const bootSpeechPack = caps.speechPack || 'zh-en'
  const bootSpeechLang = caps.speechLanguage || (en ? 'en' : 'zh')
  const bootSpeechHotwords = speechHotwords
  if (['zh-en', 'multilingual', 'qwen3'].includes(savedSpeechPack)) speechPack = savedSpeechPack
  if (['zh', 'en', 'bn', 'hi', 'pl', 'auto'].includes(savedSpeechLang)) speechLanguage = savedSpeechLang
  if (typeof savedSpeechHotwords === 'string') speechHotwords = savedSpeechHotwords
  if (!supportsSpeechLanguage(speechPack)) speechPack = 'multilingual'
  loadMossVlPrefs()
  if (caps.mossVl) {
    mossVlState = { ...mossVlState, ...caps.mossVl }
  }
  if (
    savedTts ||
    savedHeadphones ||
    savedWarmupOff ||
    speechPack !== bootSpeechPack ||
    speechLanguage !== bootSpeechLang ||
    speechHotwords !== bootSpeechHotwords ||
    savedTtsMode !== 'auto' ||
    savedTtsModel !== 'moss-tts-nano-onnx' ||
    savedTtsDevice !== 'auto' ||
    savedTtsRefAudio ||
    savedTtsRefText
  ) {
    speechWarmup = !savedWarmupOff && !caps.speechWarmupDisabledByEnv
    const synced = await call('setSpeechPrefs', {
      speechWarmup,
      ttsEnabled: savedTts,
      ttsHeadphones: savedHeadphones,
      ttsMode,
      ttsNeuralModel,
      ttsNeuralDevice,
      ttsReferenceAudio,
      ttsReferenceText,
      speechPack,
      speechLanguage,
      speechHotwords,
      language: lang,
    })
    if (synced?.tts) ttsState = { ...ttsState, ...synced.tts }
    if (typeof synced?.speechWarmup === 'boolean') speechWarmup = synced.speechWarmup
    if (typeof synced?.voice === 'boolean') caps.voice = synced.voice
    if ('voiceSource' in (synced ?? {})) caps.voiceSource = synced.voiceSource
    if (synced?.speechPack) speechPack = caps.speechPack = synced.speechPack
    if (synced?.speechLanguage) speechLanguage = caps.speechLanguage = synced.speechLanguage
    if (typeof synced?.speechHotwords === 'string') speechHotwords = caps.speechHotwords = synced.speechHotwords
    if (Array.isArray(synced?.speechPacks)) caps.speechPacks = synced.speechPacks
  }
  if (native) {
    call('mossVlSetConfig', {
      endpoint: mossVlConfig.endpoint,
      prompt: mossVlConfig.prompt,
      maxFramesPerSecond: mossVlConfig.fps,
    }).then((st) => {
      if (st && typeof st === 'object') mossVlState = { ...mossVlState, ...st }
      refreshMossVl()
    }).catch(() => {})
    refreshMossVl()
  }
  updateState = caps.updater || null
  mcpBridgeState = caps.mcpBridge || null
  if (native && $('memoryBox')) {
    $('memoryBox').hidden = false
    void loadMemory()
  }
  refreshHelpHints()
  refreshShortcuts()
  new ResizeObserver(() => {
    if (cfg.desktop && $('launch').hidden) {
      if (
        (cfg.axTree || cfg.localAx) &&
        !settingsOpen &&
        !workflowsOpen &&
        (!axReservedHeight || Math.ceil($('dock').getBoundingClientRect().width) !== axReservedWidth)
      ) {
        reserveAxDock()
        return
      }
      void syncDesktopLayout()
    }
  }).observe($('dock'))
  new ResizeObserver(fitLaunchPanel).observe(document.querySelector('.launchContent'))
  new ResizeObserver(() => {
    if (!$('macBar').hidden) call('layout', $('macBar').offsetHeight + 2)
  }).observe($('macBar'))
} else {
  $('computer').hidden = true
  $('mic').hidden = true
  $('target').disabled = true
  workflows = readLocalWorkflows()
}
document.addEventListener('keydown', (e) => {
  if (recordingShortcutSlot) return
  // A customizable select popup consumes Escape itself; don't also dismiss the surrounding dialog.
  if (e.key === 'Escape' && e.target?.closest?.('select:open')) return
  const modalContainer = settingsOpen ? $('settings') : workflowsOpen ? $('workflowsPanel') : null
  if (modalContainer) {
    if (e.key === 'Escape' && !e.repeat && !e.isComposing) {
      e.preventDefault()
      if (settingsOpen) cancelSettings()
      else closeWorkflowsPanel(true)
      return
    }
    if (e.key === 'Tab' && !e.defaultPrevented) {
      const focusables = [
        ...modalContainer.querySelectorAll(
          'button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        (el) =>
          !el.disabled &&
          !el.closest('[hidden], [inert]') &&
          el.getClientRects().length > 0 &&
          getComputedStyle(el).visibility !== 'hidden',
      )
      if (focusables.length) {
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement
        if (e.shiftKey && (active === first || !modalContainer.contains(active))) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && (active === last || !modalContainer.contains(active))) {
          e.preventDefault()
          first.focus()
        }
      }
    }
  }
  if (!$('macBar').hidden && !settingsOpen && !e.repeat && !e.isComposing) {
    if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      $('macSpeak').click()
    }
    if (e.key === 'Escape') $('macHide').click()
    return
  }
  if (e.key === 'Escape' && globalPttState !== 'idle') {
    e.preventDefault()
    void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'escape' }).catch(() => {})
    return
  }
  if (e.key === 'Escape' && pttController.isActive()) {
    e.preventDefault()
    void pttController.cancel('escape')
    return
  }
  if (
    e.key === 'Escape' &&
    !settingsOpen &&
    !$('launch').hidden &&
    launch?.isTrialActive?.() &&
    cfg.desktop
  ) {
    e.preventDefault()
    void launch.stopTrial()
    return
  }
  if (
    e.key === 'Escape' &&
    !settingsOpen &&
    !$('launch').hidden &&
    !document.body.classList.contains('standby') &&
    !$('launchBack').hidden
  ) {
    e.preventDefault()
    $('launchBack').click()
    return
  }
  if (native && ttsState.speaking && !e.repeat && !e.isComposing) {
    if (e.key === 'Escape') {
      call('stopTts').catch(() => {})
    } else if (document.activeElement === field && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      call('stopTts').catch(() => {})
    }
  }
  // Let the Moon Beat dialog handle its own Escape, Return and mic controls.
  if (
    (!$('launch').hidden && !settingsOpen) ||
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    studio.active
  )
    return
  const inPrompt = document.activeElement === field || document.activeElement === document.body
  const primary = caps.platform === 'darwin' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (native && primary && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'd') {
    if (settingsOpen || (!inPrompt && document.activeElement !== $('mic')) || $('mic').disabled) return
    e.preventDefault()
    const wasMic = micOn
    listen()
    if (wasMic) field.focus({ preventScroll: true })
    return
  }
  if (e.key === 'Escape') {
    if (workflowsOpen) {
      e.preventDefault()
      closeWorkflowsPanel(true)
      return
    }
    if (settingsOpen) {
      e.preventDefault()
      closeSettings(true)
      return
    }
    // Guide-only drivers cannot see keystrokes. Keep a focused-panel fallback.
    if (cfg.desktop && cfg.guide) {
      e.preventDefault()
      call('escape').catch(report)
      return
    }
    if (cfg.desktop) return
    e.preventDefault()
    if (document.activeElement === field && field.value.length) {
      field.value = ''
      refresh()
    } else call('escape').catch(report)
    return
  }
  if (
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !settingsOpen &&
    !field.value.trim() &&
    inPrompt
  ) {
    if (isLivePaused()) {
      e.preventDefault()
      // Never auto-resume a paused Live session on Enter.
    } else if (phase === 'paused') {
      e.preventDefault()
      // A second Enter after submitting a question must not authorize input.
      if ($('pausedLabel').hidden) call('resume').catch(report)
    } else if (phase === 'review' && reviewId != null && document.activeElement === field) {
      e.preventDefault()
      approveReview().catch(report)
    }
  }
})

function resetProbe() {
  probeVersion++
  $('testResult').hidden = true
  $('testResult').textContent = ''
}

function supportsSpeechLanguage(pack) {
  return caps.speechPacks.find((item) => item.id === pack)?.languages.includes(speechLanguage)
}

function loadMossVlPrefs() {
  try {
    const endpoint = localStorage.getItem('mossVlEndpoint')
    if (endpoint) mossVlConfig.endpoint = endpoint
    const fps = Number(localStorage.getItem('mossVlFps'))
    if (fps === 1 || fps === 2) mossVlConfig.fps = fps
    const prompt = localStorage.getItem('mossVlPrompt')
    if (typeof prompt === 'string') mossVlConfig.prompt = prompt
  } catch {}
  if ($('mossVlEndpoint')) $('mossVlEndpoint').value = mossVlConfig.endpoint
  if ($('mossVlFps')) $('mossVlFps').value = String(mossVlConfig.fps)
  if ($('mossVlPrompt')) $('mossVlPrompt').value = mossVlConfig.prompt
}

function syncMossVlConfig({ notify = true } = {}) {
  const endpointInput = $('mossVlEndpoint')
  const fpsInput = $('mossVlFps')
  const promptInput = $('mossVlPrompt')
  if (!endpointInput) return mossVlConfig
  const endpoint = endpointInput.value.trim() || 'ws://127.0.0.1:8000/v1/realtime'
  const fps = Number(fpsInput?.value) === 2 ? 2 : 1
  const prompt = promptInput ? promptInput.value.trim() : ''
  mossVlConfig = { endpoint, fps, prompt }
  try {
    localStorage.setItem('mossVlEndpoint', endpoint)
    localStorage.setItem('mossVlFps', String(fps))
    localStorage.setItem('mossVlPrompt', prompt)
  } catch {}
  if (notify && native) {
    call('mossVlSetConfig', { endpoint, prompt, maxFramesPerSecond: fps })
      .then((st) => {
        if (st && typeof st === 'object') mossVlState = { ...mossVlState, ...st }
        refreshMossVl()
      })
      .catch(report)
  }
  return mossVlConfig
}

function mossVlErrorText(st) {
  switch (st?.errorCode) {
    case 'server_unreachable':
      return pick(
        'Cannot reach the MOSS-VL service. Start the official server (run_online_inference.py --serve) or check the endpoint.',
        '无法连接 MOSS-VL 服务。请先启动官方服务（run_online_inference.py --serve）或检查服务地址。',
        'No se puede conectar al servicio MOSS-VL. Inicia el servidor oficial (run_online_inference.py --serve) o revisa la dirección.',
      )
    case 'model_not_loaded':
      return pick(
        'The service is reachable, but the model is still loading. Try again once it is ready.',
        '服务已连接，但模型尚未加载完成，请稍候重试。',
        'El servicio responde, pero el modelo aún se está cargando. Inténtalo cuando esté listo.',
      )
    case 'session_busy':
      return pick(
        'The service already has an active realtime session. Close the other client and retry.',
        '该服务已有正在运行的实时会话，请关闭其他客户端后重试。',
        'El servicio ya tiene una sesión en tiempo real activa. Cierra el otro cliente e inténtalo de nuevo.',
      )
    case 'health_http_error':
      return pick(
        'The MOSS-VL health check returned an HTTP error.',
        'MOSS-VL 健康检查返回 HTTP 错误。',
        'La comprobación de estado de MOSS-VL devolvió un error HTTP.',
      )
    case 'websocket_unavailable':
      return pick(
        'WebSocket is unavailable in this runtime.',
        '当前运行环境不支持 WebSocket 连接。',
        'WebSocket no está disponible en este entorno.',
      )
    case 'start_timeout':
      return pick(
        'The MOSS-VL server did not become ready in time.',
        'MOSS-VL 服务在限定时间内未就绪。',
        'El servidor MOSS-VL no estuvo listo a tiempo.',
      )
    case 'connection_closed':
      return pick(
        'The MOSS-VL connection was closed by the server.',
        'MOSS-VL 连接已被服务端关闭。',
        'El servidor cerró la conexión con MOSS-VL.',
      )
    case 'session_end':
      return pick(
        'The MOSS-VL session ended.',
        'MOSS-VL 会话已结束。',
        'La sesión de MOSS-VL terminó.',
      )
    case 'server_error':
      return st?.lastError || pick('MOSS-VL server error.', 'MOSS-VL 服务端错误。', 'Error del servidor MOSS-VL.')
    case 'ipc_error':
      return st?.lastError || pick('Could not reach the desktop process.', '无法连接桌面主进程。', 'No se pudo contactar con el proceso de escritorio.')
    default:
      return st?.lastError || pick('Connection failed.', '连接失败。', 'Error de conexión.')
  }
}

function refreshMossVl() {
  const panel = $('mossVlDisclosure')
  if (!panel) return
  panel.hidden = !native
  if (!native) return
  const st = mossVlState || {}
  if ($('mossVlEndpoint') && document.activeElement !== $('mossVlEndpoint')) $('mossVlEndpoint').value = mossVlConfig.endpoint
  if ($('mossVlFps') && document.activeElement !== $('mossVlFps')) $('mossVlFps').value = String(mossVlConfig.fps === 2 ? 2 : 1)
  if ($('mossVlPrompt') && document.activeElement !== $('mossVlPrompt')) $('mossVlPrompt').value = mossVlConfig.prompt
  const toggle = $('mossVlToggle')
  if (toggle) {
    toggle.disabled = false
    if (st.state === 'ready') toggle.textContent = pick('Stop observing', '停止观察', 'Detener observación')
    else if (st.state === 'connecting' || st.starting) toggle.textContent = pick('Connecting…', '正在连接…', 'Conectando…')
    else toggle.textContent = pick('Start observing', '开始观察', 'Iniciar observación')
  }
  const askRow = $('mossVlAskRow')
  if (askRow) askRow.hidden = st.state !== 'ready'
  const status = $('mossVlStatus')
  if (status) {
    if (st.state === 'ready') {
      let text = pick(
        `Connected · ${st.framesSent || 0} frames sent · ${st.framesAcked || 0} acknowledged · ${st.observations || 0} observations`,
        `已连接 · 已发送 ${st.framesSent || 0} 帧 · 已确认 ${st.framesAcked || 0} 帧 · ${st.observations || 0} 条观察`,
        `Conectado · ${st.framesSent || 0} fotogramas enviados · ${st.framesAcked || 0} confirmados · ${st.observations || 0} observaciones`,
      )
      if (st.droppedFrames) {
        text += ' · ' + pick(`${st.droppedFrames} dropped`, `丢弃 ${st.droppedFrames} 帧`, `${st.droppedFrames} descartados`)
      }
      if (mossVlCaptureError) {
        text += ' · ' + pick('capture paused: ', '画面捕获暂缓：', 'captura en pausa: ') + mossVlCaptureError
      }
      status.textContent = text
    } else if (st.state === 'connecting' || st.starting) {
      status.textContent = pick(
        'Connecting to the MOSS-VL service…',
        '正在连接 MOSS-VL 服务…',
        'Conectando al servicio MOSS-VL…',
      )
    } else if (st.state === 'error') {
      status.textContent = mossVlErrorText(st)
    } else if (st.health && st.health.reachable) {
      status.textContent = st.health.modelLoaded
        ? pick('Service reachable · model loaded', '服务可连接 · 模型已加载', 'Servicio accesible · modelo cargado')
        : pick('Service reachable · model not loaded', '服务可连接 · 模型未加载', 'Servicio accesible · modelo no cargado')
    } else {
      status.textContent = pick('Not observing.', '未开始观察。', 'Sin observar.')
    }
  }
  const partial = $('mossVlPartial')
  if (partial) {
    partial.hidden = !st.partialText
    partial.textContent = st.partialText || ''
  }
  const log = $('mossVlLog')
  if (log) {
    log.replaceChildren()
    for (const item of mossVlLogs.slice(-6)) {
      const li = document.createElement('li')
      const prefix = item.kind === 'answer' ? pick('Answer: ', '回答：', 'Respuesta: ') : ''
      li.textContent = prefix + item.text
      log.append(li)
    }
    log.hidden = !mossVlLogs.length
  }
}

async function toggleMossVl() {
  if (!native) return
  if (mossVlState.state === 'ready' || mossVlState.state === 'connecting' || mossVlState.starting) {
    try {
      const st = await call('mossVlStop')
      if (st && typeof st === 'object') mossVlState = { ...mossVlState, ...st }
    } catch (e) {
      report(e)
    }
    mossVlState = { ...mossVlState, partialText: '', state: 'disconnected', starting: false }
    refreshMossVl()
    return
  }
  const cfg = syncMossVlConfig({ notify: false })
  mossVlLogs = []
  mossVlCaptureError = ''
  mossVlState = { ...mossVlState, state: 'connecting', starting: true, errorCode: null, lastError: null, partialText: '', observations: 0 }
  refreshMossVl()
  try {
    const st = await call('mossVlStart', { endpoint: cfg.endpoint, prompt: cfg.prompt, maxFramesPerSecond: cfg.fps })
    if (st && typeof st === 'object') mossVlState = { ...mossVlState, ...st, starting: false }
  } catch (e) {
    mossVlState = { ...mossVlState, state: 'error', errorCode: 'ipc_error', lastError: String(e?.message || e), starting: false }
  }
  refreshMossVl()
}

async function askMossVl() {
  const input = $('mossVlAskInput')
  const text = input ? input.value.trim() : ''
  if (!text) return
  if (input) input.value = ''
  try {
    const result = await call('mossVlAsk', { text })
    if (result?.status) mossVlState = { ...mossVlState, ...result.status }
    if (result && result.sent === false) report(Error(mossVlErrorText({ errorCode: mossVlState.errorCode, lastError: mossVlState.lastError || pick('Not connected.', '尚未连接。', 'Sin conexión.') })))
  } catch (e) {
    report(e)
  }
  refreshMossVl()
}

async function checkMossVlHealth() {
  if (!native) return
  const cfg = syncMossVlConfig({ notify: false })
  try {
    await call('mossVlSetConfig', { endpoint: cfg.endpoint, prompt: cfg.prompt, maxFramesPerSecond: cfg.fps })
    const st = await call('mossVlHealth')
    if (st && typeof st === 'object') mossVlState = { ...mossVlState, ...st }
  } catch (e) {
    mossVlState = { ...mossVlState, health: { reachable: false, error: 'ipc_error' } }
  }
  refreshMossVl()
}

function refreshSpeechPrefs() {
  $('speechLangBox').hidden = !native
  $('speechPackBox').hidden = !native
  $('speechPackNote').hidden = !native
  if ($('speechHotwordsBox')) $('speechHotwordsBox').hidden = !native || speechPack !== 'qwen3'
  if ($('launchSpeechHotwordsBox')) $('launchSpeechHotwordsBox').hidden = !native || speechPack !== 'qwen3'
  if (native) {
    $('speechLanguage').value = speechLanguage
    $('speechPack').value = speechPack
    if ($('speechHotwords') && document.activeElement !== $('speechHotwords')) {
      $('speechHotwords').value = speechHotwords
    }
    if ($('launchSpeechHotwords') && document.activeElement !== $('launchSpeechHotwords')) {
      $('launchSpeechHotwords').value = speechHotwords
    }
    const engine =
      speechPack === 'qwen3'
        ? 'Qwen3-ASR 0.6B + Silero VAD · 838 MB'
        : speechPack === 'multilingual'
          ? 'Whisper Base + Silero VAD · 198 MB'
          : 'Zipformer · 134 MB'
    $('speechPackNote').textContent = engine + ' · ' + (caps.voice ? t('已就绪') : pick('Not installed', '未安装', 'Sin instalar')) + '. ' + pick(
      'The mic test and floating bar use the same language. Audio stays on this device. A remote planner may receive transcripts and screenshots.',
      '麦克风测试和悬浮栏共用识别语言。音频留在本机，转写文字和画面可能发给已连接的远程模型。',
      'La prueba de micrófono y la barra flotante usan el mismo idioma. El audio se queda en el dispositivo. El modelo remoto puede recibir transcripciones y capturas.',
    )
  }
  $('speechWarmupBox').hidden = !native || !caps.voice
  $('speechWarmup').disabled = !!caps.speechWarmupDisabledByEnv
  $('speechWarmup').checked = !!speechWarmup && !caps.speechWarmupDisabledByEnv
  $('ttsSection').hidden = !native
  $('ttsEnabled').checked = !!ttsState.enabled
  $('ttsHeadphonesBox').hidden = !native || !ttsState.enabled
  $('ttsHeadphones').checked = !!ttsState.headphones
  ttsMode = normalizeTtsModeValue(ttsState.mode || ttsMode)
  const ttsModeEl = $('ttsMode')
  if (ttsModeEl) ttsModeEl.value = ttsMode
  const ttsModelEl = $('ttsNeuralModel')
  if (ttsModelEl) {
    if (!ttsModelEl.options.length) {
      for (const model of TTS_NEURAL_MODELS) {
        const option = document.createElement('option')
        option.value = model.id
        option.textContent = model.label
        ttsModelEl.append(option)
      }
    }
    ttsNeuralModel = normalizeTtsNeuralModelValue(ttsNeuralModel)
    ttsModelEl.value = ttsNeuralModel
    ttsModelEl.disabled = ttsMode === 'system'
  }
  const ttsDeviceEl = $('ttsNeuralDevice')
  if (ttsDeviceEl) {
    ttsNeuralDevice = normalizeTtsNeuralDeviceValue(ttsNeuralDevice)
    ttsDeviceEl.value = ttsNeuralDevice
    ttsDeviceEl.disabled = ttsMode === 'system'
  }
  const refAudioEl = $('ttsReferenceAudio')
  if (refAudioEl) {
    if (document.activeElement !== refAudioEl) refAudioEl.value = ttsReferenceAudio
    refAudioEl.disabled = ttsMode === 'system'
  }
  const refTextEl = $('ttsReferenceText')
  if (refTextEl) {
    if (document.activeElement !== refTextEl) refTextEl.value = ttsReferenceText
    refTextEl.disabled = ttsMode === 'system'
  }
  const neuralStatusEl = $('ttsNeuralStatus')
  if (neuralStatusEl) {
    const neural = ttsState.neural
    if (ttsMode === 'system') {
      neuralStatusEl.textContent = pick(
        'System voice selected.',
        '当前使用系统语音。',
        'Voz del sistema seleccionada.',
      )
    } else if (!neural) {
      neuralStatusEl.textContent = pick(
        'Local neural engine status unavailable.',
        '本地神经语音状态不可用。',
        'Estado del motor neuronal local no disponible.',
      )
    } else if (neural.ready) {
      const modelInfo = TTS_NEURAL_MODELS.find((m) => m.id === neural.model)
      let text = pick(
        `StreamVox ${neural.version || ''} ready · ${modelInfo?.label || neural.model} · ${neural.device}`,
        `StreamVox ${neural.version || ''} 已就绪 · ${modelInfo?.label || neural.model} · ${neural.device}`,
        `StreamVox ${neural.version || ''} listo · ${modelInfo?.label || neural.model} · ${neural.device}`,
      )
      if (modelInfo?.needsReference && !neural.referenceAudio) {
        text += ' · ' + pick('reference audio required', '需填写参考音频', 'requiere audio de referencia')
      }
      neuralStatusEl.textContent = text
    } else if (neural.configured) {
      neuralStatusEl.textContent =
        pick(
          'StreamVox is starting or loading the model…',
          'StreamVox 正在启动或加载模型…',
          'StreamVox iniciando o cargando el modelo…',
        ) + (neural.lastError ? ` (${neural.lastError})` : '')
    } else {
      neuralStatusEl.textContent = pick(
        'StreamVox runtime not installed. Run npm run streamvox:install to enable the local 100M neural voice.',
        '未安装 StreamVox 运行时。运行 npm run streamvox:install 可启用本地 100M 神经语音。',
        'El entorno StreamVox no está instalado. Ejecuta npm run streamvox:install para activar la voz neuronal local de 100M.',
      )
    }
  }
  const neuralNoteEl = $('ttsNeuralNote')
  if (neuralNoteEl) {
    neuralNoteEl.textContent = pick(
      'StreamVox runs as an isolated local Python process. Only Apache-2.0 models are offered; weights download from ModelScope on first use. If StreamVox is missing or fails, Auto mode falls back to the system voice.',
      'StreamVox 以隔离的本地 Python 进程运行，仅列出 Apache-2.0 模型；首次使用会从 ModelScope 下载权重。未安装或出错时，“自动”模式会回退系统语音。',
      'StreamVox se ejecuta como un proceso local aislado de Python. Solo se ofrecen modelos Apache-2.0; los pesos se descargan de ModelScope la primera vez. Si falta o falla, el modo Automático usa la voz del sistema.',
    )
  }
  const note = $('ttsNote')
  if (ttsState.available === false && ttsState.enabled) {
    note.textContent = t(
      '未检测到可用的本机离线语音引擎或音色，已退回仅显示屏幕文字。可在“环境与权限自检”中查看说明。',
    )
  } else if (ttsState.enabled && ttsState.headphones) {
    note.textContent = t('耳机模式已启用：播报期间开口说话、按 Esc 或点击按钮均可立即打断，并过滤残留回声。')
  } else if (ttsState.enabled) {
    note.textContent = t(
      '外放防回声已启用：播报期间暂缓收音，避免自激或误触发指令。按 Esc 或点击停止播报可立即打断；佩戴耳机可开启耳机模式。',
    )
  } else {
    note.textContent = t('默认关闭。开启后用本机离线音色播报固定的完成、中断和确认提示，不朗读具体内容。')
  }
  refreshMossVl()
}

function showVoiceProgress() {
  $('launchVoiceState').textContent = $('voiceNote').textContent = voiceProgress
    ? t('已下载') + ' ' + voiceProgress
    : t('正在后台下载语音包…')
}

function refreshVoice() {
  refreshSpeechPrefs()
  const isQwen3 = speechPack === 'qwen3'
  const isMulti = speechPack === 'multilingual'
  caps.speechPack = speechPack
  caps.speechLanguage = speechLanguage
  caps.speechHotwords = speechHotwords
  launch?.refresh(caps, voiceState)
  const busy = voiceState === 'loading' || voiceState === 'importing'
  const failed = voiceState === 'failed' || voiceState === 'importFailed'
  $('voiceLabel').textContent = caps.voice
    ? pick('Offline speech · Ready', '离线语音 · 已就绪', 'Voz sin conexión · Lista')
    : t('离线语音')
  $('downloadVoice').hidden = $('importVoice').hidden = caps.voice || !caps.canInstallVoice
  $('downloadVoice').disabled = $('importVoice').disabled = busy
  $('launchSpeechLang').disabled = $('launchSpeechPack').disabled = busy
  $('speechLanguage').disabled = $('speechPack').disabled = busy
  if ($('speechHotwords')) $('speechHotwords').disabled = busy
  if ($('launchSpeechHotwords')) $('launchSpeechHotwords').disabled = busy
  $('downloadVoice').textContent = t(voiceState === 'loading' ? '正在下载…' : voiceState === 'failed' ? '重新下载' : '下载语音包')
  const note = $('voiceNote')
  note.dataset.error = failed ? 'yes' : 'no'
  note.hidden = $('voiceBox').hidden || (caps.voice && voiceState !== 'ready')
  if (caps.voice) note.textContent = t('关闭设置，点击麦克风开始说话。再次点击波形可停止收音。')
  else if (voiceState === 'importing') note.textContent = t('正在校验并导入离线语音包…')
  else if (voiceState === 'loading') showVoiceProgress()
  else if (failed)
    $('launchVoiceState').textContent = note.textContent = t(voiceError || (voiceState === 'importFailed' ? '导入失败' : '下载失败，请检查网络或镜像后重试'))
  else if (!caps.canInstallVoice) note.textContent = t('请检查语音包路径')
  else if (isQwen3)
    note.textContent = pick(
      'Download 838 MB from GitHub or import the Qwen3-ASR 0.6B .tar.bz2 archive with silero_vad.onnx in the same folder.',
      '从 GitHub 下载 838 MB，或离线导入 Qwen3-ASR 0.6B 的 .tar.bz2 归档和同目录下的 silero_vad.onnx。',
      'Descarga 838 MB de GitHub o importa el archivo .tar.bz2 de Qwen3-ASR 0.6B con silero_vad.onnx en la misma carpeta.',
    )
  else if (isMulti)
    note.textContent = pick(
      'Download 198 MB from GitHub or import the Whisper Base .tar.bz2 archive with silero_vad.onnx in the same folder.',
      '从 GitHub 下载 198 MB，或离线导入 Whisper Base 的 .tar.bz2 归档和同目录下的 silero_vad.onnx。',
      'Descarga 198 MB de GitHub o importa el archivo .tar.bz2 de Whisper Base con silero_vad.onnx en la misma carpeta.',
    )
  else
    note.textContent = pick(
      'Download 134 MB from GitHub or import a local .tar.bz2 archive to recognize Mandarin and English locally. Typing works without it.',
      '从 GitHub 下载 134 MB，或导入本地 .tar.bz2 离线归档，在本机识别中文和英语。只打字可跳过。',
      'Descarga 134 MB desde GitHub o importa un archivo local .tar.bz2 para voz sin conexión (chino e inglés). Puedes omitirlo si prefieres escribir.',
    )
}

function refreshQwenMode() {
  const option = $('mode').querySelector('[value="qwen-live"]')
  option.disabled = option.hidden = !caps.qwenLive
  if (!caps.qwenLive && $('mode').value === 'qwen-live') {
    $('mode').value = 'local'
    notice()
  }
}

function refreshModels() {
  const primary = $('mode').querySelector('[value=vision]')
  $('mode').querySelector('[value=alternate]')?.remove()
  primary.disabled = !caps.vision
  if (!native) return
  refreshQwenMode()
  const label = (profile) => (profile.textOnly ? 'OCR · ' : pick('Vision · ', '视觉 · ', 'Visión · ')) + profile.model
  primary.textContent = caps.vision ? label(caps) : t('视觉模型')
  if (caps.vision && caps.alternate) primary.after(new Option(label(caps.alternate), 'alternate'))
  for (const provider of ['valen', 'gemini', 'anthropic', 'chat', 'deepseek', 'codex']) {
    const option = $('mode').querySelector('[value=' + provider + ']')
    option.hidden = option.disabled = !caps[provider]
    if (caps[provider])
      option.textContent =
        provider === 'valen'
          ? 'Valen · ' +
            caps.valen.model +
            (caps.valen.endpoint === 'https://api.valen-team.workers.dev'
              ? pick(' (Free)', '（免费）', ' (Gratis)')
              : '')
          : provider === 'gemini'
            ? 'Gemini · ' + caps.gemini.model
            : provider === 'anthropic'
              ? 'Claude · ' + caps.anthropic.model
              : provider === 'chat'
                ? (caps.chat.local ? pick('Local · ', '本地 · ', 'Local · ') : 'Chat · ') + caps.chat.model
                : provider === 'codex'
                  ? caps.codex.model && caps.codex.model !== 'codex' ? 'Codex · ' + caps.codex.model : 'Codex'
                : t('DeepSeek 视觉') + ' · ' + caps.deepseek.model
  }
  const { source, canPersist, unreadable } = caps.connection
  $('unlockConnection').hidden = source !== 'locked'
  $('modelStatus').textContent =
    source === 'locked'
      ? en
        ? 'Locked'
        : '已锁定'
      : unreadable
        ? en
          ? 'Key unavailable'
          : '密钥不可用'
        : source === 'saved'
          ? en
            ? 'Encrypted'
            : '已加密'
          : source === 'session'
            ? en
              ? 'This session'
              : '仅本次'
            : caps.vision || caps.deepseek || caps.gemini || caps.anthropic || caps.chat || caps.codex
              ? en
                ? 'From environment'
                : '来自环境配置'
              : en
                ? 'Optional'
                : '可选'
  $('persist').checked = false
  $('persist').disabled = !canPersist
  $('clearConnection').hidden = source === 'default' && !unreadable
  $('clearConnection').textContent = source === 'session' ? t('清除临时连接') : t('删除已保存连接')
  $('modelSetup').textContent = canPersist
    ? en
      ? 'Only remembering a connection replaces the saved one. Clearing a temporary connection restores the previous settings.'
      : '仅勾选记住连接时才会替换已保存的连接。清除临时连接会恢复之前的设置。'
    : en
      ? 'Secure storage is unavailable. Temporary connections last until you quit and preserve any saved connection.'
      : '系统加密存储不可用，临时连接仅本次有效，保留已保存的连接。'
  if (caps.platform === 'darwin')
    $('modelSetup').textContent += en
      ? ' Saving or unlocking may ask for Keychain access.'
      : '保存或解锁时，系统可能会请求访问钥匙串。'
  refreshVoice()
  refreshLive()
  refreshUpdate()
  refreshTray()
  refreshMcpBridge(caps.mcpBridge ?? mcpBridgeState)
}

function refreshMcpBridge(next = mcpBridgeState, errorMessage = '') {
  mcpBridgeState = next
  if (caps && typeof caps === 'object') caps.mcpBridge = next
  const box = $('mcpBridgeBox')
  const toggle = $('mcpBridge')
  const note = $('mcpBridgeNote')
  if (!box || !toggle || !note) return
  if (!native || !next) {
    box.hidden = true
    return
  }
  box.hidden = false
  toggle.checked = Boolean(next.enabled)
  toggle.disabled = mcpBridgeBusy || next.mode === 'env'
  if (errorMessage) {
    note.dataset.error = 'yes'
    note.textContent = t(errorMessage)
    return
  }
  note.dataset.error = 'no'
  if (next.mode === 'env') {
    note.textContent = en
      ? `MCP bridge is active via environment variables (127.0.0.1:${next.port}), taking priority over auto-discovery.`
      : `已通过环境变量启用 MCP 桥接（127.0.0.1:${next.port}），优先于自动发现文件。`
  } else if (next.enabled) {
    note.textContent = en
      ? `Local auto-discovery is on (127.0.0.1:${next.port}). Other local processes under the same OS account may read this discovery file; turning this off or quitting revokes the token immediately.`
      : `已开启本机自动发现（127.0.0.1:${next.port}）。同一操作系统账号下的本机进程可能读取该发现信息；关闭开关或退出应用会立即撤销令牌。`
  } else {
    note.textContent = en
      ? 'Off by default. Writes a loopback port and fresh random token to your private user directory for local coding agents. Other local processes under the same OS account may read this file. MCP never expands your shared area and still obeys Guide-only mode and approvals.'
      : '默认关闭。开启后会在当前用户私有目录写入本地端口与随机令牌，供本机编码助手连接。同一操作系统账号下的本机进程可能读取该发现信息。接入 MCP 不会扩大当前共享选区，执行动作仍受仅标注模式与确认门控限制。'
  }
}

function liveName(provider) {
  if (provider === 'local') return pick('Local Live', '本地实时', 'Voz local')
  return provider === 'openai' ? 'OpenAI Realtime' : provider === 'qwen' ? 'Qwen Live' : 'Gemini Live'
}

function selectedLiveProvider() {
  if (cfg.mode === 'qwen-live') return 'qwen'
  if (
    (liveState.ready || liveState.state === 'connecting') &&
    ['openai', 'gemini', 'qwen', 'local'].includes(liveState.provider)
  ) {
    return liveState.provider
  }
  if (liveProviderChoice) return liveProviderChoice
  if (caps.qwenLive && (caps.qwenLive.preferred || !caps.geminiLive && !caps.openaiRealtime)) return 'qwen'
  if (caps.geminiLive?.configured) return 'gemini'
  if (caps.openaiRealtime?.configured) return 'openai'
  if (caps.localLive || !caps.qwenLive) return 'local'
  return 'gemini'
}

function resetQwenForm() {
  $('qwenForm').reset()
  $('qwenResult').hidden = true
}

function refreshQwenForm() {
  const { source, canPersist, unreadable } = caps.qwenConnection || {}
  const locked = source === 'locked'
  $('unlockQwen').hidden = !locked
  $('clearQwen').hidden = !unreadable && !locked && source !== 'saved' && source !== 'session'
  $('clearQwen').textContent = source === 'session' ? t('清除') : t('删除')
  $('clearQwen').title = source === 'session' ? t('清除临时连接') : t('删除已保存连接')
  for (const field of $('qwenForm').elements) field.disabled = liveBusy
  $('qwenPersist').disabled = liveBusy || !canPersist
  $('saveQwen').disabled = liveBusy || !$('qwenKey').value || !$('qwenWorkspace').value
  if (locked) $('testQwen').disabled = $('saveQwen').disabled
  $('qwenHint').textContent = pick(
    'Test connects to Alibaba Cloud (Beijing) without using your mic or screen. Only encrypted settings are kept after you quit.',
    '测试仅连接阿里云百炼（北京），不开麦、不截屏。未勾选加密存储时，仅本次生效。',
    'La prueba contacta con Alibaba Cloud (Pekín) sin usar el micrófono ni la pantalla. Sin cifrado, los cambios duran hasta salir.',
  )
  if (caps.qwenLive) $('qwenHint').textContent += pick(
    ' Leave both fields blank to test the current connection.',
    '两项留空可测试当前配置。',
    ' Deja ambos campos vacíos para probar la conexión actual.',
  )
  if (locked) return pick('Locked', '已锁定', 'Bloqueada')
  if (unreadable) return pick('Key unavailable', '密钥不可用', 'Clave no disponible')
  if (source === 'saved') return pick('Encrypted', '已加密', 'Cifrada')
  if (source === 'session') return pick('This session', '仅本次', 'Esta sesión')
  return caps.qwenLive ? pick('From environment', '来自环境配置', 'Del entorno') : pick('Not configured', '未配置', 'Sin configurar')
}

function refreshLive() {
  const box = $('liveBox')
  const pill = $('panelLive')
  if (!native) {
    box.hidden = pill.hidden = true
    return
  }
  box.hidden = false
  const provider = selectedLiveProvider()
  const isOpenAi = provider === 'openai'
  const isLocal = provider === 'local'
  const providerSelect = $('liveProvider')
  if (providerSelect) {
    const localOption = providerSelect.querySelector?.('option[value="local"]')
    if (localOption) localOption.textContent = pick('Local Live', '本地实时语音', 'Voz local')
    providerSelect.value = provider
    providerSelect.disabled = liveBusy
  }
  const voiceInfo = isLocal
    ? caps.localLive || {
        configured: false,
        speechReady: false,
        visionReady: false,
        model: '离线 ASR',
      }
    : isOpenAi
    ? caps.openaiRealtime || {
        configured: false,
        model: 'gpt-realtime-2.1',
        voice: 'alloy',
        endpoint: 'https://api.openai.com',
      }
    : caps.geminiLive || {
        configured: false,
        model: 'gemini-live-1',
        endpoint: 'https://generativelanguage.googleapis.com',
      }
  const connected = liveState.ready === true
  const connecting = liveState.state === 'connecting'
  if ($('liveMicBox')) $('liveMicBox').hidden = !isLocal
  syncLiveMicControls()
  const liveTestBtn = $('liveMicTestBtn')
  if (liveTestBtn) {
    liveTestBtn.disabled = !connected || !isLocal || connecting
    liveTestBtn.textContent = liveMicTestActive ? '停止测试' : '测试麦克风'
  }
  const input = $('liveInput')
  const qwenOnly = cfg.mode === 'qwen-live'
  providerSelect.disabled = liveBusy || qwenOnly
  input.disabled = liveBusy || connected || connecting
  const qwen = provider === 'qwen'
  const info = qwen ? caps.qwenLive || { configured: false } : voiceInfo
  $('qwenForm').hidden = !qwen || cfg.desktop || connected || connecting
  $('liveDisclosure').hidden = qwen && !info.configured
  $('liveInputLabel').textContent = pick('Input', '指令来源', 'Entrada')
  $('liveInputRow').hidden = !qwen || !info.configured
  if (qwen && info.configured && !input.options.length) {
    const labels = {
      text: pick('Text', '文字', 'Texto'),
      synthetic: pick('Simulated voice', '模拟语音', 'Voz sintetizada'),
      microphone: pick('Microphone', '麦克风', 'Micrófono'),
    }
    for (const mode of info.modes || []) input.add(new Option(labels[mode], mode))
    input.value = info.inputMode
  }
  const typed = qwen && input.value !== 'microphone'
  pill.title = pick('Live session', '实时会话', 'Sesión en vivo')
  const source = qwen ? input.selectedOptions[0]?.textContent : pick('microphone', '麦克风', 'micrófono')
  const name = liveName(provider)
  const sharing = connected && liveState.screenSharing === true
  const speaking = connected && liveState.speaking === true
  const voiceRow = $('liveVoiceRow')
  const voiceSelect = $('liveVoice')
  if (voiceRow && voiceSelect) {
    voiceRow.hidden = !isOpenAi
    if (isOpenAi && !liveVoiceTouched && info.voice) {
      if (![...voiceSelect.options].some((o) => o.value === info.voice)) {
        const opt = document.createElement('option')
        opt.value = info.voice
        opt.textContent = info.voice
        voiceSelect.appendChild(opt)
      }
      voiceSelect.value = info.voice
    }
    voiceSelect.disabled = liveBusy || connected || connecting
  }
  const keyLabel = $('liveKeyLabel')
  if (keyLabel) keyLabel.textContent = isLocal ? pick('Engine status', '引擎状态', 'Estado del motor') : t('密钥状态')
  const keyStatus = $('liveKeyStatus')
  if (keyStatus) {
    keyStatus.dataset.ready = info.configured ? 'yes' : 'no'
    keyStatus.textContent = isLocal
      ? pick(
          info.configured
            ? 'Offline speech and vision ready'
            : !info.speechReady
              ? 'Offline speech pack missing'
              : 'Vision model missing',
          info.configured
            ? '离线语音与视觉模型已就绪'
            : !info.speechReady
              ? '缺少离线语音包'
              : '缺少视觉模型',
          info.configured
            ? 'Voz sin conexión y visión listos'
            : !info.speechReady
              ? 'Falta el paquete de voz sin conexión'
              : 'Falta el modelo visual',
        )
      : qwen
        ? refreshQwenForm()
        : isOpenAi
          ? t(info.configured ? '官方 OpenAI 密钥已就绪' : '缺少官方 OpenAI 密钥')
          : t(info.configured ? 'Gemini 密钥已就绪' : '缺少 Gemini 密钥')
  }
  const displayId = cfg.displayId ?? cfg.region?.displayId
  const missing = displayId != null && !caps.displays?.some((d) => String(d.id) === String(displayId))
  const screen = missing ? pick('Display unavailable', '屏幕不可用', 'Pantalla no disponible') : displayShortName(caps.displays, displayId)
  const area = !cfg.desktop ? t('桌面选区') : cfg.region
    ? screen + ' · ' + t('工作区') + ' ' + cfg.region.width + '×' + cfg.region.height
    : screen
  if (qwen && !info.configured) {
    $('liveBadge').textContent = $('liveStatus').textContent = t('未连接')
    $('liveDisclosure').textContent = ''
  } else if (isLocal) {
    $('liveDisclosure').textContent = pick(
      `Local Live is off by default. While connected, microphone audio stays on this device for on-device streaming speech recognition. Screen sharing of ${area} (with the assistant panel masked) stays off until you enable it separately; only then are frames sent to your configured vision model (${info.model}) to plan actions, and every action still follows the approval policy. Without screen sharing it only listens for instructions and never executes desktop input.`,
      `本地实时语音默认关闭。连接后麦克风音频只在本机进行离线流式语音识别。${area} 画面（已遮罩助手面板）需另行开启后才会发送给你当前配置的视觉模型（${info.model}）规划操作，所有操作仍遵守审批策略；未开启画面共享时仅监听指令，不执行桌面输入。`,
      `La voz local está desactivada de forma predeterminada. Al conectar, el audio del micrófono permanece en este dispositivo para el reconocimiento de voz sin conexión. La pantalla de ${area} (con el panel del asistente oculto) solo se comparte si lo activas por separado; solo entonces se envían fotogramas a tu modelo visual configurado (${info.model}) para planificar acciones, que siguen la política de aprobación. Sin pantalla compartida solo escucha instrucciones y nunca ejecuta acciones en el escritorio.`,
    )
    const status = sharing
      ? pick('Connected · screen share', '已连接 · 画面共享', 'Conectado · pantalla compartida')
      : connected
        ? pick('Connected · mic only', '已连接 · 仅语音', 'Conectado · solo micrófono')
        : connecting
          ? pick('Starting…', '正在启动…', 'Iniciando…')
          : pick('Off', '未开启', 'Desactivado')
    $('liveBadge').textContent = status
    $('liveStatus').textContent = sharing
      ? pick('Local Live + screen sync active', '本地语音 + 画面同步已开启', 'Voz local y pantalla sincronizadas')
      : connected
        ? pick('Local Live connected (microphone only)', '本地语音已连接（仅语音）', 'Voz local conectada (solo micrófono)')
        : connecting
          ? pick('Starting Local Live…', '正在启动本地实时语音…', 'Iniciando voz local…')
          : pick('Not connected', '未连接', 'Sin conexión')
  } else if (qwen) {
    const recipient = pick('Alibaba Cloud', '阿里云百炼', 'Alibaba Cloud')
    const inputData = !typed
      ? pick('16 kHz microphone audio', '16 kHz 麦克风音频', 'audio del micrófono a 16 kHz')
      : input.value === 'synthetic'
        ? pick('16 kHz speech synthesized on this device', '本机合成的 16 kHz 语音', 'voz sintetizada en este dispositivo a 16 kHz')
        : pick('typed instructions', '文字指令', 'instrucciones escritas')
    $('liveDisclosure').textContent = pick(
      `Live is off by default. When connected, Live sends ${inputData} and tool results to ${recipient} (${info.model}, ${info.endpoint}). API charges may apply. Screen sharing requires separate consent. Only then can Live see ${area} with the assistant panel masked and request desktop actions.`,
      `Live 默认关闭。连接后会将${inputData}和操作结果发送到${recipient}（${info.model}，${info.endpoint}），可能产生费用。单独开启画面共享后，Live 才能查看${area}的画面（已遮罩助手面板）并请求桌面操作。`,
      `Live está desactivado de forma predeterminada. Al conectar, se envían ${inputData} y los resultados de las herramientas a ${recipient} (${info.model}, ${info.endpoint}). Pueden aplicarse cargos de API. Solo si autorizas compartir la pantalla por separado, Live podrá ver ${area} con el panel oculto y solicitar acciones en el escritorio.`,
    )
    const status = sharing ? t('已连接 · 画面共享') : connected ? pick('Connected', '已连接', 'Conectado') : connecting ? t('连接中…') : t('未开启')
    $('liveBadge').textContent = status
    $('liveStatus').textContent = name + ' · ' + status
  } else {
    $('liveDisclosure').textContent = isOpenAi
      ? pick(
          `Off by default. Starting OpenAI Realtime streams continuous 24 kHz microphone audio to OpenAI (${info.endpoint}, ${info.model}); real-time API charges may apply. Only an explicit official OpenAI API key is accepted (proxies, custom endpoints, ChatGPT sign-in, and third-party keys are excluded). Screen sharing of ${area} (with the assistant panel masked) stays off unless you enable it separately. Without screen sharing, Realtime is voice-only and never executes desktop input. Local mode never falls back to cloud Realtime.`,
          `默认关闭。开启 OpenAI Realtime 后会向 OpenAI（${info.endpoint}，${info.model}）持续传输 24kHz 麦克风音频，可能产生实时 API 费用。仅使用明确配置的官方 OpenAI API 密钥（不包含代理、自定义端点、ChatGPT 登录或第三方密钥）。${area}画面（已遮罩助手面板）需另行开启后才会发送；未开启画面共享时仅语音对话，禁止执行桌面输入。纯本地模式下绝不隐式外发画面或回退到云端实时语音。`,
          `Desactivado de forma predeterminada. OpenAI Realtime transmite audio continuo del micrófono a 24 kHz a OpenAI (${info.endpoint}, ${info.model}). Pueden aplicarse cargos de API. Se requiere una clave de API oficial de OpenAI. No se admiten proxies, servidores personalizados, cuentas de ChatGPT ni claves de terceros. La pantalla de ${area} solo se comparte si lo activas por separado y el panel del asistente se oculta. Sin pantalla compartida solo se permite conversar por voz. El modo local nunca cambia automáticamente a la nube.`,
        )
      : pick(
          `Off by default. Starting Live Voice streams continuous 16 kHz microphone audio to Google Gemini (${info.endpoint}, ${info.model}); API charges may apply. Screen sharing of ${area} (with the assistant panel masked) stays off unless you enable it separately. Without screen sharing, Live is voice-only and never executes desktop input. Local mode never falls back to cloud Live.`,
          `默认关闭。开启实时语音后会向 Google Gemini（${info.endpoint}，${info.model}）持续传输 16kHz 麦克风音频，可能产生 API 费用。${area}画面（已遮罩助手面板）需另行开启后才会发送；未开启画面共享时仅语音对话，禁止执行桌面输入。本地模式失败时不会自动切换到云端 Live。`,
          `Al conectar, se transmite audio del micrófono a 16 kHz a Google Gemini (${info.endpoint}, ${info.model}). Pueden aplicarse cargos de API. Compartir ${area} requiere autorización aparte. Sin pantalla compartida no se permiten acciones en el escritorio.`,
        )
    $('liveBadge').textContent = sharing
      ? t('已连接 · 画面共享')
      : connected
        ? t('已连接 · 仅语音')
        : connecting
          ? t('连接中…')
          : t('未开启')
    $('liveStatus').textContent = sharing
      ? t('实时语音 + 画面共享已开启')
      : connected
        ? t('实时语音已连接（仅语音）')
        : connecting
          ? t(isOpenAi ? '正在连接 OpenAI Realtime…' : '正在连接 Gemini Live…')
          : t('未连接')
  }
  const toggle = $('liveVoiceToggle')
  toggle.textContent = connected || connecting ? pick('Disconnect', '断开连接', 'Desconectar') : pick('Connect', '连接', 'Conectar')
  const editingQwen = qwen && Boolean($('qwenKey').value || $('qwenWorkspace').value)
  toggle.disabled = liveBusy || (!connected && !connecting && (!info.configured || editingQwen))
  $('liveInterrupt').hidden = !speaking && !(connected && qwen)
  $('liveInterrupt').textContent = pick('Interrupt', '中断', 'Interrumpir')
  const screenToggle = $('liveScreenToggle')
  const canShareScreen = !missing && cfg.desktop && (cfg.mode === 'vision' || qwenOnly || cfg.guide || isLocal)
  screenToggle.checked = sharing
  screenToggle.disabled = liveBusy || !connected || (!sharing && !canShareScreen)
  const note = $('liveNote')
  if (qwen && !info.configured) {
    note.textContent = cfg.desktop ? t('请先退出桌面控制') : pick(
      'Enter a DashScope API key and a Beijing workspace ID.',
      '请输入百炼 API 密钥和北京地域的业务空间 ID。',
      'Ingresa una clave de DashScope y el ID del espacio de trabajo de Pekín.',
    )
  } else if (isLocal && !info.speechReady) {
    note.textContent = pick(
      'Install or select an offline speech pack in Voice & control options first.',
      '请先在“语音与操作选项”中安装或选择可用的离线语音包。',
      'Instala o selecciona primero un paquete de voz sin conexión en Voz y controles.',
    )
  } else if (isLocal && !info.visionReady) {
    note.textContent = pick(
      'Configure a vision model in Model settings before starting Local Live.',
      '请先在模型设置中配置可用的视觉模型，再开启本地实时语音。',
      'Configura un modelo visual en Ajustes de modelo antes de iniciar la voz local.',
    )
  } else if (!info.configured) {
    note.textContent = isOpenAi
      ? t('请先在模型设置中配置官方 OpenAI API 密钥（不支持代理网关或 ChatGPT 订阅登录），再开启 OpenAI Realtime。')
      : t('请先配置 Gemini API 密钥，再开启 Gemini Live。')
  } else if (qwen && (!connected || !cfg.desktop)) {
    note.textContent = pick('Apply the desktop settings first, then connect and enable screen sharing.', '如需操作电脑，先应用桌面设置，再连接并开启画面共享。', 'Aplica los ajustes del escritorio, conecta y activa la pantalla compartida.')
  } else if (!connected) {
    note.textContent = isLocal
      ? pick(
          'Start Local Live to talk hands-free. Enable screen sharing separately to see the selected area and execute approved desktop actions.',
          '开启本地实时语音后可连续收音对话；如需查看画面并执行受控桌面动作，请另行勾选画面共享。',
          'Inicia la voz local para hablar sin usar las manos. Activa la pantalla compartida por separado para ver el área seleccionada y ejecutar acciones aprobadas.',
        )
      : t('开启实时语音后可语音对话；如需查看画面并执行受控桌面动作，请另行勾选画面共享。')
  } else if (!cfg.desktop) {
    note.textContent = isLocal
      ? pick(
          'Desktop control is off. Turn on desktop control or annotation before sharing the screen.',
          '当前未开启桌面控制或标注，本地实时语音无法查看画面或执行桌面操作。',
          'El control del escritorio está desactivado. Actívalo antes de compartir la pantalla.',
        )
      : t('当前未开启桌面控制或标注，仅允许语音对话，不会发送画面或执行桌面输入。')
  } else if (missing) {
    note.textContent = pick('Select the display again before sharing.', '请重新选择屏幕后再共享。', 'Vuelve a elegir la pantalla antes de compartir.')
  } else if (!canShareScreen) {
    note.textContent = t('纯本地模式下禁止开启云端画面共享，请切换到视觉模式或开启仅标注模式。')
  } else {
    note.textContent = sharing
      ? pick('Sharing the selected area. Esc interrupts actions.', '正在共享选区，动作需核验。按 Esc 可中断。', 'Se comparte el área seleccionada. Pulsa Esc para interrumpir las acciones.')
      : pick('No screen sharing. Desktop input is disabled.', '未共享画面，不能操作桌面。', 'Sin pantalla compartida no se permiten acciones en el escritorio.')
  }
  if (connected && typed) note.textContent += pick(' Close settings without applying again, then use the command box.', ' 直接关闭设置后在主输入框下达指令，重新应用设置会断开连接。', ' Cierra los ajustes sin volver a aplicar los cambios y usa el campo de instrucciones.')
  pill.hidden = !connected && !qwenOnly
  const livePaused = isLivePaused()
  if (!connected) pill.textContent = pick('Connect Live', '连接 Live', 'Conectar Live')
  else if (livePaused) pill.textContent = t('Live · 已暂停')
  else if (speaking) pill.textContent = t('Live · 播报中')
  else if (sharing) pill.textContent = t('Live · 画面')
  else pill.textContent = 'Live · ' + source
  pill.dataset.speaking = String(speaking)
  pill.dataset.paused = String(livePaused)
  renderLivePaused()
  refreshVoiceIsland()
}

function isLivePaused() {
  return Boolean(liveState?.ready && liveState.paused?.active)
}

function pausedLiveTurn() {
  const { sessionId, turnId } = liveState
  if (!isLivePaused() || !sessionId || !turnId) return null
  return { sessionId, turnId }
}

function spokenLiveChoice() {
  return liveState.provider === 'qwen' && liveState.inputMode === 'microphone'
}

function renderLivePaused() {
  const box = $('livePaused')
  if (!box) return
  const paused = isLivePaused() ? liveState.paused : null
  const feedback = $('feedback')
  if (!paused) {
    const wasVisible = !box.hidden
    box.hidden = true
    box.dataset.uncertain = 'false'
    box.dataset.unclear = 'false'
    box.dataset.wasSpeaking = 'false'
    for (const id of ['livePausedBadge', 'livePausedDetail', 'livePausedWarning', 'livePausedChoiceHint']) {
      $(id).textContent = ''
      $(id).title = ''
      $(id).hidden = true
    }
    $('livePausedTitle').textContent = ''
    if (feedback) {
      feedback.dataset.livePaused = ''
      if (wasVisible) {
        if (feedback.dataset.phase === 'paused' && phase !== 'paused') feedback.dataset.phase = phase
        const hasOtherContent =
          Boolean($('status').textContent) ||
          !$('review').hidden ||
          !$('backgroundResultCard').hidden ||
          !$('wfDisambig').hidden ||
          !$('activity').hidden
        if (!hasOtherContent) feedback.hidden = true
        $('dismiss').hidden = phase === 'review' || ['paused', 'running', 'thinking'].includes(phase)
      }
    }
    if (wasVisible) refresh()
    return
  }
  clearTimeout(hideTimer)
  box.hidden = false
  box.dataset.uncertain = String(paused.uncertain)
  box.dataset.unclear = String(paused.unclearIntent)
  box.dataset.wasSpeaking = String(paused.wasSpeaking)
  $('livePausedTitle').textContent = t('实时语音已暂停')
  const badge = $('livePausedBadge')
  badge.hidden = !paused.wasSpeaking
  badge.textContent = paused.wasSpeaking ? t('播报已打断') : ''
  const parts = []
  if (paused.goal) parts.push(`${t('当前目标')}：${paused.goal}`)
  if (paused.pendingAction) parts.push(`${t('待执行动作')}：${paused.pendingAction}`)
  const detailText = parts.length
    ? parts.join(' · ')
    : t(paused.wasSpeaking ? '已在模型播报时暂停，未继续执行桌面动作。' : '实时语音操作已暂停，等待你的选择。')
  $('livePausedDetail').hidden = false
  $('livePausedDetail').textContent = detailText
  $('livePausedDetail').title = detailText
  const warning = $('livePausedWarning')
  warning.hidden = !paused.uncertain
  warning.textContent = paused.uncertain
    ? t('上一步操作可能已部分生效，请先核对屏幕，再下达新指令。')
    : ''
  const choiceHint = $('livePausedChoiceHint')
  const spoken = spokenLiveChoice()
  $('liveContinue').hidden = $('liveRevise').hidden = spoken
  choiceHint.hidden = paused.uncertain || (!spoken && !paused.unclearIntent)
  choiceHint.textContent = choiceHint.hidden ? '' : spoken
    ? t('请说“继续”，或直接说出修改后的指令。')
    : t('意图尚不明确，请在下方明确选择：继续、修改任务或停止。')
  $('liveContinue').textContent = t('继续')
  $('liveRevise').textContent = t('修改任务')
  $('liveStopPaused').textContent = t('停止')
  if (feedback) {
    feedback.hidden = false
    feedback.dataset.livePaused = 'true'
    if (['idle', 'done'].includes(phase)) feedback.dataset.phase = 'paused'
    $('dismiss').hidden = true
  }
  refresh()
}

function refreshTray() {
  const box = $('residentBox')
  if (!box) return
  const tray = caps.tray
  if (!native || !tray) {
    box.hidden = true
    return
  }
  box.hidden = false
  $('trayEnabled').checked = tray.trayEnabled === true
  $('openAtLoginRow').hidden = !tray.openAtLoginSupported
  $('openAtLogin').checked = tray.openAtLoginSupported && tray.openAtLogin === true
  $('listenOnReveal').checked = tray.listenOnReveal === true
  $('traySummary').textContent = t(tray.trayEnabled ? '托盘常驻' : '关窗即退出')
  $('trayNote').textContent = t(
    '默认关闭。开启常驻后，隐藏到托盘前会立即停止麦克风、屏幕采集、活动任务与 MCP 桌面访问；再次唤出需重新授权桌面共享，不会恢复未完成操作。关闭此项即恢复关窗退出。',
  )
  if (tray.loginSyncError) $('trayNote').textContent = t(tray.loginSyncError)
  const hotkeyStatus = $('hotkeyStatus')
  const conflicts = caps.shortcutConflicts
  const conflictParts = []
  if (conflicts?.toggle) conflictParts.push(t('切换快捷键冲突'))
  if (conflicts?.voice) conflictParts.push(t('语音快捷键冲突'))
  if (conflicts?.controlNumbers) conflictParts.push(t('控件编号快捷键冲突'))
  if (conflicts?.globalPtt) conflictParts.push(t('全局按住说话快捷键冲突'))
  if (conflicts?.emergencyStop) conflictParts.push(t('紧急停止快捷键冲突'))
  if (conflictParts.length) {
    hotkeyStatus.hidden = false
    hotkeyStatus.dataset.error = 'yes'
    hotkeyStatus.textContent = conflictParts.join(' · ') + ' — ' + t('全局快捷键存在冲突，请使用面板或托盘操作。')
  } else {
    hotkeyStatus.hidden = true
    hotkeyStatus.dataset.error = 'no'
    hotkeyStatus.textContent = ''
  }
}

function currentShortcutsState() {
  const platform = caps.platform || 'darwin'
  const fallback = defaultShortcuts(platform)
  const raw = caps.shortcuts && typeof caps.shortcuts === 'object' ? caps.shortcuts : null
  const wayland = Boolean(caps.linuxSession?.wayland || caps.globalPtt?.reason === 'wayland-no-key-state')
  const globalPttSupported = caps.globalPtt ? caps.globalPtt.supported === true : !wayland
  return {
    platform,
    globalPttEnabled: globalPttSupported && raw?.globalPttEnabled === true,
    values: { ...fallback, ...(raw?.values || {}) },
    defaults: { ...fallback, ...(raw?.defaults || {}) },
    registered: { ...(raw?.registered || {}) },
    conflicts: { ...(raw?.conflicts || {}) },
    globalPttSupported,
    globalPttDegraded: caps.globalPtt?.degraded === true || wayland,
    globalPttReason: caps.globalPtt?.reason || (wayland ? 'wayland-no-key-state' : 'ready'),
    controlNumbersSupported: caps.controlNumbers === true || raw?.controlNumbersSupported === true,
    saveError: raw?.saveError || '',
  }
}

function syncShortcutsPayload(payload) {
  if (!payload || typeof payload !== 'object') return
  const nextShortcuts = payload.status || payload.shortcuts
  if (nextShortcuts) caps.shortcuts = nextShortcuts
  if (payload.globalPtt) caps.globalPtt = payload.globalPtt
  if (typeof payload.hotkey === 'string') caps.hotkey = payload.hotkey
  if (typeof payload.voiceHotkey === 'string') caps.voiceHotkey = payload.voiceHotkey
  if (payload.shortcutConflicts) caps.shortcutConflicts = payload.shortcutConflicts
  refreshShortcuts()
  refreshTray()
  refreshHelpHints()
  refresh()
}

function setRecordingSlot(slot) {
  const next = slot || null
  const wasActive = Boolean(recordingShortcutSlot)
  const nowActive = Boolean(next)
  recordingShortcutSlot = next
  if (native && wasActive !== nowActive) {
    void call('setShortcutRecording', nowActive).catch(() => {})
  }
}

function refreshHelpHints() {
  if (!native) return
  const platform = caps.platform || 'darwin'
  const formatKey = (key) => formatAccelerator(key, platform) || key.replaceAll('+', ' + ')
  const st = currentShortcutsState()
  const hints = []
  if (caps.hotkey) hints.push(formatKey(caps.hotkey) + pick(' to toggle', ' 唤出/收起', ' para alternar'))
  if (st.globalPttEnabled && st.registered.globalPtt) {
    hints.push(formatKey(st.registered.globalPtt) + pick(' global PTT', ' 全局按住说话', ' PTT global'))
  }
  if (caps.voiceHotkey) {
    hints.push(formatKey(caps.voiceHotkey) + pick(' to speak', ' 一键语音', ' para hablar'))
  }
  hints.push(pick('Double Esc to exit', '双按 Esc 退出', 'Doble Esc para salir'))
  $('help').textContent = hints.join('   ·   ')
}

function refreshPointing(st = currentShortcutsState()) {
  const box = $('pointAndSpeakBox')
  const toggle = $('pointAndSpeak')
  box.hidden = !$('localAx').checked || $('localAx').disabled || $('guide').checked || !st.globalPttSupported
  toggle.disabled = box.hidden || !st.globalPttEnabled || !st.registered.globalPtt
  if (box.hidden) return
  $('pointAndSpeakNote').textContent = toggle.disabled
    ? t('请先在“语音与操作选项”里启用全局按住说话，并确认快捷键可用。')
    : formatAccelerator(st.registered.globalPtt, st.platform) + ' · ' +
      t('开启后，按住全局快捷键会在本机读取前台控件。指向按钮说“点击这个”，或说“把这个拖到那里”，移到终点再松键。执行前需确认。')
}

function refreshShortcuts() {
  const section = $('shortcutsSection')
  if (!section) return
  if (!native) {
    section.hidden = true
    return
  }
  section.hidden = false
  const st = currentShortcutsState()
  const toggle = $('globalPttEnabled')
  toggle.checked = st.globalPttEnabled
  toggle.disabled = !st.globalPttSupported
  refreshPointing(st)
  const note = $('globalPttNote')
  if (st.globalPttSupported) {
    note.textContent = t(
      '按住全局快捷键即可在不切换当前窗口的情况下说话，松开后提交一次；按 Esc、锁屏、休眠或超过 60 秒会自动取消收音。',
    )
  } else if (st.globalPttReason === 'wayland-no-key-state') {
    note.textContent = t(
      'Wayland 会话不向后台应用提供可靠的全局松键状态，已自动降级：请使用面板内按住说话或快捷键点按切换收音，悬浮栏会实时显示收音状态。',
    )
  } else {
    note.textContent = t('当前环境不支持全局松键检测，请使用面板内按住说话或快捷键点按切换收音。')
  }
  $('shortcutRowControlNumbers').hidden = !st.controlNumbersSupported

  const slotButtons = [
    ['globalPtt', $('recordGlobalPtt')],
    ['voiceToggle', $('recordVoiceToggle')],
    ['emergencyStop', $('recordEmergencyStop')],
    ['controlNumbers', $('recordControlNumbers')],
  ]
  for (const [slot, btn] of slotButtons) {
    if (!btn) continue
    const recording = recordingShortcutSlot === slot
    btn.dataset.recording = recording ? 'yes' : 'no'
    btn.dataset.conflict = st.conflicts[slot] ? 'yes' : 'no'
    const accelerator = st.registered[slot] || st.values[slot]
    btn.dataset.accelerator = accelerator || ''
    btn.textContent = recording ? t('请按下组合键…') : formatAccelerator(accelerator, st.platform) || '—'
  }

  const errEl = $('shortcutError')
  const msg = shortcutErrorText || (st.saveError ? t(st.saveError) : '')
  errEl.hidden = !msg
  errEl.textContent = msg
}

let memoryState = null
function refreshMemory(next = memoryState) {
  const box = $('memoryBox')
  if (!box) return
  if (!native) {
    box.hidden = true
    return
  }
  box.hidden = false
  if (!next) return
  memoryState = next
  $('memorySummary').textContent =
    ' · ' + (next.count ?? 0) + (next.max ? '/' + next.max : '') + (next.enabled === false ? t(' · 已关闭') : t(' · 已开启'))
  $('memoryEnabled').checked = next.enabled !== false
  const list = $('memoryList')
  list.replaceChildren()
  for (const entry of next.entries ?? []) {
    const item = document.createElement('li')
    const suffix = (entry.app ? ' · ' + entry.app : '') + (entry.success === false ? t(' · 未完成') : '')
    item.textContent = entry.goal + suffix
    list.append(item)
  }
  $('memoryEmpty').hidden = (next.entries?.length ?? 0) > 0
  $('memoryClear').disabled = !(next.count > 0)
}
async function loadMemory() {
  if (!native) return
  try {
    refreshMemory(await call('memoryStatus'))
  } catch (e) {
    refreshMemory({ enabled: false, count: 0, max: 100, entries: [] })
    const status = $('memoryStatus')
    if (status) {
      status.textContent = t('无法读取电脑记忆')
      status.hidden = false
    }
  }
}

function refreshUpdate(next = updateState) {
  updateState = next
  const box = $('updateBox')
  const autoBox = $('autoUpdateBox')
  const note = $('updateNote')
  const badge = $('updateBadge')
  if (!native || !next) {
    box.hidden = autoBox.hidden = note.hidden = badge.hidden = true
    return
  }
  box.hidden = autoBox.hidden = false
  $('autoUpdate').checked = next.autoCheck !== false
  $('updateLabel').textContent = pick('Updates · v', '软件更新 · v', 'Actualizaciones · v') + next.currentVersion
  const busy = next.phase === 'checking' || next.phase === 'downloading'
  $('checkUpdate').disabled = busy
  $('checkUpdate').textContent = t(next.phase === 'checking' ? '正在检查…' : '检查更新')
  const actionable = next.phase === 'ready' || next.phase === 'available'
  $('applyUpdate').hidden = !actionable
  $('applyUpdate').textContent = t(next.phase === 'ready' ? '重启并更新' : '查看新版本')
  badge.hidden = !actionable || cfg.desktop
  badge.textContent =
    next.phase === 'ready'
      ? pick('Update v', '更新 v', 'Actualizar v') + next.latestVersion
      : pick('New v', '新版本 v', 'Nueva v') + next.latestVersion
  note.dataset.error = next.phase === 'error' ? 'yes' : 'no'
  if (next.phase === 'downloading') {
    const pct = Number.isFinite(next.progress) ? ` (${next.progress}%)` : ''
    note.textContent = pick(
      `Downloading v${next.latestVersion} and verifying SHA-256…`,
      `正在下载并校验 v${next.latestVersion}…`,
      `Descargando v${next.latestVersion} y verificando SHA-256…`,
    ) + pct
    note.hidden = false
  } else if (next.phase === 'ready') {
    note.textContent = pick(
      `v${next.latestVersion} verified and ready. Restart to finish updating.`,
      `v${next.latestVersion} 已校验就绪，点击「重启并更新」完成安装。`,
      `v${next.latestVersion} verificada y lista. Reinicia para completar la actualización.`,
    )
    note.hidden = false
  } else if (next.phase === 'available') {
    note.textContent = pick(
      `v${next.latestVersion} is available on GitHub Releases.`,
      `发现新版本 v${next.latestVersion}，可前往发布页下载更新。`,
      `v${next.latestVersion} disponible en GitHub Releases.`,
    )
    note.hidden = false
  } else if (next.phase === 'up-to-date') {
    note.textContent = t('当前已是最新版本')
    note.hidden = false
  } else if (next.phase === 'checking') {
    note.textContent = pick('Checking GitHub Releases…', '正在检查 GitHub Releases 更新…', 'Comprobando GitHub Releases…')
    note.hidden = false
  } else if (next.phase === 'error') {
    note.textContent = t(next.error || '检查或下载更新失败，请稍后重试')
    note.hidden = false
  } else if (next.autoCheck === false) {
    note.textContent = pick(
      'Automatic update checks are off.',
      '自动检查更新已关闭。',
      'Las comprobaciones automáticas están desactivadas.',
    )
    note.hidden = false
  } else {
    note.textContent = pick(
      'Checks GitHub Releases after launch and downloads verified updates automatically (every 24 hours).',
      '启动后自动检查 GitHub Releases，并静默下载校验更新（每 24 小时一次）。',
      'Comprueba GitHub Releases al iniciar y descarga actualizaciones verificadas automáticamente (cada 24 horas).',
    )
    note.hidden = false
  }
}
if (native) {
  launch = createLaunch({
    call,
    listen,
    refreshSettings: notice,
    micDevice: () => micDeviceId,
    getCfg: () => cfg,
    closeSettings,
    connected(next) {
      caps = next
      refreshModels()
    },
    settings(slot, brain, provider) {
      if (settingsOpen) return closeSettings()
      showSettings(true)
      if (!$('launchAudio').hidden && !caps.voice && voiceState !== 'idle') {
        openSpeechSetup()
        return
      }
      $('brain').value = brain
      if (slot) {
        $('mode').value = slot === 'primary' ? 'vision' : slot
        changeRoute()
        $('brain').focus()
      } else {
        $('modelHelp').open = true
        if (provider) {
          $('provider').value = provider
          $('provider').onchange()
          const targetId =
            { deepseek: 'apiKey', gemini: 'apiKey', anthropic: 'apiKey', openrouter: 'apiKey', nvidia: 'apiKey', openai: 'openaiModel', ollama: 'baseUrl', lmstudio: 'baseUrl', proxy: 'baseUrl', codex: 'modelId' }[
              provider
            ] || 'provider'
          $(targetId).focus()
        } else {
          $('provider').focus()
        }
      }
    },
    practice(demo) {
      // The first local command can arrive before ResizeObserver delivers the new layout.
      const points = anchors()
      if (points) call('anchors', points).catch(report)
      field.focus({ preventScroll: true })
      if (demo) $('runDemo').click()
    },
  })
  $('home').onclick = async () => {
    if (settingsOpen) closeSettings()
    if (native && ttsState.speaking) call('stopTts').catch(() => {})
    if (cfg.mode !== 'local' || cfg.guide || cfg.dryRun) await call('configure', { ...defaults })
    launch.show(true)
  }
  if ($('reopenLaunch')) {
    $('reopenLaunch').onclick = async () => {
      closeSettings()
      if (native && ttsState.speaking) call('stopTts').catch(() => {})
      if (launch?.isTrialActive?.()) {
        await launch.endTrial({ exitDesktop: true, notify: false })
      } else if (cfg.desktop || cfg.mode !== 'local' || cfg.guide || cfg.dryRun) {
        await call('configure', { ...defaults }).catch(report)
      }
      launch.show(true, caps.macOnboarding ? 'intro' : 'welcome')
    }
  }
}
export { openKeylessTrial }
refreshModels()
if (native) {
  if (caps.macOnboarding && !caps.settings.desktop) await launch.startMac(true)
  else launch.show(!caps.settings.desktop, caps.standby ? 'compact' : 'welcome')
  if (caps.settings.mode !== 'local' || caps.settings.desktop) configure(caps.settings)
  // Warm the local streaming ASR model while the app is idle so pressing
  // Connect in Live Voice is near-instant instead of waiting several seconds.
  if (caps.localLive?.speechReady && !caps.qwenLive?.configured && !caps.geminiLive?.configured && !caps.openaiRealtime?.configured) {
    setTimeout(() => {
      if (!liveState.ready) warmLocalLiveModel()
    }, 1200)
  }
  $('openaiModel').prepend(
    ...OPENAI_MODELS.map((id) => new Option(id === DEFAULT_OPENAI_MODEL ? id + ' · ' + t('推荐') : id, id)),
  )
  function showModelInput() {
    const openai = $('provider').value === 'openai'
    const preset = openai && !!$('openaiModel').value
    $('modelIdLabel').hidden = $('modelId').hidden = $('modelId').disabled = preset
  }
  $('openaiModel').onchange = showModelInput
  const localProvider = (provider) => provider === 'ollama' || provider === 'lmstudio'
  let verifiedLocalVersion = null
  let confirmedSettingsKeyProvider = null
  let connectionLocked = false
  let codexStatusVersion = 0
  let codexLoggingIn = false
  let codexPreparing = false
  let codexPrepareFailed = false
  let settingsCodexReady = false
  let settingsCodexConfirmed = false
  let settingsCodexModels = []
  let preferredEffort = 'low'
  const settingsProviderNames = {
    openai: 'OpenAI',
    deepseek: 'DeepSeek',
    gemini: 'Gemini',
    anthropic: 'Anthropic',
    openrouter: 'OpenRouter',
    nvidia: 'NVIDIA NIM',
    proxy: t('自定义服务'),
  }
  const hasValidCustomBaseUrl = () => isValidCustomBaseUrl($('baseUrl').value)
  function settingsKeyNeedsConfirm() {
    const provider = $('provider').value
    if (provider === 'codex') {
      return !settingsCodexReady || !settingsCodexConfirmed || codexPreparing || codexLoggingIn
    }
    if (localProvider(provider)) {
      return !!$('apiKey').value.trim() && (!hasValidCustomBaseUrl() || confirmedSettingsKeyProvider !== provider)
    }
    const det = inspectApiKey($('apiKey').value)
    if (provider === 'proxy' && confirmedSettingsKeyProvider === 'proxy' && !hasValidCustomBaseUrl()) {
      return true
    }
    return requiresProviderConfirmation(det, provider, confirmedSettingsKeyProvider)
  }
  function syncSettingsKeyLock() {
    const blocked = connectionLocked || settingsKeyNeedsConfirm()
    $('testConnection').disabled = blocked
    $('saveConnection').disabled = blocked || (localProvider($('provider').value) && verifiedLocalVersion !== probeVersion)
  }
  function renderSettingsKeyDetect() {
    const box = $('providerKeyDetect')
    const provider = $('provider').value
    if (localProvider(provider)) {
      box.replaceChildren()
      box.hidden = !$('apiKey').value.trim()
      const needsConfirm = settingsKeyNeedsConfirm()
      box.dataset.state = needsConfirm ? 'warn' : 'ok'
      if (!box.hidden && hasValidCustomBaseUrl()) {
        const endpoint = new URL($('baseUrl').value.trim()).origin
        if (needsConfirm) {
          const button = document.createElement('button')
          button.type = 'button'
          button.textContent = pick(`Send this key to ${endpoint}`, `确认将密钥发往 ${endpoint}`, `Enviar esta clave a ${endpoint}`)
          button.onclick = () => {
            confirmedSettingsKeyProvider = provider
            renderSettingsKeyDetect()
          }
          box.append(button)
        } else {
          box.textContent = pick(`Destination confirmed: ${endpoint}`, `已确认密钥接收地址：${endpoint}`, `Destino confirmado: ${endpoint}`)
        }
      } else if (!box.hidden) {
        box.textContent = pick('Enter a local endpoint first.', '请先填写本机或内网服务地址。', 'Ingresa primero una dirección local.')
      }
      syncSettingsKeyLock()
      return
    }
    const det = inspectApiKey($('apiKey').value)
    if (provider === 'proxy' && confirmedSettingsKeyProvider === 'proxy' && !hasValidCustomBaseUrl()) {
      confirmedSettingsKeyProvider = null
    }
    const needsConfirm = requiresProviderConfirmation(det, provider, confirmedSettingsKeyProvider)
    box.replaceChildren()
    const switchWithKey = (nextProvider) => {
      const currentKey = $('apiKey').value
      $('provider').value = nextProvider
      $('provider').onchange()
      $('apiKey').value = currentKey
      confirmedSettingsKeyProvider = nextProvider
      renderSettingsKeyDetect()
    }
    if (det.kind === 'ambiguous' && needsConfirm) {
      box.hidden = false
      box.dataset.state = 'warn'
      const text = document.createElement('p')
      text.textContent = en
        ? 'This sk- prefix is shared by multiple providers. Confirm the destination before testing or saving:'
        : '此 sk- 前缀可能属于多个服务商。请先确认目标服务商（确认前不会发送密钥）：'
      const actions = document.createElement('div')
      actions.className = 'keyDetectActions'
      for (const candidate of det.candidates) {
        const btn = document.createElement('button')
        btn.type = 'button'
        if (candidate === 'proxy') {
          const customHost = provider === 'proxy' && hasValidCustomBaseUrl() ? $('baseUrl').value.trim() : ''
          btn.textContent = customHost ? `${t('自定义服务')} (${customHost})` : t('自定义服务')
          btn.onclick = () => {
            if (provider === 'proxy') {
              if (!hasValidCustomBaseUrl()) {
                $('baseUrl').focus()
                return
              }
              confirmedSettingsKeyProvider = 'proxy'
              renderSettingsKeyDetect()
            } else {
              $('provider').value = 'proxy'
              $('provider').onchange()
              $('baseUrl').focus()
            }
          }
        } else {
          const host = providerHost(candidate).replace(/^https?:\/\//, '')
          btn.textContent = `${settingsProviderNames[candidate]} (${host})`
          btn.onclick = () => {
            if (provider === candidate) {
              confirmedSettingsKeyProvider = candidate
              renderSettingsKeyDetect()
            } else {
              switchWithKey(candidate)
            }
          }
        }
        actions.append(btn)
      }
      box.append(text, actions)
    } else if (det.kind === 'suggested' && needsConfirm) {
      box.hidden = false
      box.dataset.state = 'warn'
      const suggestedLabel = settingsProviderNames[det.provider] || det.provider
      const suggestedHost = det.endpoint.replace(/^https?:\/\//, '')
      const curLabel = settingsProviderNames[provider] || provider
      const curHost = (providerHost(provider) || (hasValidCustomBaseUrl() ? $('baseUrl').value.trim() : '')).replace(/^https?:\/\//, '')
      const text = document.createElement('p')
      text.textContent = en
        ? `Locally recognized as a ${suggestedLabel} key (${suggestedHost}). Confirm destination before sending:`
        : `本地识别为 ${suggestedLabel} 密钥（将发往 ${suggestedHost}）。请先确认目标服务商：`
      const actions = document.createElement('div')
      actions.className = 'keyDetectActions'
      const useSuggested = document.createElement('button')
      useSuggested.type = 'button'
      useSuggested.textContent = en
        ? `Switch to ${suggestedLabel} (${suggestedHost})`
        : `切换至 ${suggestedLabel}（${suggestedHost}）`
      useSuggested.onclick = () => switchWithKey(det.provider)
      const keepCurrent = document.createElement('button')
      keepCurrent.type = 'button'
      keepCurrent.textContent = curHost
        ? en
          ? `Keep ${curLabel} (${curHost})`
          : `仍发往 ${curLabel}（${curHost}）`
        : en
          ? `Keep ${curLabel}`
          : `仍使用 ${curLabel}`
      keepCurrent.onclick = () => {
        if (provider === 'proxy' && !hasValidCustomBaseUrl()) {
          $('baseUrl').focus()
          return
        }
        confirmedSettingsKeyProvider = provider
        renderSettingsKeyDetect()
      }
      actions.append(useSuggested, keepCurrent)
      box.append(text, actions)
    } else if (det.kind === 'suggested' && det.provider === provider) {
      box.hidden = false
      box.dataset.state = 'ok'
      const label = settingsProviderNames[det.provider] || det.provider
      const host = det.endpoint.replace(/^https?:\/\//, '')
      box.textContent = en
        ? `Locally recognized as ${label} key · Destination: ${host}`
        : `本地识别为 ${label} 密钥 · 将发往 ${host}`
    } else if (det.kind === 'ambiguous' && confirmedSettingsKeyProvider === provider) {
      box.hidden = false
      box.dataset.state = 'ok'
      const label = settingsProviderNames[provider] || provider
      const host = (providerHost(provider) || $('baseUrl').value.trim()).replace(/^https?:\/\//, '')
      box.textContent = host
        ? en
          ? `Destination confirmed: ${label} (${host})`
          : `已确认目标服务商：${label}（${host}）`
        : en
          ? `Destination confirmed: ${label}`
          : `已确认目标服务商：${label}`
    } else {
      box.hidden = true
    }
    syncSettingsKeyLock()
  }
  function updateProtocol() {
    const provider = $('provider').value
    const codex = provider === 'codex'
    const custom = provider === 'proxy'
    const customChat = custom && $('apiProtocol').value === 'chat'
    if (custom) {
      const keyless = customChat && isLoopbackUrl($('baseUrl').value)
      $('apiKey').required = !keyless
      $('apiKey').placeholder = keyless ? pick('Optional', '可选', 'Opcional') : t('输入新密钥')
    }
    const localChat = localProvider(provider)
    $('secondLabel').hidden =
      $('secondModel').hidden =
      $('secondModel').disabled =
        !(provider === 'openai' || (custom && !customChat))
    const imageTest = ['openai', 'deepseek', 'gemini', 'nvidia', 'proxy'].includes(provider)
    $('testNote').textContent = codex
      ? t('测试会向 OpenAI 发送内置蓝方块图片和固定短文本，可能消耗 ChatGPT / Codex 账号额度。兼容性测试通过只表示能处理测试请求。')
      : imageTest
        ? t('测试只发送内置图片和固定短文本，可能产生 API 费用。兼容性测试通过只表示能处理测试请求。')
        : localChat
          ? t('请使用本机地址或内网 IP。保存前须通过图片测试。测试会发送内置蓝方块图片、固定短文本和已填写的密钥。HTTP 为明文传输。兼容性测试通过只表示能处理测试请求。')
          : t('测试会给主模型发送固定短文本，不含画面或声音。可能产生费用。兼容性测试通过只表示能处理测试请求。')
    if (custom) $('testNote').textContent += ' ' + t('请先核对服务地址，测试会将密钥发给该服务。HTTP 为明文传输。')
    if (provider === 'deepseek' || provider === 'gemini' || provider === 'nvidia')
      $('testNote').textContent += ' ' + t('应用连接后，请先确认画面共享范围。')
  }
  $('apiProtocol').onchange = updateProtocol
  $('createProviderKey').onclick = () => call('openApiKeys', $('provider').value).catch(report)
  onSettingsCodexProgress = (progress) => {
    if (!codexPreparing || $('provider').value !== 'codex') return
    const el = $('codexProgress')
    el.dataset.error = 'no'
    el.textContent = formatCodexProgress(progress)
    el.hidden = !el.textContent
  }
  function updateCodexEffort() {
    const id = $('modelId').value.trim()
    const model = settingsCodexModels.find((m) => id ? m.id === id : m.isDefault)
    const levels = model?.efforts?.length ? model.efforts : [preferredEffort]
    const select = $('codexEffort')
    select.replaceChildren(...levels.map((level) => new Option(level, level)))
    select.value = codexEffortFor(model, preferredEffort)
  }
  $('modelId').oninput = () => {
    if ($('provider').value === 'codex') updateCodexEffort()
  }
  $('codexEffort').onchange = () => { preferredEffort = $('codexEffort').value }

  async function refreshCodexStatus({ preserveConfirmed = false } = {}) {
    if ($('provider').value !== 'codex') return
    const version = ++codexStatusVersion
    $('codexMirrorOption').hidden = true
    const statusText = $('codexStatusText')
    settingsCodexReady = false
    if (!preserveConfirmed) settingsCodexConfirmed = false
    statusText.dataset.error = 'no'
    statusText.textContent = t('正在检查本机 Codex CLI…')
    $('codexLogin').hidden = true
    $('codexPrepBox').hidden = true
    $('codexReuseBox').hidden = true
    $('codexRefresh').disabled = true
    syncSettingsKeyLock()
    try {
      const info = await call('codexStatus')
      if (version !== codexStatusVersion || $('provider').value !== 'codex') return
      const asset = info?.asset || null
      $('codexAssetMeta').textContent = formatCodexAssetMeta(asset)
      $('codexPrepare').textContent = codexPrepareFailed ? t('重试下载') : t('准备官方登录组件')
      $('codexPrepare').disabled = codexPreparing || !asset
      $('codexImport').disabled = codexPreparing || !asset
      $('codexCancelPrepare').hidden = !codexPreparing
      if (!info?.installed || info.code === 'codexMissing') {
        statusText.dataset.error = 'no'
        statusText.textContent = probeMessage('codexMissing', 'codex') + ' ' + t('也可以在下方下载或离线导入官方登录组件。')
        $('codexPrepBox').hidden = false
      } else if (info?.isolated && info.code === 'codexUnauthenticated') {
        statusText.dataset.error = 'no'
        statusText.textContent =
          pick(`Codex CLI ${info.cliVersion} (isolated) · `, `Codex CLI ${info.cliVersion}（隔离校验通过）· `, `Codex CLI ${info.cliVersion} (aislado) · `) +
          probeMessage('codexUnauthenticated', 'codex')
        $('codexLogin').hidden = false
        $('codexLogin').textContent = t('登录 ChatGPT 账号')
      } else if (!info?.isolated || !info.loggedIn) {
        statusText.dataset.error = 'yes'
        statusText.textContent = probeMessage(info?.code || 'network', 'codex')
      } else {
        settingsCodexReady = true
        const plan = info.planType ? ` (${info.planType})` : ''
        const def = info.defaultModel ? pick(`, default: ${info.defaultModel}`, `，默认模型：${info.defaultModel}`, `, modelo predeterminado: ${info.defaultModel}`) : ''
        settingsCodexModels = info.models.filter((model) => model.supportsImage)
        $('codexModels').replaceChildren(...settingsCodexModels.map((m) => new Option(m.displayName || m.id, m.id)))
        updateCodexEffort()
        if (!$('modelId').value && info.defaultModel) $('modelId').placeholder = info.defaultModel
        if (!settingsCodexConfirmed) {
          statusText.dataset.error = 'no'
          statusText.textContent = en
            ? `Codex CLI ${info.cliVersion} · isolated${plan}${def}`
            : `Codex CLI ${info.cliVersion} · 只读隔离已验证${plan}${def}`
          $('codexReuseText').textContent =
            t('检测到本机已有 ChatGPT 登录状态，是否沿用？') + (plan ? ` ${plan}` : '')
          $('codexReuseBox').hidden = false
        } else {
          statusText.dataset.error = 'no'
          statusText.textContent = en
            ? `Codex CLI ${info.cliVersion} · isolated · signed in${plan}${def} (verified CLI & account; no API key required)`
            : `Codex CLI ${info.cliVersion} · 只读隔离已验证 · 已登录${plan}${def}（已验证版本与账号，无需填写 API 密钥）`
        }
      }
    } catch {
      if (version !== codexStatusVersion || $('provider').value !== 'codex') return
      statusText.dataset.error = 'yes'
      statusText.textContent = probeMessage('network', 'codex')
    } finally {
      if (version === codexStatusVersion) {
        $('codexRefresh').disabled = false
        syncSettingsKeyLock()
      }
    }
  }
  $('codexRefresh').onclick = () => refreshCodexStatus()
  async function runSettingsCodexPrepare(source) {
    if (codexPreparing || codexLoggingIn) return
    const isImport = source === 'offline'
    codexPreparing = true
    codexPrepareFailed = false
    $('codexMirrorOption').hidden = true
    const progressEl = $('codexProgress')
    progressEl.dataset.error = 'no'
    progressEl.textContent = isImport ? t('正在验证 SHA-256 校验值…') : t('正在准备官方登录组件…')
    progressEl.hidden = false
    $('codexPrepare').disabled = true
    $('codexImport').disabled = true
    $('codexCancelPrepare').hidden = false
    $('codexRefresh').disabled = true
    syncSettingsKeyLock()
    try {
      const res = await (isImport ? call('codexImportArchive') : call('codexPrepare', source))
      if ($('provider').value !== 'codex') return
      if (res?.ok) {
        progressEl.dataset.error = 'no'
        progressEl.textContent = t('官方登录组件已就绪。')
        codexPreparing = false
        await refreshCodexStatus()
      } else {
        codexPrepareFailed = res?.code !== 'cancelled'
        $('codexMirrorOption').hidden = !res?.offerMirrors
        progressEl.dataset.error = res?.code === 'cancelled' ? 'no' : 'yes'
        progressEl.textContent = codexPrepareErrorMessage(res?.code)
      }
    } catch (e) {
      if ($('provider').value === 'codex') {
        codexPrepareFailed = true
        progressEl.dataset.error = 'yes'
        progressEl.textContent = connectionMessage(e.message)
      }
    } finally {
      codexPreparing = false
      $('codexPrepare').disabled = false
      $('codexImport').disabled = false
      $('codexCancelPrepare').hidden = true
      $('codexRefresh').disabled = false
      $('codexPrepare').textContent = codexPrepareFailed ? t('重试下载') : t('准备官方登录组件')
      syncSettingsKeyLock()
    }
  }
  $('codexPrepare').onclick = () => runSettingsCodexPrepare('direct')
  $('codexMirrorRetry').onclick = () => runSettingsCodexPrepare('mirrors')
  $('codexImport').onclick = () => runSettingsCodexPrepare('offline')
  $('codexCancelPrepare').onclick = () => call('codexCancelPrepare').catch(() => {})
  $('codexReuseConfirm').onclick = () => {
    settingsCodexConfirmed = true
    $('codexReuseBox').hidden = true
    $('codexStatusText').dataset.error = 'no'
    $('codexStatusText').textContent = t('已确认沿用本机 ChatGPT 登录状态。可先测试兼容性，或确认切换到此连接。')
    syncSettingsKeyLock()
  }
  async function runSettingsCodexLogin() {
    if (codexLoggingIn) {
      await call('codexCancelLogin').catch(() => {})
      return
    }
    if (codexPreparing || !confirmCodexLogin()) return
    const version = codexStatusVersion
    codexLoggingIn = true
    settingsCodexConfirmed = false
    const statusText = $('codexStatusText')
    statusText.dataset.error = 'no'
    statusText.textContent = t('正在等待浏览器完成 Codex 登录…')
    $('codexReuseBox').hidden = true
    $('codexLogin').hidden = false
    $('codexLogin').textContent = t('取消登录')
    $('codexRefresh').disabled = true
    syncSettingsKeyLock()
    try {
      const outcome = await call('codexLogin')
      if (version !== codexStatusVersion || $('provider').value !== 'codex') return
      if (outcome?.ok) {
        settingsCodexConfirmed = true
        await refreshCodexStatus({ preserveConfirmed: true })
      } else if (outcome?.code === 'cancelled') {
        statusText.dataset.error = 'no'
        statusText.textContent = t('已取消 Codex 登录。')
        $('codexLogin').textContent = t('登录 ChatGPT 账号')
      } else {
        statusText.dataset.error = 'yes'
        statusText.textContent = probeMessage(outcome?.code || 'codexUnauthenticated', 'codex')
        $('codexLogin').textContent = t('登录 ChatGPT 账号')
      }
    } catch (e) {
      if (version === codexStatusVersion && $('provider').value === 'codex') {
        statusText.dataset.error = 'yes'
        statusText.textContent = connectionMessage(e.message)
        $('codexLogin').textContent = t('登录 ChatGPT 账号')
      }
    } finally {
      codexLoggingIn = false
      if (version === codexStatusVersion && settingsCodexReady) {
        $('codexReuseBox').hidden = false
        $('codexLogin').hidden = true
      }
      $('codexRefresh').disabled = false
      syncSettingsKeyLock()
    }
  }
  $('codexLogin').onclick = () => runSettingsCodexLogin()
  $('codexRelogin').onclick = () => runSettingsCodexLogin()
  const guide = $('localGuide')
  const suggest = pick('Recommend a local model', '按硬件推荐本机模型', 'Recomendar modelo local')
  guide.textContent = suggest
  guide.onclick = async () => {
    if (guide.dataset.busy) return call('cancelLocalGuide')
    const provider = $('provider').value
    const status = $('localDiscoverStatus')
    guide.dataset.busy = '1'
    guide.textContent = pick('Cancel', '取消', 'Cancelar')
    status.textContent = pick('Checking…', '正在检查…', 'Comprobando…')
    try {
      const result = await call('localGuide', provider)
      if ($('provider').value !== provider) return
      status.textContent = !result ? '' : result.model + ' · ' + (result.ok ?
        pick('Target found. Scan local models to select.', '定位通过，请检测本机模型后选用。', 'Objetivo encontrado. Buscar modelos.') :
        pick('Target missed', '定位未通过', 'Objetivo no encontrado'))
    } catch (error) {
      status.textContent = error.message
    } finally {
      delete guide.dataset.busy
      guide.textContent = suggest
    }
  }
  $('discoverLocal').onclick = async () => {
    const provider = $('provider').value
    const status = $('localDiscoverStatus')
    const select = $('localModelList')
    $('discoverLocal').disabled = true
    status.textContent = t('正在检测本机 Ollama 与 LM Studio…')
    select.hidden = true
    select.replaceChildren()
    try {
      const result = await call('discoverLocalModels')
      const preferred = result.services?.find((s) => s.provider === provider)
      const models = preferred?.models?.length
        ? preferred.models.map((m) => ({ ...m, provider: preferred.provider, baseUrl: preferred.baseUrl }))
        : (result.services ?? []).flatMap((s) =>
            (s.models ?? []).map((m) => ({ ...m, provider: s.provider, baseUrl: s.baseUrl })),
          )
      if (!models.length) {
        status.textContent = t('未检测到运行中的本机服务，或尚未拉取模型。可手动填写地址，或先进入练习画布。')
        return
      }
      status.textContent = en
        ? `Found ${models.length} local model${models.length === 1 ? '' : 's'}.`
        : `检测到 ${models.length} 个本机模型。`
      select.append(new Option(t('已发现的本机模型'), ''))
      for (const m of models) {
        const prefix = m.provider === 'ollama' ? 'Ollama' : 'LM Studio'
        const tag = m.visionLikely ? ' · ' + t('视觉推荐') : ''
        const opt = new Option(`${prefix} · ${m.id}${tag}`, m.id)
        opt.dataset.provider = m.provider
        opt.dataset.baseUrl = m.baseUrl
        select.append(opt)
      }
      select.hidden = false
    } catch (e) {
      status.textContent = connectionMessage(e.message)
    } finally {
      $('discoverLocal').disabled = false
    }
  }
  $('localModelList').onchange = () => {
    const opt = $('localModelList').selectedOptions?.[0]
    if (!opt || !opt.value) return
    const nextProvider = opt.dataset.provider
    const nextBaseUrl = opt.dataset.baseUrl
    const nextModel = opt.value
    if (nextProvider && nextProvider !== $('provider').value) {
      $('provider').value = nextProvider
      $('provider').onchange()
    }
    if (nextBaseUrl) $('baseUrl').value = nextBaseUrl
    $('modelId').value = nextModel
    $('apiKey').value = ''
    confirmedSettingsKeyProvider = null
    resetProbe()
    renderSettingsKeyDetect()
    $('connectionError').hidden = true
  }
  $('provider').onchange = () => {
    codexStatusVersion++
    if (guide.dataset.busy) void call('cancelLocalGuide')
    const provider = $('provider').value
    const openai = provider === 'openai'
    const codex = provider === 'codex'
    if (!codex && codexLoggingIn) call('codexCancelLogin').catch(() => {})
    if (!codex && codexPreparing) call('codexCancelPrepare').catch(() => {})
    settingsCodexReady = false
    settingsCodexConfirmed = false
    resetProbe()
    $('connectionError').hidden = true
    confirmedSettingsKeyProvider = null
    const localChat = localProvider(provider)
    const custom = provider === 'proxy'
    const needsBase = custom || localChat
    const fixedModel = provider === 'deepseek' ? 'deepseek-flash' : null
    const defaultModels = {
      gemini: LAUNCH_MODELS.gemini,
      anthropic: 'claude-sonnet-4-6',
      openrouter: 'anthropic/claude-sonnet-4.5',
      nvidia: LAUNCH_MODELS.nvidia,
      ollama: 'qwen2.5vl',
      lmstudio: 'qwen2.5-vl-7b-instruct',
    }
    const defaultUrls = {
      ollama: 'http://127.0.0.1:11434/v1',
      lmstudio: 'http://127.0.0.1:1234/v1',
    }
    $('baseLabel').hidden = $('baseUrl').hidden = $('baseUrl').disabled = !needsBase
    $('baseUrl').required = needsBase
    $('baseUrl').value = defaultUrls[provider] || ''
    $('localDiscoverBox').hidden = !localChat
    $('localDiscoverStatus').textContent = ''
    $('localModelList').hidden = true
    $('localModelList').replaceChildren()
    $('protocolLabel').hidden = $('apiProtocol').hidden = $('apiProtocol').disabled = !custom
    $('apiProtocol').value = 'responses'
    $('openaiModelLabel').hidden = $('openaiModel').hidden = $('openaiModel').disabled = !openai
    $('openaiModel').value = DEFAULT_OPENAI_MODEL
    $('codexModels').replaceChildren()
    if (codex) $('modelId').setAttribute('list', 'codexModels')
    else $('modelId').removeAttribute('list')
    $('codexEffortLabel').hidden = $('codexEffort').hidden = $('codexEffort').disabled = !codex
    $('codexEffortLabel').textContent = pick('Codex reasoning', 'Codex 推理强度', 'Razonamiento de Codex')
    settingsCodexModels = []
    preferredEffort = caps.connection.codexEffort || 'low'
    $('modelId').value = codex ? caps?.connection?.codexModel || '' : fixedModel || defaultModels[provider] || ''
    if (codex) updateCodexEffort()
    $('customModelHint').hidden = !custom
    $('customModelHint').textContent = pick(
      'Use your own vision model: enter your server URL and exact model ID. Local Chat Completions servers can leave the API key blank.',
      '使用自有视觉模型：请输入服务地址和准确的模型 ID。本机 Chat Completions 服务可留空 API 密钥。',
      'Usa tu propio modelo de visión: introduce la URL y el ID exacto del modelo. Los servidores locales de Chat Completions pueden prescindir de la clave API.',
    )
    $('modelId').readOnly = !!fixedModel
    $('modelId').required = !codex
    $('modelId').placeholder = codex ? t('可选（留空使用 Codex 默认视觉模型）') : ''
    showModelInput()
    $('secondModel').value = $('apiKey').value = ''
    $('apiKeyLabel').hidden = $('apiKey').hidden = $('apiKey').disabled = codex
    $('codexPanel').hidden = !codex
    $('apiKey').required = !localChat && !codex
    $('apiKey').placeholder =
      openai
        ? 'sk-…'
        : provider === 'gemini'
          ? 'AIza…'
          : provider === 'anthropic'
            ? 'sk-ant-…'
            : provider === 'openrouter'
              ? 'sk-or-v1-…'
              : localChat
                ? t('可选（本机或内网无需密钥）')
                : t('输入新密钥')
    const keyHelpMap = {
      openai: ['粘贴 OpenAI Platform 上创建的密钥本身（通常以 sk- 开头）。', '创建 OpenAI API 密钥'],
      deepseek: ['粘贴 DeepSeek 开放平台创建的 API 密钥。', '创建 DeepSeek API 密钥'],
      gemini: ['粘贴 Google AI Studio 创建的 Gemini API 密钥（通常以 AIza 开头）。', '创建 Gemini API 密钥'],
      anthropic: ['粘贴 Anthropic Console 创建的 API 密钥（通常以 sk-ant- 开头）。', '创建 Anthropic API 密钥'],
      openrouter: ['粘贴 OpenRouter 创建的 API 密钥（通常以 sk-or-v1- 开头）。', '创建 OpenRouter API 密钥'],
      nvidia: ['粘贴 NVIDIA 创建的 API 密钥（通常以 nvapi- 开头）。', '创建 NVIDIA NIM API 密钥'],
    }
    const help = keyHelpMap[provider]
    $('providerKeyHelp').hidden = !help
    if (help) {
      $('apiKey').setAttribute('aria-describedby', 'providerKeyHint')
      $('providerKeyHint').textContent = t(help[0])
      $('createProviderKey').textContent = t(help[1])
    } else {
      $('apiKey').removeAttribute('aria-describedby')
    }
    renderSettingsKeyDetect()
    updateProtocol()
    if (codex && $('modelHelp').open) refreshCodexStatus()
  }
  $('provider').onchange()
  $('apiKey').oninput = () => {
    confirmedSettingsKeyProvider = null
  }
  $('providerForm').oninput = (event) => {
    if (event.target === $('persist')) return
    $('prelocate').checked = $('axTree').checked = false
    resetProbe()
    $('connectionError').hidden = true
    renderSettingsKeyDetect()
  }
  $('baseUrl').oninput = () => {
    updateProtocol()
    $('apiKey').value = ''
    confirmedSettingsKeyProvider = null
    renderSettingsKeyDetect()
  }
  $('modelHelp').ontoggle = () => {
    if (!$('modelHelp').open) {
      codexStatusVersion++
      $('codexRefresh').disabled = false
      if (codexLoggingIn) call('codexCancelLogin').catch(() => {})
      if (codexPreparing) call('codexCancelPrepare').catch(() => {})
      settingsCodexReady = false
      settingsCodexConfirmed = false
      $('apiKey').value = ''
      confirmedSettingsKeyProvider = null
      resetProbe()
      renderSettingsKeyDetect()
    } else if ($('provider').value === 'codex' && !$('codexRefresh').disabled) {
      refreshCodexStatus()
    }
  }
  function draft() {
    return {
      provider: $('provider').value,
      baseUrl: $('baseUrl').value,
      protocol: $('apiProtocol').value,
      token: $('apiKey').value,
      model: $('modelId').disabled ? $('openaiModel').value : $('modelId').value,
      alternate: $('secondModel').value,
      ...($('provider').value === 'codex' && { effort: $('codexEffort').value }),
    }
  }
  function lockConnection(disabled) {
    connectionLocked = disabled
    for (const id of ['unlockConnection', 'saveConnection', 'clearConnection', 'testConnection'])
      $(id).disabled = disabled
    if (!disabled) syncSettingsKeyLock()
  }
  async function updateConnection(op) {
    if ((op === 'testConnection' || op === 'saveConnection') && settingsKeyNeedsConfirm()) return
    lockConnection(true)
    const version = ++probeVersion
    $('connectionError').hidden = true
    const desktop = $('target').value === 'desktop'
    const selection = region
    const displayId = selectedDisplayId
    const brain = $('brain').value
    try {
      if (op === 'testConnection') {
        const result = $('testResult')
        result.dataset.error = 'no'
        result.hidden = false
        result.textContent = t('正在测试连接…')
        result.scrollIntoView({ block: 'nearest' })
        const input = draft()
        const code = await call(op, input)
        if (version !== probeVersion) return
        if (localProvider(input.provider) && code === 'vision') verifiedLocalVersion = version
        result.dataset.error = code === 'text' || code === 'vision' ? 'no' : 'yes'
        result.textContent = probeMessage(code, input.provider, input.protocol)
        result.scrollIntoView({ block: 'nearest' })
        return
      }
      caps =
        op !== 'saveConnection'
          ? await call(op)
          : await call('saveConnection', { ...draft(), persist: $('persist').checked })
      $('providerForm').reset()
      $('provider').onchange()
      refreshModels()
      // Connection swaps return their new state in the same reply. A separate
      // configured event may race the reply and close this model picker.
      configure(caps.settings)
      showSettings(desktop)
      region = selection
      selectedDisplayId = displayId
      $('brain').value = brain
      // A saved connection exposes one provider only. Keep the session local until explicit consent.
      $('mode').value =
        op === 'clearConnection' ? 'local' : modeChoice({ mode: 'vision', modelSlot: caps.defaultVisionSlot })
      changeRoute()
      $('mode').focus()
    } catch (e) {
      if (version !== probeVersion) return
      resetProbe()
      $('connectionError').hidden = false
      $('connectionError').textContent = connectionMessage(e.message)
      $('connectionError').scrollIntoView({ block: 'nearest' })
    } finally {
      if (op !== 'testConnection') $('apiKey').value = ''
      lockConnection(false)
    }
  }
  $('providerForm').onsubmit = (e) => {
    e.preventDefault()
    if (!$('saveConnection').disabled) updateConnection('saveConnection')
  }
  $('testConnection').onclick = () => {
    if ($('providerForm').reportValidity()) updateConnection('testConnection')
  }
  $('clearConnection').onclick = () => {
    if (caps.connection.source !== 'session' && !window.confirm(t('确定要从本机删除已保存的连接吗？'))) return
    updateConnection('clearConnection')
  }
  $('unlockConnection').onclick = () => updateConnection('unlockConnection')
  $('doctorBox').hidden = false
  async function loadDoctor() {
    const list = $('doctorList')
    list.textContent = t('正在检查环境…')
    try {
      const data = await call('doctor')
      list.replaceChildren()
      for (const item of data.checks) {
        const entry = document.createElement('div')
        entry.className = 'doctorItem'
        if (item.id) entry.dataset.check = item.id
        const row = document.createElement('div')
        row.className = 'doctorRow'
        const left = document.createElement('span')
        const dot = item.status === 'ok' ? '● ' : item.status === 'warn' ? '◐ ' : '○ '
        left.textContent = dot + item.label + ': ' + item.detail
        row.append(left)
        if (item.status !== 'ok' && item.settingsUrl) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'outline'
          btn.textContent = t('打开系统设置')
          btn.onclick = () => call('openSettings', item.settingsUrl).catch(report)
          row.append(btn)
        }
        entry.append(row)
        const fix = typeof item.fix === 'string' ? item.fix.trim() : ''
        if (item.status !== 'ok' && fix) {
          const hint = document.createElement('div')
          hint.className = 'doctorFix'
          hint.textContent = fix
          entry.append(hint)
        }
        list.append(entry)
      }
    } catch (e) {
      list.textContent = e.message || String(e)
    }
  }
  $('doctorBox').ontoggle = () => {
    if ($('doctorBox').open) loadDoctor()
  }
  $('refreshDoctor').onclick = loadDoctor
  $('checkUpdate').onclick = () => {
    call('checkUpdate').then(refreshUpdate).catch(report)
  }
  $('applyUpdate').onclick = () => {
    call('applyUpdate').then(refreshUpdate).catch(report)
  }
  $('autoUpdate').onchange = () => {
    call('setAutoUpdate', $('autoUpdate').checked).then(refreshUpdate).catch(report)
  }
  $('memoryEnabled').onchange = async () => {
    try {
      refreshMemory(await call('memorySetEnabled', $('memoryEnabled').checked))
    } catch (e) {
      await loadMemory()
      report(e)
    }
  }
  $('memoryClear').onclick = async () => {
    if (!window.confirm(t('确定清空本机保存的所有电脑记忆吗？'))) return
    try {
      refreshMemory(await call('memoryClear'))
      const status = $('memoryStatus')
      if (status) {
        status.textContent = t('电脑记忆已清空')
        status.hidden = false
      }
    } catch (e) {
      report(e)
    }
  }
  $('mcpBridge').onchange = async () => {
    const desired = $('mcpBridge').checked
    mcpBridgeBusy = true
    refreshMcpBridge(mcpBridgeState)
    try {
      const next = await call('setMcpBridge', desired)
      mcpBridgeBusy = false
      refreshMcpBridge(next)
    } catch (e) {
      mcpBridgeBusy = false
      refreshMcpBridge(mcpBridgeState, e?.message || String(e))
    }
  }
  $('updateBadge').onclick = () => {
    if (!settingsOpen) showSettings()
    $('updateBox').scrollIntoView({ block: 'center' })
    if (!$('applyUpdate').hidden) $('applyUpdate').focus()
  }
  async function updateQwen(op) {
    if (liveBusy) return
    const result = $('qwenResult')
    const test = op === 'testQwenConnection'
    liveBusy = true
    refreshLive()
    result.hidden = !test
    result.dataset.error = 'no'
    if (test) result.textContent = t('正在测试连接…')
    try {
      const token = $('qwenKey').value
      const workspace = $('qwenWorkspace').value
      const draft = { token, workspace, persist: $('qwenPersist').checked }
      if (test) {
        const code = await call(op, token || workspace ? draft : undefined)
        if (code !== 'ok') throw Error(code)
        result.textContent = pick('Connection test passed. Live is off.', '连接测试通过，未开启实时会话。', 'Prueba superada. Live sigue desactivado.')
      } else {
        caps = await call(op, op === 'saveQwenConnection' ? draft : undefined)
        resetQwenForm()
        $('liveInput').replaceChildren()
        refreshQwenMode()
      }
    } catch (error) {
      if (test && result.hidden) return
      result.hidden = false
      result.dataset.error = 'yes'
      result.textContent = error.message === 'destination'
        ? pick('Check the Beijing workspace ID or endpoint.', '请检查北京地域的业务空间 ID 或实时地址。', 'Revisa el ID del espacio de Pekín o la dirección.')
        : error.message === 'key'
          ? probeMessage('access')
          : test ? probeMessage(error.message) : connectionMessage(error.message)
    } finally {
      liveBusy = false
      refreshLive()
    }
  }
  $('qwenForm').oninput = (e) => {
    if (e.target === $('qwenPersist')) return
    $('qwenResult').hidden = true
    refreshLive()
  }
  $('liveBox').ontoggle = () => {
    if (!$('liveBox').open) resetQwenForm()
    else {
      warmLocalLiveModel()
      refreshLive()
    }
  }
  $('qwenForm').onsubmit = (e) => {
    e.preventDefault()
    updateQwen('saveQwenConnection')
  }
  $('testQwen').onclick = () => updateQwen('testQwenConnection')
  $('unlockQwen').onclick = () => updateQwen('unlockQwenConnection')
  $('clearQwen').onclick = () => {
    if (caps.qwenConnection.source !== 'session' && !window.confirm(t('确定要从本机删除已保存的连接吗？'))) return
    updateQwen('clearQwenConnection')
  }
  $('liveInput').onchange = refreshLive
  $('liveProvider').onchange = async () => {
    resetQwenForm()
    const nextProvider = $('liveProvider').value
    liveProviderChoice = nextProvider
    if (nextProvider === 'local') warmLocalLiveModel()
    if (liveState.ready || liveState.state === 'connecting') {
      liveBusy = true
      refreshLive()
      try {
        liveAudio.stop()
        stopLiveMicTest()
        endMic('live')
        await call('liveStop')
      } catch (e) {
        report(e)
      } finally {
        liveBusy = false
      }
    }
    refreshLive()
  }
  $('liveVoice').onchange = () => {
    liveVoiceTouched = true
  }
  const savedLiveSpeed = localStorage.getItem('sidiverLiveSpeed')
  if (['default', 'fastest'].includes(savedLiveSpeed)) $('liveSpeed').value = savedLiveSpeed
  $('liveSpeed').onchange = () => {
    try {
      localStorage.setItem('sidiverLiveSpeed', $('liveSpeed').value)
    } catch {}
  }
  $('liveVoiceToggle').onclick = async () => {
    if (liveBusy) return
    liveBusy = true
    refreshLive()
    try {
      if (liveState.ready || liveState.state === 'connecting') {
        liveAudio.stop()
        stopLiveMicTest()
        endMic('live')
        liveCaptionText = ''
        liveReplyText = ''
        liveDoneUntil = 0
        await call('liveStop')
      } else {
        liveCaptionText = ''
        liveReplyText = ''
        liveDoneUntil = 0
        refreshVoiceIsland()
        const provider = selectedLiveProvider()
        const res = await call('liveStart', {
          provider,
          consent: true,
          liveSpeed: $('liveSpeed').value || 'default',
          micPrefs: { ...liveMicPrefs },
          ...(provider === 'qwen' ? { inputMode: $('liveInput').value } : {}),
          ...(provider === 'openai' ? { voice: $('liveVoice').value || 'alloy' } : {}),
        })
        if (res?.sampleRate) {
          liveSampleRate = res.sampleRate
          await call('liveMicConfig', { prefs: liveMicPrefs }).catch(() => {})
          const opened = await openMic(res.sampleRate, liveMicOptions())
          if (!opened) {
            liveAudio.stop()
            await call('liveStop').catch(() => {})
            report('麦克风打开失败，请检查设备连接后重试')
          }
        }
        if (res && typeof res === 'object') {
          // Merge the authoritative start state even if an earlier liveState
          // event was coalesced or arrived before the renderer was listening.
          liveState = { ...liveState, ...res, paused: sanitizeLivePaused(res.paused) }
          refreshLive()
          refreshVoiceIsland()
        }
      }
    } catch (e) {
      liveAudio.stop()
      stopLiveMicTest()
      endMic('live')
      await call('liveStop').catch(() => {})
      report(e)
    } finally {
      liveBusy = false
      refreshLive()
    }
  }
  $('liveScreenToggle').onchange = async () => {
    const want = $('liveScreenToggle').checked
    liveBusy = true
    refreshLive()
    try {
      const next = await call('liveScreenShare', { enabled: want, consent: want })
      if (next) liveState = { ...liveState, ...next, paused: sanitizeLivePaused(next.paused) }
    } catch (e) {
      $('liveScreenToggle').checked = false
      report(e)
    } finally {
      liveBusy = false
      refreshLive()
    }
  }
  $('liveInterrupt').onclick = () => {
    const playedMs = liveAudio.playedMs()
    if (liveState.sessionId && liveState.turnId) blockedAudioTurn = `${liveState.sessionId}:${liveState.turnId}`
    liveAudio.stop()
    call('liveInterrupt', { playedMs }).catch(report)
  }
  $('panelLive').onclick = () => {
    if (liveState.speaking) {
      const playedMs = liveAudio.playedMs()
      if (liveState.sessionId && liveState.turnId) blockedAudioTurn = `${liveState.sessionId}:${liveState.turnId}`
      liveAudio.stop()
      call('liveInterrupt', { playedMs }).catch(report)
      return
    }
    if (!settingsOpen) showSettings()
    $('liveBox').open = true
    warmLocalLiveModel()
    $('liveBox').scrollIntoView({ block: 'center' })
  }
  $('setupVoice').onclick = openSpeechSetup
  $('micDevice').onchange = () => {
    micDeviceId = $('micDevice').value
    saveMicDeviceId(micDeviceId)
    if ($('liveMicDevice')) $('liveMicDevice').value = micDeviceId
    if (liveState.ready) void reopenLiveMic()
  }
  $('liveMicDevice').onchange = () => {
    micDeviceId = $('liveMicDevice').value
    saveMicDeviceId(micDeviceId)
    if ($('micDevice')) $('micDevice').value = micDeviceId
    if (liveState.ready) void reopenLiveMic()
  }
  for (const [id, key] of [
    ['liveMicAec', 'echoCancellation'],
    ['liveMicNs', 'noiseSuppression'],
    ['liveMicAgc', 'autoGainControl'],
  ]) {
    if (!$(id)) continue
    $(id).onchange = () => {
      liveMicPrefs = { ...liveMicPrefs, [key]: $(id).checked }
      pushLiveMicPrefs({ restart: true })
    }
  }
  for (const [id, key] of [
    ['liveMicBargeIn', 'bargeIn'],
    ['liveMicHotwords', 'hotwordsEnabled'],
  ]) {
    if (!$(id)) continue
    $(id).onchange = () => {
      liveMicPrefs = { ...liveMicPrefs, [key]: $(id).checked }
      pushLiveMicPrefs()
    }
  }
  if ($('liveMicSensitivity')) {
    $('liveMicSensitivity').onchange = () => {
      liveMicPrefs = { ...liveMicPrefs, sensitivity: $('liveMicSensitivity').value }
      pushLiveMicPrefs()
    }
  }
  if ($('liveMicEndpoint')) {
    $('liveMicEndpoint').onchange = () => {
      liveMicPrefs = { ...liveMicPrefs, endpointMs: Number($('liveMicEndpoint').value) || 260 }
      pushLiveMicPrefs()
    }
  }
  if ($('liveMicTestBtn')) {
    $('liveMicTestBtn').onclick = async () => {
      if (!liveState.ready) return report('请先连接本地实时语音，再测试麦克风')
      const next = !liveMicTestActive
      try {
        const res = await call('liveMicTest', { active: next })
        liveMicTestActive = res?.active === true
        $('liveMicTestBtn').textContent = liveMicTestActive ? '停止测试' : '测试麦克风'
        if ($('liveMicTestResult')) {
          $('liveMicTestResult').textContent = liveMicTestActive ? '请对着麦克风说一句话…' : ''
        }
      } catch (e) {
        report(e)
      }
    }
  }
  $('voiceTriggerMode').onchange = () => {
    if (pttController.isActive()) void pttController.cancel('mode-change')
    voiceTriggerMode = $('voiceTriggerMode').value === 'ptt' ? 'ptt' : 'toggle'
    saveVoiceTriggerMode(voiceTriggerMode)
    notice()
    refresh()
    launch?.refresh(caps)
  }
  $('globalPttEnabled').onchange = () => {
    shortcutErrorText = ''
    call('setShortcuts', { globalPttEnabled: $('globalPttEnabled').checked })
      .then((res) => {
        syncShortcutsPayload(res)
        if (res && res.ok === false && res.errors) {
          const first = Object.values(res.errors)[0]
          if (first?.message) {
            shortcutErrorText = t(first.message)
            refreshShortcuts()
          }
        }
      })
      .catch(report)
  }
  for (const btn of document.querySelectorAll('.shortcutBtn')) {
    btn.onclick = () => {
      const slot = btn.dataset.shortcutSlot
      shortcutErrorText = ''
      setRecordingSlot(recordingShortcutSlot === slot ? null : slot)
      refreshShortcuts()
    }
  }
  $('resetShortcuts').onclick = () => {
    setRecordingSlot(null)
    shortcutErrorText = ''
    call('resetShortcuts')
      .then((res) => syncShortcutsPayload(res))
      .catch(report)
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (!recordingShortcutSlot || !settingsOpen) return
      e.preventDefault()
      e.stopPropagation()
      const slot = recordingShortcutSlot
      const st = currentShortcutsState()
      const { modifierOnly, accelerator } = acceleratorFromKeyEvent(e, st.platform)
      if (modifierOnly) return
      const single = validateShortcut(accelerator, { platform: st.platform, slot })
      if (!single.ok) {
        setRecordingSlot(null)
        shortcutErrorText = t(single.message)
        refreshShortcuts()
        return
      }
      const nextMap = { ...st.values, [slot]: single.normalized }
      const activeSlots = st.controlNumbersSupported ? SHORTCUT_SLOTS : VISIBLE_SHORTCUT_SLOTS
      const mapCheck = validateShortcutMap(nextMap, {
        platform: st.platform,
        activeSlots,
        globalPttEnabled: st.globalPttEnabled || slot === 'globalPtt',
        reservedExternal: caps.hotkey ? [caps.hotkey] : [],
      })
      if (!mapCheck.ok) {
        setRecordingSlot(null)
        shortcutErrorText = t(mapCheck.errors[slot]?.message || '与其他快捷操作快捷键冲突，请选择不同按键组合')
        refreshShortcuts()
        return
      }
      setRecordingSlot(null)
      shortcutErrorText = ''
      call('setShortcuts', { shortcuts: { [slot]: single.normalized } })
        .then((res) => {
          syncShortcutsPayload(res)
          if (res && res.ok === false) {
            const first = res.errors?.[slot] || Object.values(res.errors || {})[0]
            shortcutErrorText = t(first?.message || res.error || '与其他快捷操作快捷键冲突，请选择不同按键组合')
            refreshShortcuts()
          }
        })
        .catch((err) => {
          shortcutErrorText = t(err?.message || String(err))
          refreshShortcuts()
        })
    },
    true,
  )
  document.addEventListener('pointerdown', (e) => {
    if (recordingShortcutSlot && !(e.target instanceof Element && e.target.closest('.shortcutBtn'))) {
      setRecordingSlot(null)
      refreshShortcuts()
    }
  })
  const updateTrayPref = (patch) => {
    call('setTrayPreferences', patch)
      .then((next) => {
        if (next) {
          caps.tray = next
          refreshTray()
          launch?.refresh(caps)
        }
      })
      .catch(report)
  }
  $('trayEnabled').onchange = () => updateTrayPref({ trayEnabled: $('trayEnabled').checked })
  $('openAtLogin').onchange = () => updateTrayPref({ openAtLogin: $('openAtLogin').checked })
  $('listenOnReveal').onchange = () => updateTrayPref({ listenOnReveal: $('listenOnReveal').checked })
  window.addEventListener('blur', () => {
    if (recordingShortcutSlot) {
      setRecordingSlot(null)
      refreshShortcuts()
    }
    if (pttController.isActive()) void pttController.cancel('blur')
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pttController.isActive()) void pttController.cancel('hidden')
  })
  window.addEventListener('pagehide', () => {
    if (pttController.isActive()) void pttController.cancel('pagehide')
  })
  window.addEventListener('keyup', (e) => {
    if (pttController.triggerKind() === 'key') void pttController.release('key', e.code)
  })
  async function syncSpeechPrefs({ nextPack, nextLanguage, nextHotwords } = {}) {
    speechWarmup = $('speechWarmup').checked && !caps.speechWarmupDisabledByEnv
    const ttsEnabled = $('ttsEnabled').checked
    const ttsHeadphones = ttsEnabled && $('ttsHeadphones').checked
    if ($('ttsMode')) ttsMode = normalizeTtsModeValue($('ttsMode').value)
    if ($('ttsNeuralModel')) ttsNeuralModel = normalizeTtsNeuralModelValue($('ttsNeuralModel').value)
    if ($('ttsNeuralDevice')) ttsNeuralDevice = normalizeTtsNeuralDeviceValue($('ttsNeuralDevice').value)
    if ($('ttsReferenceAudio')) ttsReferenceAudio = $('ttsReferenceAudio').value.trim()
    if ($('ttsReferenceText')) ttsReferenceText = $('ttsReferenceText').value.trim()
    if (nextLanguage !== undefined) {
      speechLanguage = nextLanguage
      if (speechPack !== 'qwen3' || !supportsSpeechLanguage(speechPack)) {
        speechPack = supportsSpeechLanguage('zh-en') ? 'zh-en' : 'multilingual'
      }
    }
    if (nextPack !== undefined) {
      speechPack = nextPack
      if (!supportsSpeechLanguage(speechPack)) speechLanguage = en ? 'en' : 'zh'
    }
    if (nextHotwords !== undefined) {
      speechHotwords = String(nextHotwords).trim()
    }
    if (nextPack !== undefined || nextLanguage !== undefined) {
      launch?.stopCheck()
      voiceError = ''
      voiceState = 'idle'
      $('launchMirrorOption').hidden = $('mirrorOption').hidden = true
    }
    try {
      localStorage.setItem('speechWarmup', speechWarmup ? 'on' : 'off')
      localStorage.setItem('ttsEnabled', ttsEnabled ? 'on' : 'off')
      localStorage.setItem('ttsHeadphones', ttsHeadphones ? 'on' : 'off')
      localStorage.setItem('ttsMode', ttsMode)
      localStorage.setItem('ttsNeuralModel', ttsNeuralModel)
      localStorage.setItem('ttsNeuralDevice', ttsNeuralDevice)
      localStorage.setItem('ttsReferenceAudio', ttsReferenceAudio)
      localStorage.setItem('ttsReferenceText', ttsReferenceText)
      localStorage.setItem('speechPack', speechPack)
      localStorage.setItem('speechLanguage', speechLanguage)
      localStorage.setItem('speechHotwords', speechHotwords)
    } catch {}
    try {
      const updated = await call('setSpeechPrefs', {
        speechWarmup,
        ttsEnabled,
        ttsHeadphones,
        ttsMode,
        ttsNeuralModel,
        ttsNeuralDevice,
        ttsReferenceAudio,
        ttsReferenceText,
        speechPack,
        speechLanguage,
        speechHotwords,
        language: lang,
      })
      if (updated?.tts) ttsState = { ...ttsState, ...updated.tts }
      if (typeof updated?.speechWarmup === 'boolean') speechWarmup = updated.speechWarmup
      if (typeof updated?.voice === 'boolean') caps.voice = updated.voice
      if (updated?.speechPack) speechPack = caps.speechPack = updated.speechPack
      if (updated?.speechLanguage) speechLanguage = caps.speechLanguage = updated.speechLanguage
      if (typeof updated?.speechHotwords === 'string') speechHotwords = caps.speechHotwords = updated.speechHotwords
      if (Array.isArray(updated?.speechPacks)) caps.speechPacks = updated.speechPacks
      if ('voiceSource' in (updated ?? {})) caps.voiceSource = updated.voiceSource
      if (nextPack !== undefined || nextLanguage !== undefined) voiceState = caps.voice ? 'ready' : 'idle'
    } catch (e) {
      report(e)
    } finally {
      refreshVoice()
      refresh()
    }
  }
  $('speechWarmup').onchange = () => syncSpeechPrefs()
  $('ttsEnabled').onchange = () => syncSpeechPrefs()
  $('ttsHeadphones').onchange = () => syncSpeechPrefs()
  if ($('ttsMode')) $('ttsMode').onchange = () => syncSpeechPrefs()
  if ($('ttsNeuralModel')) $('ttsNeuralModel').onchange = () => syncSpeechPrefs()
  if ($('ttsNeuralDevice')) $('ttsNeuralDevice').onchange = () => syncSpeechPrefs()
  if ($('ttsReferenceAudio')) $('ttsReferenceAudio').onchange = () => syncSpeechPrefs()
  if ($('ttsReferenceText')) $('ttsReferenceText').onchange = () => syncSpeechPrefs()
  if ($('ttsNeuralRetry')) {
    $('ttsNeuralRetry').onclick = async () => {
      const button = $('ttsNeuralRetry')
      button.disabled = true
      button.textContent = pick('Checking…', '检测中…', 'Comprobando…')
      try {
        const updated = await call('ttsNeuralProbe')
        if (updated && typeof updated === 'object') ttsState = { ...ttsState, ...updated }
      } catch (e) {
        report(e)
      } finally {
        button.disabled = false
        button.textContent = pick('Check local engine', '检测本地引擎', 'Comprobar motor local')
        refreshSpeechPrefs()
      }
    }
  }
  if ($('ttsNeuralNote')) {
    $('ttsNeuralNote').textContent = pick(
      'StreamVox runs as an isolated local Python process. Only Apache-2.0 models are offered; weights download from ModelScope on first use. If StreamVox is missing or fails, Auto mode falls back to the system voice.',
      'StreamVox 以隔离的本地 Python 进程运行，仅列出 Apache-2.0 模型；首次使用会从 ModelScope 下载权重。未安装或出错时，“自动”模式会回退系统语音。',
      'StreamVox se ejecuta como un proceso local aislado de Python. Solo se ofrecen modelos Apache-2.0; los pesos se descargan de ModelScope la primera vez. Si falta o falla, el modo Automático usa la voz del sistema.',
    )
  }
  if ($('mossVlEndpoint')) $('mossVlEndpoint').onchange = () => syncMossVlConfig()
  if ($('mossVlFps')) $('mossVlFps').onchange = () => syncMossVlConfig()
  if ($('mossVlPrompt')) $('mossVlPrompt').onchange = () => syncMossVlConfig()
  if ($('mossVlToggle')) $('mossVlToggle').onclick = () => void toggleMossVl()
  if ($('mossVlHealthBtn')) $('mossVlHealthBtn').onclick = () => void checkMossVlHealth()
  if ($('mossVlAskBtn')) $('mossVlAskBtn').onclick = () => void askMossVl()
  if ($('mossVlAskInput')) {
    $('mossVlAskInput').onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        void askMossVl()
      }
    }
  }
  $('speechLanguage').onchange = () => syncSpeechPrefs({ nextLanguage: $('speechLanguage').value })
  let hotwordsTimer = null
  const scheduleHotwordsSync = (value) => {
    clearTimeout(hotwordsTimer)
    hotwordsTimer = setTimeout(() => {
      hotwordsTimer = null
      if (String(value).trim() !== speechHotwords) syncSpeechPrefs({ nextHotwords: value })
    }, 300)
  }
  if ($('speechHotwords')) {
    $('speechHotwords').oninput = () => scheduleHotwordsSync($('speechHotwords').value)
    $('speechHotwords').onchange = () => {
      clearTimeout(hotwordsTimer)
      syncSpeechPrefs({ nextHotwords: $('speechHotwords').value })
    }
  }
  if ($('launchSpeechHotwords')) {
    $('launchSpeechHotwords').oninput = () => scheduleHotwordsSync($('launchSpeechHotwords').value)
    $('launchSpeechHotwords').onchange = () => {
      clearTimeout(hotwordsTimer)
      syncSpeechPrefs({ nextHotwords: $('launchSpeechHotwords').value })
    }
  }
  $('launchSpeechLang').onchange = () => syncSpeechPrefs({ nextLanguage: $('launchSpeechLang').value })
  $('speechPack').onchange = () => syncSpeechPrefs({ nextPack: $('speechPack').value })
  $('launchSpeechPack').onchange = () => syncSpeechPrefs({ nextPack: $('launchSpeechPack').value })
  $('advanced').ontoggle = () => {
    if ($('advanced').open) refreshMicDevices()
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', refreshMicDevices)
  refreshMicDevices()
  async function installVoice(mode) {
    if (voiceState === 'loading' || voiceState === 'importing') return
    const offline = mode === 'offline' || (mode === 'watch' && caps.voiceImporting)
    voiceProgress = mode === 'watch' ? caps.voiceDownload : ''
    voiceError = ''
    $('launchMirrorOption').hidden = $('mirrorOption').hidden = true
    voiceState = offline ? 'importing' : 'loading'
    refreshVoice()
    if (settingsOpen) $('voiceNote').scrollIntoView({ block: 'nearest' })
    try {
      const info = await call(mode === 'offline' ? 'importVoice' : 'installVoice', { mode, pack: speechPack })
      if (info.canceled) {
        voiceState = 'idle'
        return
      }
      caps.voice = info.voice
      if (info.speechPacks) caps.speechPacks = info.speechPacks
      caps.voiceSource = info.voiceSource ?? caps.voiceSource
      voiceState = info.voice ? 'ready' : 'failed'
      $('launchMirrorOption').hidden = $('mirrorOption').hidden = !info.offerMirrors
    } catch (error) {
      voiceError = error.message
      voiceState = offline ? 'importFailed' : 'failed'
    } finally {
      refreshVoice()
      refresh()
    }
  }
  $('launchImportVoice').onclick = $('importVoice').onclick = () => installVoice('offline')
  $('launchVoice').onclick = $('downloadVoice').onclick = () => installVoice()
  $('launchMirrorRetry').onclick = $('mirrorRetry').onclick = () => installVoice('mirrors')
  if (caps.voiceDownload != null || caps.voiceImporting) void installVoice('watch')
}
setupLab(
  () => {
    if (['running', 'thinking'].includes(phase) && !walkthroughState?.active) call('pause')
  },
  (a) => {
    if (native && a) call('anchors', a)
  },
)
$('compose').onsubmit = (e) => {
  e.preventDefault()
  submit(field.value)
}
field.oninput = refresh
$('apply').onclick = async () => {
  $('apply').disabled = true
  try {
    const choice = $('mode').value
    const verifyGoal = !$('verifyGoalBox').hidden && $('verifyGoal').checked
    const localAx = !$('localAxBox').hidden && !$('localAx').disabled && $('localAx').checked
    const axTree = !$('axBox').hidden && !$('axTree').disabled && $('axTree').checked
    const continuous = !verifyGoal && canRunSteps() && $('continuous').checked
    const brain = $('brainBox').hidden ? 'single' : $('brain').value
    const rawPolicy = !$('askPolicyBox').hidden ? $('askPolicy').value : 'always'
    const canDualTurbo = brain !== 'dual' || (choice !== 'valen' && !!caps.fastDecider)
    const askPolicy = !canDualTurbo && rawPolicy === 'turbo' ? 'auto' : rawPolicy
    await call('configure', {
      displayId: selectedDisplayId,
      region,
      moveTakeover: !$('moveTakeoverBox').hidden && $('moveTakeover').checked,
      backgroundBrowser: !$('backgroundBrowserBox').hidden && $('backgroundBrowser').checked,
      localOcr: !$('ocrBox').hidden && $('localOcr').checked,
      quick: $('quick').checked,
      desktop: $('target').value === 'desktop',
      mode: visionProfile(choice) ? 'vision' : choice,
      modelSlot: ['alternate', 'deepseek', 'gemini', 'valen', 'anthropic', 'chat', 'codex'].includes(choice)
        ? choice
        : 'primary',
      brain,
      speed: $('speed').value,
      actionSpeed: $('actionSpeed').value,
      instructions: $('instructions').value,
      privateApps: $('privateApps') ? $('privateApps').value : [],
      guide: $('guide').checked,
      askPolicy,
      localAx,
      pointAndSpeak: localAx && $('pointAndSpeak').checked,
      axTree,
      continuous,
      prelocate: !axTree && continuous && canPrelocate() && $('prelocate').checked,
      countdown: false,
      verifyGoal,
      incremental: !verifyGoal && !$('incrementalBox').hidden && $('incremental').checked,
    })
    if (!$('askPolicyBox').hidden && (askPolicy === 'always' || askPolicy === 'auto' || askPolicy === 'smart')) {
      saveAskPolicy(askPolicy)
    }
    if (!$('moveTakeoverBox').hidden)
      localStorage.setItem('moveTakeover', $('moveTakeover').checked ? 'on' : 'off')
    if ($('target').value === 'desktop') {
      try {
        localStorage.setItem('macLastDesktop', visionProfile(choice) ? 'vision' : 'local')
        if (selectedDisplayId != null && selectedDisplayId !== '') {
          localStorage.setItem('lastDisplayId', String(selectedDisplayId))
        }
      } catch {}
    }
    if (!$('launch').hidden && !cfg.desktop) launch.show(false)
  } catch (e) {
    closeSettings()
    if ($('launch').hidden) report(e)
    else {
      $('launchError').textContent = t(e.message)
      $('launchError').hidden = false
      $('launchError').scrollIntoView({ block: 'nearest' })
    }
  } finally {
    $('apply').disabled = $('target').value === 'desktop' && selectedDisplayId === ''
  }
}

function changeRoute() {
  const model = visionProfile($('mode').value)
  const vision = !!model && !model.textOnly
  if (vision) $('speed').value = 'fast'
  $('incremental').checked = $('continuous').checked = vision
  $('axTree').checked = false
  if ($('askPolicy').value === 'turbo') $('askPolicy').value = preferredAskPolicy()
  notice()
}

$('fastVoice').onclick = () => {
  if ($('fastVoice').hidden) return
  $('speed').value = 'fast'
  $('incremental').checked = true
  notice()
  $('incremental').focus({ preventScroll: true })
  $('incrementalBox').scrollIntoView({ block: 'nearest' })
}
$('localAx').onchange = notice
$('axTree').onchange = () => {
  if ($('axTree').checked) $('prelocate').checked = false
  notice()
}
for (const id of ['incremental', 'continuous']) {
  $(id).onchange = notice
}
$('speed').onchange = notice
$('actionSpeed').onchange = notice
function changeScope() {
  if (visionProfile($('mode').value)?.textOnly) $('incremental').checked = false
  revokeScopeConsent($('axTree'), $('askPolicy'), $('prelocate'), $('localAx'))
  notice()
}
$('mode').onchange = changeRoute
for (const id of ['target', 'localOcr']) $(id).onchange = changeScope
$('display').onchange = () => {
  selectedDisplayId = $('display').value
  region = null
  changeScope()
}
$('moveTakeover').onchange = notice
$('brain').onchange = () => {
  $('axTree').checked = false
  notice()
}
for (const id of ['askPolicy', 'verifyGoal', 'quick', 'backgroundBrowser']) $(id).onchange = notice
$('instructions').oninput = notice
$('guide').onchange = () => {
  $('continuous').checked = false
  $('axTree').checked = false
  if ($('askPolicy').value === 'turbo') $('askPolicy').value = preferredAskPolicy()
  notice()
}
for (const id of ['config', 'more']) $(id).onclick = () => showSettings()
$('connection').onclick = () => {
  if (!native || cfg.desktop) return showSettings()
  if (!settingsOpen) showSettings()
  const control = $('unlockConnection').hidden ? $('provider') : $('unlockConnection')
  $('modelHelp').open = true
  showSettingsTab('model', control.id)
}
$('guideDesktop').onclick = () => {
  if (!native || cfg.desktop) return
  if (!settingsOpen) showSettings(true)
  $('target').value = 'desktop'
  $('mode').value = 'local'
  $('guide').checked = true
  $('localOcr').checked = false
  $('modelHelp').open = false
  $('advanced').open = true
  notice()
  showSettingsTab('control', 'guide')
}
$('runDemo').onclick = () => {
  if ($('runDemo').hidden || $('runDemo').disabled || cfg.desktop || cfg.mode !== 'local') return
  closeSettings()
  const sunset = document.querySelector('.poster').dataset.theme !== 'dusk'
  const theme = t(sunset ? '把配色换成日落' : '把配色换成森林')
  const title = t(sunset ? '把标题改成 Golden Hour' : '把标题改成 Pine Trails')
  const prompt = [theme, title, t('圈出收藏按钮')].join(pick(' then ', '，然后', ' y luego '))
  // Use the ordinary local planner and practice cursor. Leave any draft in the input intact.
  call('submit', prompt).catch(report)
}
$('computer').onclick = () => showSettings(true)
$('crop').onclick = async () => {
  $('crop').disabled = true
  try {
    const label = displayShortName(caps.displays, selectedDisplayId)
    const selected = await call('selectRegion', {
      language: lang,
      displayId: selectedDisplayId,
      label,
    })
    if (selected) {
      region = selected
      selectedDisplayId = selected.displayId ?? selectedDisplayId
      changeScope()
    }
  } catch (e) {
    report(e)
  } finally {
    $('crop').disabled = false
  }
}
$('fullScreen').onclick = () => {
  region = null
  changeScope()
}
$('closeSettings').onclick = () => cancelSettings()
for (const id of ['workflowsBtn', 'panelWorkflows']) {
  $(id).onclick = () => (workflowsOpen ? closeWorkflowsPanel(true) : openWorkflowsPanel('list'))
}
$('closeWorkflows').onclick = () => closeWorkflowsPanel(true)
async function startSaveLastWorkflow() {
  clearWorkflowMessages()
  try {
    const draft = await call('workflowLastDraft')
    if (!draft) throw Error('没有可保存的最近任务')
    openWorkflowEditor(draft, false)
  } catch (e) {
    if (workflowsOpen) showWorkflowError(e)
    else report(e)
  }
}
$('wfTeach').onclick = async () => {
  try {
    await call('demoStart')
    closeWorkflowsPanel()
  } catch (e) { showWorkflowError(e) }
}
$('wfFinish').onclick = async () => {
  try {
    openWorkflowEditor(await call('demoFinish'))
  } catch (e) { report(e) }
}
$('wfNewFromLast').onclick = startSaveLastWorkflow
$('saveWorkflowBtn').onclick = startSaveLastWorkflow
$('wfCancelEdit').onclick = () => {
  editingWorkflow = null
  clearWorkflowMessages()
  setWorkflowView('list')
}
$('wfSaveEdit').onclick = async () => {
  if (!editingWorkflow) return
  clearWorkflowMessages()
  try {
    editingWorkflow.name = $('wfName').value.trim()
    editingWorkflow.description = $('wfDesc').value.trim()
    await call('workflowSave', editingWorkflow)
    const list = await call('workflowList')
    if (Array.isArray(list)) workflows = list
    editingWorkflow = null
    renderWorkflowList()
    setWorkflowView('list')
    showWorkflowNotice('已保存工作流')
  } catch (e) {
    showWorkflowError(e)
  }
}
$('wfImportToggle').onclick = () => openWorkflowJsonView('import', '')
$('wfExportAll').onclick = async () => {
  clearWorkflowMessages()
  try {
    const json = await call('workflowExport', null)
    openWorkflowJsonView('export', json)
  } catch (e) {
    showWorkflowError(e)
  }
}
$('wfJsonClose').onclick = () => {
  clearWorkflowMessages()
  setWorkflowView('list')
}
$('wfJsonCopy').onclick = async () => {
  try {
    await navigator.clipboard?.writeText?.($('wfJsonArea').value)
    showWorkflowNotice('已复制无敏工作流 JSON')
  } catch {
    $('wfJsonArea').select()
  }
}
$('wfJsonImportSubmit').onclick = async () => {
  clearWorkflowMessages()
  try {
    const res = await call('workflowImport', { json: $('wfJsonArea').value })
    if (Array.isArray(res?.workflows)) workflows = res.workflows
    renderWorkflowList()
    setWorkflowView('list')
    showWorkflowNotice('已导入工作流')
  } catch (e) {
    showWorkflowError(e)
  }
}
$('wfParamCancel').onclick = () => closeWorkflowsPanel(true)
$('wfParamSubmit').onclick = async () => {
  if (!pendingWorkflowParamReq) return
  clearWorkflowMessages()
  const values = { ...pendingWorkflowParamReq.providedParams }
  for (const input of $('wfParamFields').querySelectorAll('input[data-wf-param]')) {
    const val = input.value.trim()
    if (!val) {
      input.focus()
      return showWorkflowError(`请填写参数：${input.dataset.wfParam}`)
    }
    values[input.dataset.wfParam] = val
  }
  const req = pendingWorkflowParamReq
  pendingWorkflowParamReq = null
  const needsDesktopLayout = native && cfg.desktop && workflowsOpen
  if (needsDesktopLayout) {
    workflowsOpen = false
    $('workflowsPanel').hidden = true
    await syncDesktopLayout()
  }
  try {
    const res = await call('workflowRun', {
      id: req.workflow.id,
      params: values,
      voice: req.voice,
      fromPending: true,
    })
    if (res?.status === 'started') closeWorkflowsPanel()
  } catch (e) {
    pendingWorkflowParamReq = req
    if (needsDesktopLayout) {
      workflowsOpen = true
      settlePanelMotion($('workflowsPanel'), true)
      $('workflowsPanel').hidden = false
      setWorkflowView('params')
    }
    showWorkflowError(e)
  }
}
$('forget').onclick = () => {
  closeSettings()
  call('reset')
}
$('dismiss').onclick = () => {
  if (isLivePaused()) return
  $('feedback').hidden = true
}
const approveReview = () => call('review', {
  id: reviewId,
  accept: true,
  verifyInput: !$('verifyInputOption').hidden && $('verifyInput').checked,
})
$('allow').onclick = approveReview
$('deny').onclick = () => call('review', { id: reviewId, accept: false })
$('pause').onclick = () => call('pause')
$('panelBrain').onclick = () => {
  if (!settingsOpen) showSettings()
  $('brain').focus()
}
$('panelPolicy').onchange = () => {
  if (!cfg.desktop || cfg.guide) return
  const raw = $('panelPolicy').value
  const canPanelTurbo = cfg.brain !== 'dual' || !!cfg.fastDecision
  const nextPolicy = !canPanelTurbo && raw === 'turbo' ? 'auto' : raw
  if (nextPolicy === 'always' || nextPolicy === 'auto' || nextPolicy === 'smart') saveAskPolicy(nextPolicy)
  call('configure', {
    ...cfg,
    askPolicy: nextPolicy,
    turbo: nextPolicy === 'turbo',
    autoOrdinary: nextPolicy === 'smart',
    countdown: false,
  }).catch(report)
}
$('stop').onclick = () => call('stop')
$('stopTts').onclick = () => call('stopTts').catch(report)
$('erase').onclick = () => call('erase')
$('revise').onclick = () => {
  // Prepare an explicit revision, leaving submission to the user.
  if (!field.value.startsWith(revisionPrefix)) field.value = revisionPrefix + field.value
  field.focus()
  field.setSelectionRange(field.value.length, field.value.length)
  refresh()
}
$('resume').onclick = () => call('resume')
$('liveContinue').onclick = () => {
  if (!$('liveContinue').disabled) void continueLive(pausedLiveTurn())
}
$('liveRevise').onclick = () => {
  const turn = pausedLiveTurn()
  if (!turn || $('liveRevise').disabled || spokenLiveChoice()) return
  liveRevision = turn
  if (!field.value.startsWith(revisionPrefix)) field.value = revisionPrefix + field.value
  field.focus()
  field.setSelectionRange(field.value.length, field.value.length)
  refresh()
}
$('liveStopPaused').onclick = () => {
  const turn = pausedLiveTurn()
  if (!turn) return
  const { sessionId, turnId } = turn
  call('liveDismissPaused', { sessionId, turnId }).catch(report)
}
$('mic').onclick = () => {
  if (globalPttState === 'starting' || globalPttState === 'holding') {
    void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'mic-button' }).catch(() => {})
    return
  }
  if (native && voiceTriggerMode === 'ptt') {
    if (micOn && !pttController.isActive()) call('mic', false)
    return
  }
  listen()
}
if ($('voiceIslandStop')) {
  $('voiceIslandStop').onclick = async () => {
    if (globalPttState === 'starting' || globalPttState === 'holding') {
      void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'voice-island' }).catch(() => {})
      return
    }
    if (liveState.ready || liveState.state === 'connecting') {
      if (liveBusy) return
      liveBusy = true
      liveAudio.stop()
      stopLiveMicTest()
      endMic('live')
      liveCaptionText = ''
      liveReplyText = ''
      liveDoneUntil = 0
      refreshLive()
      try {
        await call('liveStop')
      } catch (e) {
        report(e)
      } finally {
        liveBusy = false
        refreshLive()
      }
      return
    }
    if (pttController.isActive()) {
      void pttController.cancel('voice-island')
      return
    }
    if (micOn) void call('mic', false)
    else $('mic').click()
  }
}
$('mic').addEventListener('pointerdown', (e) => {
  if (!native || voiceTriggerMode !== 'ptt' || e.button !== 0 || $('mic').disabled) return
  if (globalPttState === 'starting' || globalPttState === 'holding') {
    e.preventDefault()
    void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'mic-button' }).catch(() => {})
    return
  }
  if (micOn && !pttController.isActive()) {
    e.preventDefault()
    call('mic', false)
    return
  }
  e.preventDefault()
  try {
    $('mic').setPointerCapture?.(e.pointerId)
  } catch {}
  void pttController.start('pointer', e.pointerId)
})
$('mic').addEventListener('pointerup', (e) => {
  if (pttController.triggerKind() === 'pointer') {
    e.preventDefault()
    void pttController.release('pointer', e.pointerId)
  }
})
$('mic').addEventListener('pointercancel', () => {
  if (pttController.triggerKind() === 'pointer') void pttController.cancel('pointer-cancel')
})
$('mic').addEventListener('lostpointercapture', () => {
  if (pttController.triggerKind() === 'pointer') void pttController.cancel('pointer-capture-lost')
})
$('mic').addEventListener('pointermove', (e) => {
  if (pttController.triggerKind() === 'pointer') pttController.handlePointerMove(e.buttons)
})
$('mic').addEventListener('keydown', (e) => {
  if (!native || voiceTriggerMode !== 'ptt' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('mic').disabled) return
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault()
    if (globalPttState === 'starting' || globalPttState === 'holding') {
      void call('globalPttEvent', { action: 'cancel', pttId: activeGlobalPttId, reason: 'mic-button' }).catch(() => {})
      return
    }
    if (micOn && !pttController.isActive()) {
      call('mic', false)
      return
    }
    void pttController.start('key', e.code)
  }
})
$('leave').onclick = () => call('exit')
for (const id of ['quit', 'minimize', 'maximize']) $(id).onclick = () => call(id)
for (const b of $('ideas').children) b.onclick = () => submit(b.dataset.prompt)
document.addEventListener('pointerdown', (e) => {
  if (
    settingsOpen &&
    !e.target.closest('#settings,#config,#connection,#computer,#more,#launchSettings,#panelBrain,#panelLive,#updateBadge')
  )
    cancelSettings()
  if (
    workflowsOpen &&
    !e.target.closest('#workflowsPanel,#workflowsBtn,#panelWorkflows,#saveWorkflowBtn')
  )
    closeWorkflowsPanel()
})
const liquidGlass = initLiquidGlassTheme()
if ($('glassTheme')) {
  $('glassTheme').checked = liquidGlass.enabled()
  $('glassTheme').onchange = (event) => liquidGlass.setEnabled(event.target.checked)
}
refresh()
document.body.dataset.ready = 'yes'
