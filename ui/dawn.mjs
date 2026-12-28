// SIDiver × Dawn interaction layer.
// Original, dependency-free implementation of the interaction patterns that fit
// SIDiver best, studied from DawnUI (https://github.com/csuyincs-creator/dawnui).
// DawnUI is licensed under PolyForm Noncommercial 1.0.0:
// Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
// See licenses/DawnUI-LICENSE.md. No DawnUI source files are bundled.

const docEl = document.documentElement
const SVG_NS = 'http://www.w3.org/2000/svg'
const $ = (id) => document.getElementById(id)
const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function currentLang() {
  const value = String(docEl.lang || 'zh').toLowerCase()
  if (value.startsWith('zh')) return 'zh'
  if (value.startsWith('es')) return 'es'
  return 'en'
}
function tr(zh, en, es = en) {
  const lang = currentLang()
  return lang === 'zh' ? zh : lang === 'es' ? es : en
}
function reducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
function isCompactDesktop() {
  return document.body.classList.contains('desktop') && !document.body.classList.contains('trial-floating')
}
function visible(el) {
  return Boolean(el && !el.hidden && !el.disabled && el.getClientRects().length)
}

const ICON_PATHS = {
  command: '<path d="M9 6V5a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  workflow: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 6h8M7 8l4 8M17 8l-4 8"/>',
  globe: '<circle cx="12" cy="12" r="8.3"/><path d="M3.7 12h16.6M12 3.7c2.5 2.3 3.9 5 3.9 8.3s-1.4 6-3.9 8.3c-2.5-2.3-3.9-5-3.9-8.3s1.4-6 3.9-8.3Z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.8"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  home: '<path d="m4 11 8-6.5 8 6.5v8.5a.6.6 0 0 1-.6.6H15v-6H9v6H4.6a.6.6 0 0 1-.6-.6z"/>',
  desktop: '<rect x="3" y="4" width="18" height="12" rx="1.8"/><path d="M8 20h8M12 16v4"/>',
  play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5Z"/>',
  update: '<path d="M12 3v11M7.5 10 12 14.5 16.5 10M5 20h14"/>',
  check: '<path d="M5 12.6 9.4 17 19 7.2"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>',
  clock: '<circle cx="12" cy="12" r="8.3"/><path d="M12 7.5V12l3 1.8"/>',
  slash: '<path d="M15.5 4 8.5 20"/>',
  arrow: '<path d="M5 12h13M13 7l5 5-5 5"/>',
}
function iconSvg(name, size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.command}</svg>`
}

/* ── Toasts (DawnUI toast-stack) ───────────────────────────────────────── */
let toastHost = null
function ensureToastHost() {
  if (toastHost && toastHost.isConnected) return toastHost
  toastHost = document.createElement('div')
  toastHost.className = 'dawnToasts'
  toastHost.dataset.dawnLayer = 'toasts'
  toastHost.setAttribute('role', 'status')
  toastHost.setAttribute('aria-live', 'polite')
  document.body.append(toastHost)
  return toastHost
}
function toast(text) {
  if (!text || isCompactDesktop()) return
  if (reducedMotion()) return
  const host = ensureToastHost()
  const node = document.createElement('div')
  node.className = 'dawnToast'
  node.innerHTML = `<span class="dawnToastGlyph">${iconSvg('check', 11)}</span><span></span>`
  node.lastElementChild.textContent = text
  host.prepend(node)
  while (host.children.length > 3) host.lastElementChild.remove()
  let gone = false
  const dismiss = () => {
    if (gone) return
    gone = true
    node.classList.add('isOut')
    setTimeout(() => node.remove(), 260)
  }
  node.addEventListener('click', dismiss)
  setTimeout(dismiss, 2600)
}

/* ── Tapered elastic settings tab ink (DawnUI gooey-tab-bar) ────────────── */
let tabResizeBound = false
function ensureTabInk(tabs) {
  if (!tabs) return null
  let ink = tabs.querySelector(':scope > .dawnTabInk')
  if (!ink) {
    ink = document.createElement('span')
    ink.className = 'dawnTabInk dawnTabFirst'
    ink.setAttribute('aria-hidden', 'true')
    tabs.prepend(ink)
  }
  if (!tabResizeBound) {
    tabResizeBound = true
    window.addEventListener('resize', () => schedule(() => syncTabInk({ animate: true })))
  }
  return ink
}
function syncTabInk({ animate = true } = {}) {
  const settings = $('settings')
  const tabs = settings?.querySelector('.atlTabs')
  if (!tabs) return
  const ink = ensureTabInk(tabs)
  if (!ink) return
  const active = tabs.querySelector('.atlTab[aria-selected="true"]')
  if (!active || settings.hidden || !tabs.clientHeight || !active.offsetHeight) {
    ink.style.opacity = '0'
    return
  }
  const first = ink.style.opacity !== '1' || !animate
  if (first) ink.classList.add('dawnTabFirst')
  ink.style.top = active.offsetTop + 'px'
  ink.style.bottom = Math.max(0, tabs.clientHeight - active.offsetTop - active.offsetHeight) + 'px'
  ink.style.left = active.offsetLeft + 'px'
  ink.style.right = Math.max(0, tabs.clientWidth - active.offsetLeft - active.offsetWidth) + 'px'
  ink.style.opacity = '1'
  if (first) {
    // Two frames so the first paint lands before transitions are re-enabled.
    requestAnimationFrame(() => requestAnimationFrame(() => ink.classList.remove('dawnTabFirst')))
  }
}
function replaySettingsPanel() {
  const settings = $('settings')
  const body = settings?.querySelector('.atlSettingsBody')
  if (!body || settings.hidden) return
  const tab = settings.dataset.tab || 'quick'
  const items = [...body.children].filter((el) => el instanceof HTMLElement && el.dataset.at === tab)
  items.forEach((el, index) => el.style.setProperty('--dawn-i', String(Math.min(index, 6))))
  body.classList.remove('dawnSwap')
  if (reducedMotion()) return
  void body.offsetWidth
  body.classList.add('dawnSwap')
  clearTimeout(replaySettingsPanel.timer)
  replaySettingsPanel.timer = setTimeout(() => body.classList.remove('dawnSwap'), 600)
}

/* ── Magnetic tilt / soft-surface cards ────────────────────────────────── */
const tilt = { target: null, event: null, frame: 0 }
function applyTilt() {
  tilt.frame = 0
  const target = tilt.target
  const event = tilt.event
  if (!target || !event || !target.isConnected) return
  const rect = target.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  target.style.setProperty('--dawn-rx', ((px - 0.5) * 3.2).toFixed(2) + 'deg')
  target.style.setProperty('--dawn-ry', (-(py - 0.5) * 2.4).toFixed(2) + 'deg')
  target.style.setProperty('--dawn-mx', (px * 100).toFixed(1) + '%')
  target.style.setProperty('--dawn-my', (py * 100).toFixed(1) + '%')
}
function resetTilt(target = tilt.target) {
  tilt.target = null
  tilt.event = null
  if (!target) return
  for (const prop of ['--dawn-rx', '--dawn-ry', '--dawn-mx', '--dawn-my']) target.style.removeProperty(prop)
}
function installTilt() {
  if (docEl.dataset.dawnTilt === '1') return
  docEl.dataset.dawnTilt = '1'
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return
      const target = event.target instanceof Element ? event.target.closest('.dawnTilt') : null
      if (!target) {
        if (tilt.target) resetTilt()
        return
      }
      if (target !== tilt.target) {
        if (tilt.target) resetTilt()
        tilt.target = target
      }
      tilt.event = event
      if (!tilt.frame) tilt.frame = requestAnimationFrame(applyTilt)
    },
    { passive: true },
  )
  document.addEventListener('pointerleave', () => resetTilt(), { passive: true })
  document.addEventListener('pointercancel', () => resetTilt(), { passive: true })
  window.addEventListener('blur', () => resetTilt())
}
function decorateCards() {
  for (const el of document.querySelectorAll('.sdAction, .sdQuietBtn, .intentCard')) {
    if (!el.classList.contains('dawnTilt')) el.classList.add('dawnTilt')
  }
}

/* ── Elastic switches ──────────────────────────────────────────────────── */
function decorateSwitches() {
  for (const input of document.querySelectorAll('input[type="checkbox"]')) {
    if (input.id === 'panelPolicy' || input.dataset.dawnSkip !== undefined) continue
    if (!input.classList.contains('dawnSwitch')) input.classList.add('dawnSwitch')
  }
}
function decoratePolicyMenu() {
  const menu = $('panelPolicyMenu')
  if (!menu) return
  menu.querySelectorAll('.policyOption').forEach((option, index) => {
    if (!option.classList.contains('dawnPolicyOption')) option.classList.add('dawnPolicyOption')
    option.style.setProperty('--dawn-i', String(index))
  })
}

/* ── Native select option hints (DawnUI model-picker / shot-status) ────── */
const SELECT_HINTS = {
  target: {
    lab: { zh: '练习', en: 'Practice', es: 'Práctica' },
    desktop: { zh: '真实桌面', en: 'Desktop', es: 'Escritorio' },
  },
  brain: {
    single: { zh: '单模型', en: 'Single', es: 'Único' },
    dual: { zh: '规划 + 执行', en: 'Plan + act', es: 'Plan + act' },
  },
  mode: {
    local: { zh: '离线 · 零密钥', en: 'Offline · no key', es: 'Sin conexión' },
    deepseek: { zh: 'DeepSeek', en: 'DeepSeek', es: 'DeepSeek' },
    gemini: { zh: 'Gemini', en: 'Gemini', es: 'Gemini' },
    'qwen-live': { zh: 'Qwen Live', en: 'Qwen Live', es: 'Qwen Live' },
    valen: { zh: 'Valen', en: 'Valen', es: 'Valen' },
    vision: { zh: '看屏 · 视觉', en: 'Vision', es: 'Visión' },
    anthropic: { zh: 'Claude', en: 'Claude', es: 'Claude' },
    chat: { zh: '兼容', en: 'Compat', es: 'Compat' },
    codex: { zh: 'Codex', en: 'Codex', es: 'Codex' },
  },
  provider: {
    openai: { zh: 'OpenAI', en: 'OpenAI', es: 'OpenAI' },
    deepseek: { zh: 'DeepSeek', en: 'DeepSeek', es: 'DeepSeek' },
    gemini: { zh: 'Gemini', en: 'Gemini', es: 'Gemini' },
    anthropic: { zh: 'Claude', en: 'Claude', es: 'Claude' },
    openrouter: { zh: '聚合', en: 'Router', es: 'Router' },
    nvidia: { zh: 'NIM', en: 'NIM', es: 'NIM' },
    ollama: { zh: '本机', en: 'Local', es: 'Local' },
    lmstudio: { zh: '本机', en: 'Local', es: 'Local' },
    codex: { zh: 'CLI', en: 'CLI', es: 'CLI' },
    proxy: { zh: '自定义', en: 'Custom', es: 'Personal' },
  },
  apiProtocol: {
    responses: { zh: 'Responses', en: 'Responses', es: 'Responses' },
    chat: { zh: '聊天补全', en: 'Chat', es: 'Chat' },
  },
  launchCustomProtocol: {
    responses: { zh: 'Responses', en: 'Responses', es: 'Responses' },
    chat: { zh: '聊天补全', en: 'Chat', es: 'Chat' },
  },
  liveProvider: {
    gemini: { zh: 'Gemini', en: 'Gemini', es: 'Gemini' },
    openai: { zh: 'OpenAI', en: 'OpenAI', es: 'OpenAI' },
    qwen: { zh: 'Qwen', en: 'Qwen', es: 'Qwen' },
  },
  liveSpeed: {
    default: { zh: '标准', en: 'Standard', es: 'Estándar' },
    fastest: { zh: '极速', en: 'Fastest', es: 'Máxima' },
  },
  liveVoice: {
    alloy: { zh: '平衡', en: 'Neutral', es: 'Neutral' },
    ash: { zh: '清晰', en: 'Clear', es: 'Clara' },
    ballad: { zh: '柔和', en: 'Soft', es: 'Suave' },
    coral: { zh: '温暖', en: 'Warm', es: 'Cálida' },
    echo: { zh: '沉稳', en: 'Deep', es: 'Grave' },
    marin: { zh: '自然', en: 'Natural', es: 'Natural' },
    sage: { zh: '通透', en: 'Crisp', es: 'Nítida' },
    shimmer: { zh: '明亮', en: 'Bright', es: 'Brillante' },
    verse: { zh: '流畅', en: 'Expressive', es: 'Expresiva' },
    cedar: { zh: '厚实', en: 'Rich', es: 'Profunda' },
  },
  speechLanguage: {
    zh: { zh: '中文', en: '中文', es: '中文' },
    en: { zh: 'English', en: 'English', es: 'English' },
    bn: { zh: 'Bengali', en: 'Bengali', es: 'Bengali' },
    hi: { zh: 'Hindi', en: 'Hindi', es: 'Hindi' },
    pl: { zh: 'Polski', en: 'Polski', es: 'Polski' },
    auto: { zh: '自动', en: 'Auto', es: 'Auto' },
  },
  launchSpeechLang: {
    zh: { zh: '中文', en: '中文', es: '中文' },
    en: { zh: 'English', en: 'English', es: 'English' },
    bn: { zh: 'Bengali', en: 'Bengali', es: 'Bengali' },
    hi: { zh: 'Hindi', en: 'Hindi', es: 'Hindi' },
    pl: { zh: 'Polski', en: 'Polski', es: 'Polski' },
    auto: { zh: '自动', en: 'Auto', es: 'Auto' },
  },
  speechPack: {
    'zh-en': { zh: '中英双语', en: 'ZH + EN', es: 'ZH + EN' },
    qwen3: { zh: 'Qwen3', en: 'Qwen3', es: 'Qwen3' },
    multilingual: { zh: '多语种', en: 'Multilingual', es: 'Multiidioma' },
  },
  launchSpeechPack: {
    'zh-en': { zh: '中英双语', en: 'ZH + EN', es: 'ZH + EN' },
    qwen3: { zh: 'Qwen3', en: 'Qwen3', es: 'Qwen3' },
    multilingual: { zh: '多语种', en: 'Multilingual', es: 'Multiidioma' },
  },
  voiceTriggerMode: {
    toggle: { zh: '按一下开关', en: 'Tap to toggle', es: 'Toque para alternar' },
    ptt: { zh: '按住说话', en: 'Push to talk', es: 'Mantener para hablar' },
  },
  ttsMode: {
    auto: { zh: '自动选择', en: 'Auto', es: 'Auto' },
    streamvox: { zh: 'StreamVox', en: 'StreamVox', es: 'StreamVox' },
    system: { zh: '系统语音', en: 'System voice', es: 'Voz del sistema' },
  },
  ttsNeuralDevice: {
    auto: { zh: '自动', en: 'Auto', es: 'Auto' },
    cpu: { zh: 'CPU', en: 'CPU', es: 'CPU' },
    gpu: { zh: 'GPU', en: 'GPU', es: 'GPU' },
  },
  mossVlFps: {
    1: { zh: '1 FPS', en: '1 FPS', es: '1 FPS' },
    2: { zh: '2 FPS', en: '2 FPS', es: '2 FPS' },
  },
  speed: {
    slow: { zh: '细致', en: 'Careful', es: 'Cuidadoso' },
    normal: { zh: '适中', en: 'Balanced', es: 'Equilibrado' },
    fast: { zh: '快速', en: 'Fast', es: 'Rápido' },
  },
  actionSpeed: {
    deliberate: { zh: '稳健', en: 'Deliberate', es: 'Prudente' },
    balanced: { zh: '均衡', en: 'Balanced', es: 'Equilibrado' },
    fast: { zh: '迅速', en: 'Fast', es: 'Rápido' },
  },
  codexEffort: {
    minimal: { zh: '极速', en: 'Minimal', es: 'Mínimo' },
    low: { zh: '快速', en: 'Low', es: 'Bajo' },
    medium: { zh: '标准', en: 'Medium', es: 'Medio' },
    high: { zh: '深入', en: 'High', es: 'Alto' },
    max: { zh: '最大', en: 'Max', es: 'Máximo' },
  },
  launchAskPolicy: {
    always: { zh: '逐步确认', en: 'Ask each', es: 'Preguntar' },
    auto: { zh: '推荐', en: 'Recommended', es: 'Recomendado' },
    smart: { zh: '逐项验证', en: 'Verified', es: 'Verificado' },
    turbo: { zh: '自动发送', en: 'Auto send', es: 'Auto' },
  },
  askPolicy: {
    always: { zh: '逐步确认', en: 'Ask each', es: 'Preguntar' },
    auto: { zh: '推荐', en: 'Recommended', es: 'Recomendado' },
    smart: { zh: '逐项验证', en: 'Verified', es: 'Verificado' },
    turbo: { zh: '自动发送', en: 'Auto send', es: 'Auto' },
  },
  panelPolicy: {
    always: { zh: '逐步确认', en: 'Ask each', es: 'Preguntar' },
    auto: { zh: '推荐', en: 'Recommended', es: 'Recomendado' },
    smart: { zh: '逐项验证', en: 'Verified', es: 'Verificado' },
    turbo: { zh: '自动发送', en: 'Auto send', es: 'Auto' },
  },
}
function decorateSelectHints() {
  const lang = currentLang()
  for (const [id, hints] of Object.entries(SELECT_HINTS)) {
    const select = $(id)
    if (!select) continue
    for (const option of select.options) {
      const hint = hints[option.value]?.[lang]
      if (hint) option.setAttribute('data-dawn-hint', hint)
      else if (option.hasAttribute('data-dawn-hint')) option.removeAttribute('data-dawn-hint')
    }
  }
}

/* ── Workflows: command search + staggered cards (DawnUI command-search) ── */
let wfInput = null
function setHidden(el, hidden) {
  if (el && el.hidden !== hidden) el.hidden = hidden
}
function updateWfSearchCopy() {
  const panel = $('workflowsPanel')
  if (!panel) return
  const input = panel.querySelector('.dawnWfSearch input')
  const empty = panel.querySelector('.dawnWfNoMatch')
  const lang = currentLang()
  if (input && input.dataset.dawnLang !== lang) {
    input.dataset.dawnLang = lang
    input.placeholder = tr('搜索工作流…', 'Search workflows…', 'Buscar flujos…')
    input.setAttribute('aria-label', tr('搜索工作流', 'Search workflows', 'Buscar flujos'))
  }
  const search = panel.querySelector('.dawnWfSearch')
  const noCards = panel.querySelectorAll('#wfList .wfCard').length === 0 || !$('wfEmpty')?.hidden
  setHidden(search, noCards)
  if (empty) {
    const text = tr('没有匹配的工作流', 'No workflows match that search', 'Ningún flujo coincide')
    if (empty.textContent !== text) empty.textContent = text
  }
}
function applyWfFilter() {
  const panel = $('workflowsPanel')
  const input = panel?.querySelector('.dawnWfSearch input')
  if (!input) return
  const query = input.value.trim().toLowerCase()
  const cards = [...(panel.querySelectorAll('#wfList .wfCard') || [])]
  let shown = 0
  cards.forEach((card, index) => {
    card.style.setProperty('--dawn-i', String(index))
    const matches = !query || card.textContent.toLowerCase().includes(query)
    setHidden(card, !matches)
    if (matches) shown += 1
  })
  const noMatch = panel.querySelector('.dawnWfNoMatch')
  setHidden(noMatch, !query || shown > 0 || !panel.querySelector('#wfEmpty')?.hidden)
  const search = panel.querySelector('.dawnWfSearch')
  setHidden(search, cards.length === 0 || !panel.querySelector('#wfEmpty')?.hidden)
}
function decorateWorkflows() {
  const panel = $('workflowsPanel')
  const view = $('wfListView')
  const list = $('wfList')
  if (!panel || !view || !list) return
  let search = view.querySelector(':scope > .dawnWfSearch')
  if (!search) {
    search = document.createElement('label')
    search.className = 'dawnWfSearch'
    search.dataset.i18nSkip = ''
    search.innerHTML = `${iconSvg('search', 14)}<input type="search" autocomplete="off" spellcheck="false" autofocus media="(min-width: 0)" /><kbd>/</kbd>`
    search.querySelector('input').removeAttribute('autofocus')
    view.prepend(search)
    wfInput = search.querySelector('input')
    wfInput.addEventListener('input', applyWfFilter)
  }
  let empty = view.querySelector(':scope > .dawnWfNoMatch')
  if (!empty) {
    empty = document.createElement('p')
    empty.className = 'dawnWfNoMatch'
    empty.dataset.i18nSkip = ''
    empty.hidden = true
    list.after(empty)
  }
  updateWfSearchCopy()
  applyWfFilter()
  // Slash focuses the workflow search whenever the panel is open.
  if (!panel.dataset.dawnSearchKey) {
    panel.dataset.dawnSearchKey = '1'
    panel.addEventListener('keydown', (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement && (target.matches('input, textarea, [contenteditable="true"]') || target.closest('input, textarea'))) return
      const input = panel.querySelector('.dawnWfSearch input')
      if (!input || input.closest('.dawnWfSearch')?.hidden) return
      event.preventDefault()
      input.focus()
    })
  }
}

/* ── Prompt composer: slash commands + recall + running morph ──────────── */
const HISTORY_KEY = 'sidiver.dawn.promptHistory'
function readHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim()).slice(0, 8) : []
  } catch {
    return []
  }
}
function rememberPrompt(value) {
  const text = String(value || '').trim()
  if (!text) return
  try {
    const list = readHistory().filter((item) => item !== text)
    list.unshift(text)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 8)))
  } catch {}
}
function playPromptIdeas() {
  const items = []
  for (const button of document.querySelectorAll('#ideas button[data-prompt]')) {
    items.push({
      label: button.textContent.trim() || button.dataset.prompt,
      desc: tr('填入输入框，可修改后再发送', 'Fills the composer — edit before sending', 'Rellena el cuadro para editar'),
      prompt: button.dataset.prompt,
      glyph: '/',
      keywords: 'idea starter prompt 快捷 指令',
    })
  }
  const extras = [
    { zh: '清除标注', en: 'Clear marks', es: 'Borrar marcas', prompt: '清除标注', glyph: '×', keywords: 'clear marks 清除 标注' },
    { zh: '还原海报', en: 'Reset poster', es: 'Restaurar póster', prompt: '还原海报', glyph: '↺', keywords: 'reset poster 还原 重置 海报' },
    { zh: '撤销', en: 'Undo', es: 'Deshacer', prompt: '撤销', glyph: '↶', keywords: 'undo 撤销 撤回' },
  ]
  for (const item of extras) {
    items.push({
      label: item[tr('zh', 'en', 'es')] || item.en,
      desc: tr('本地指令 · 直接执行', 'Local command · runs offline', 'Comando local · sin conexión'),
      prompt: item.prompt,
      glyph: item.glyph,
      keywords: item.keywords,
    })
  }
  return items
}

function installPromptComposer() {
  const form = $('compose')
  const input = $('prompt')
  if (!form || !input || form.dataset.dawnComposer === '1') return
  form.dataset.dawnComposer = '1'

  const syncHasText = () => form.classList.toggle('dawnHasText', input.value.trim().length > 0)
  const syncRunning = () => {
    const stop = $('stop')
    const pause = $('pause')
    const running = Boolean((stop && !stop.hidden) || (pause && !pause.hidden))
    form.classList.toggle('dawnRunning', running)
  }
  input.addEventListener('input', syncHasText)
  input.addEventListener('change', syncHasText)
  for (const id of ['stop', 'pause', 'submit', 'mic']) {
    const el = $(id)
    if (el) new MutationObserver(syncRunning).observe(el, { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] })
  }
  syncHasText()
  syncRunning()

  let menu = null
  let menuItems = []
  let activeIndex = -1
  let mode = null

  const closeMenu = () => {
    if (menu) menu.remove()
    menu = null
    menuItems = []
    activeIndex = -1
    mode = null
  }
  const highlight = (index) => {
    if (!menuItems.length) {
      activeIndex = -1
      return
    }
    activeIndex = (index + menuItems.length) % menuItems.length
    menuItems.forEach((item, i) => {
      const active = i === activeIndex
      item.classList.toggle('isActive', active)
      item.setAttribute('aria-selected', String(active))
    })
    menuItems[activeIndex]?.scrollIntoView({ block: 'nearest' })
  }
  const positionMenu = () => {
    if (!menu) return
    const rect = form.getBoundingClientRect()
    const width = menu.offsetWidth
    const height = menu.offsetHeight
    const left = Math.min(Math.max(8, rect.left + 4), Math.max(8, window.innerWidth - width - 8))
    const spaceBelow = window.innerHeight - rect.bottom - 10
    const top = spaceBelow >= height + 8 ? rect.bottom + 8 : Math.max(8, rect.top - height - 8)
    menu.style.left = left + 'px'
    menu.style.top = top + 'px'
  }
  const openMenu = (nextMode, items, headLabel) => {
    closeMenu()
    mode = nextMode
    menu = document.createElement('div')
    menu.className = 'dawnComposerMenu'
    menu.dataset.dawnLayer = 'composer'
    menu.setAttribute('role', 'listbox')
    menu.setAttribute('aria-label', headLabel)
    const head = document.createElement('div')
    head.className = 'dawnComposerHead'
    head.innerHTML = `<span>${esc(headLabel)}</span><span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>↵</kbd></span>`
    menu.append(head)
    if (!items.length) {
      const empty = document.createElement('div')
      empty.className = 'dawnComposerEmpty'
      empty.textContent = tr('没有匹配的指令', 'No matching command', 'Sin comandos')
      menu.append(empty)
    }
    menuItems = items.map((item, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'dawnComposerItem'
      button.setAttribute('role', 'option')
      button.setAttribute('aria-selected', 'false')
      button.dataset.dawnIndex = String(index)
      button.style.animationDelay = Math.min(index, 6) * 22 + 'ms'
      button.innerHTML = `<span class="dawnItemGlyph">${esc(item.glyph || '/')}</span><span class="dawnItemCopy"><b>${esc(item.label)}</b><small>${esc(item.desc || '')}</small></span><span class="dawnItemEnter">↵</span>`
      button.addEventListener('pointerdown', (event) => event.preventDefault())
      button.addEventListener('click', () => choose(item))
      menu.append(button)
      return button
    })
    document.body.append(menu)
    positionMenu()
    highlight(0)
  }
  const choose = (item) => {
    if (!item) return
    input.value = item.prompt
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const length = input.value.length
    try {
      input.setSelectionRange(length, length)
    } catch {}
    closeMenu()
    input.focus({ preventScroll: true })
    syncHasText()
  }
  const slashItems = (query) =>
    playPromptIdeas().filter((item) => {
      if (!query) return true
      return `${item.label} ${item.prompt} ${item.keywords || ''}`.toLowerCase().includes(query)
    })
  const openSlash = (query) => {
    const items = slashItems(query.trim().toLowerCase())
    openMenu('slash', items, tr('快捷指令', 'Quick commands', 'Comandos'))
  }
  const openHistory = () => {
    const history = readHistory()
    const items = history.map((prompt) => ({
      label: prompt,
      desc: tr('历史输入 · 回车放回输入框', 'Previous prompt · Enter to reuse', 'Indicación anterior'),
      prompt,
      glyph: '↺',
    }))
    openMenu('history', items, tr('最近输入', 'Recent prompts', 'Recientes'))
  }
  const move = (delta) => {
    if (!menuItems.length) return
    highlight((activeIndex < 0 ? 0 : activeIndex + delta + menuItems.length) % menuItems.length)
  }
  const currentItem = () => {
    if (!menuItems.length || activeIndex < 0) return null
    const index = Number(menuItems[activeIndex].dataset.dawnIndex)
    if (mode === 'slash') return slashItems(input.value.slice(1).trim().toLowerCase())[index] || null
    if (mode === 'history') return readHistory().map((prompt) => ({ prompt }))[index] || null
    return null
  }

  input.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing) return
      if (menu) {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          event.stopImmediatePropagation()
          move(1)
          return
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          event.stopImmediatePropagation()
          move(-1)
          return
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault()
          event.stopImmediatePropagation()
          const item = currentItem()
          if (item) choose(item)
          else closeMenu()
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopImmediatePropagation()
          closeMenu()
          return
        }
      }
      if (event.key === 'ArrowUp' && !input.value && !menu && readHistory().length && !isCompactDesktop()) {
        event.preventDefault()
        event.stopImmediatePropagation()
        openHistory()
      }
    },
    true,
  )
  input.addEventListener('input', () => {
    if (isCompactDesktop()) {
      closeMenu()
      return
    }
    if (mode === 'history') {
      if (input.value) closeMenu()
      return
    }
    if (input.value.startsWith('/')) openSlash(input.value.slice(1))
    else if (mode === 'slash') closeMenu()
  })
  form.addEventListener(
    'submit',
    () => {
      rememberPrompt(input.value)
      closeMenu()
      requestAnimationFrame(syncHasText)
    },
    true,
  )
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!menu) return
      const target = event.target
      if (target === input || (target instanceof Node && menu.contains(target))) return
      closeMenu()
    },
    true,
  )
  window.addEventListener('resize', () => (menu ? positionMenu() : null), { passive: true })
  window.addEventListener('scroll', () => closeMenu(), true)
}

/* ── Command palette (DawnUI command-search / quick-cut) ───────────────── */
const palette = {
  open: false,
  root: null,
  input: null,
  listEl: null,
  actions: [],
  items: [],
  active: 0,
  previousFocus: null,
}
function availableActions() {
  const actions = []
  const push = (action) => actions.push(action)
  const settings = $('settings')
  if (settings && !settings.hidden) {
    push({
      id: 'close-settings',
      group: 'navigate',
      label: tr('关闭设置', 'Close settings', 'Cerrar ajustes'),
      desc: tr('返回当前工作区', 'Back to the workspace', 'Volver al espacio de trabajo'),
      keywords: 'close settings esc 关闭 设置',
      icon: 'back',
      hint: 'Esc',
      run: () => $('closeSettings')?.click(),
    })
  } else {
    const entry = visible($('more')) ? $('more') : visible($('launchSettings')) ? $('launchSettings') : visible($('config')) ? $('config') : null
    if (entry) {
      push({
        id: 'open-settings',
        group: 'navigate',
        label: tr('打开设置', 'Open settings', 'Abrir ajustes'),
        desc: tr('模型、语音、操控与更新', 'Models, voice, control and updates', 'Modelos, voz, control y actualizaciones'),
        keywords: 'settings preferences config 设置 配置 选项',
        icon: 'settings',
        hint: 'Settings',
        run: () => entry.click(),
      })
    }
  }
  const wfPanel = $('workflowsPanel')
  if (wfPanel && !wfPanel.hidden) {
    push({
      id: 'close-workflows',
      group: 'navigate',
      label: tr('关闭工作流', 'Close workflows', 'Cerrar flujos'),
      desc: tr('收起工作流面板', 'Dismiss the workflow panel', 'Cerrar el panel'),
      keywords: 'close workflows 关闭 工作流',
      icon: 'back',
      hint: 'Esc',
      run: () => $('closeWorkflows')?.click(),
    })
  } else {
    const entry = visible($('workflowsBtn')) ? $('workflowsBtn') : visible($('panelWorkflows')) ? $('panelWorkflows') : null
    if (entry) {
      push({
        id: 'open-workflows',
        group: 'navigate',
        label: tr('打开工作流', 'Open workflows', 'Abrir flujos de trabajo'),
        desc: tr('保存、导入并运行自动化步骤', 'Save, import and run repeatable steps', 'Guardar, importar y ejecutar pasos'),
        keywords: 'workflows automation tasks 工作流 自动 任务',
        icon: 'workflow',
        hint: 'Workflows',
        run: () => entry.click(),
      })
    }
  }
  if (visible($('home'))) {
    push({
      id: 'home',
      group: 'navigate',
      label: tr('返回首页', 'Back to home', 'Volver al inicio'),
      desc: tr('回到 SIDiver 欢迎页', 'Return to the welcome screen', 'Volver a la pantalla de inicio'),
      keywords: 'home back welcome 首页 返回 欢迎',
      icon: 'home',
      hint: 'Home',
      run: () => $('home').click(),
    })
  } else if (visible($('launchBack'))) {
    push({
      id: 'back',
      group: 'navigate',
      label: tr('返回上一页', 'Go back', 'Volver'),
      desc: tr('回到启动引导', 'Back to the launch guide', 'Volver a la guía'),
      keywords: 'back launch 返回 启动',
      icon: 'back',
      hint: 'Back',
      run: () => $('launchBack').click(),
    })
  }
  if (visible($('launchPractice'))) {
    push({
      id: 'practice',
      group: 'navigate',
      label: tr('进入练习画布', 'Open practice canvas', 'Abrir lienzo de práctica'),
      desc: tr('离线体验改配色、改标题与圈选', 'Try recoloring, retitling and pointing offline', 'Probar sin conexión'),
      keywords: 'practice studio canvas 练习 画布 海报',
      icon: 'desktop',
      hint: 'Practice',
      run: () => $('launchPractice').click(),
    })
  }
  if (visible($('welcomeTrial'))) {
    push({
      id: 'trial',
      group: 'navigate',
      label: tr('试用真实桌面', 'Try the real desktop', 'Probar el escritorio real'),
      desc: tr('免密钥预演一次可逆滚动', 'Dry-run and perform one reversible scroll', 'Simular y probar un desplazamiento'),
      keywords: 'trial demo dry run 试用 预演 真实桌面',
      icon: 'play',
      hint: 'Trial',
      run: () => $('welcomeTrial').click(),
    })
  }
  const lang = currentLang()
  const langOrder = ['zh', 'en', 'es']
  const nextLang = langOrder[(langOrder.indexOf(lang) + 1) % langOrder.length]
  const langNames = { zh: '简体中文', en: 'English', es: 'Español' }
  if ($('language')) {
    push({
      id: 'language',
      group: 'actions',
      label: tr(`切换界面语言 → ${langNames[nextLang]}`, `Switch language → ${langNames[nextLang]}`, `Cambiar idioma → ${langNames[nextLang]}`),
      desc: tr('跟随界面切换中文 / English / Español', 'Cycle 中文 · English · Español', '中文 · English · Español'),
      keywords: 'language english chinese spanish 语言 英文 中文 西语',
      icon: 'globe',
      hint: nextLang.toUpperCase(),
      run: () => {
        const option = document.querySelector(`.languageOption[data-lang="${nextLang}"]`)
        if (option) option.click()
      },
    })
  }
  const mic = visible($('mic')) ? $('mic') : null
  if (mic) {
    push({
      id: 'voice',
      group: 'actions',
      label: tr('语音输入', 'Start voice input', 'Entrada de voz'),
      desc: tr('开麦说出指令，本机离线识别', 'Speak a command — recognized offline', 'Habla y se reconoce sin conexión'),
      keywords: 'voice mic speak listen 语音 麦克风 说话',
      icon: 'mic',
      hint: mic.getAttribute('aria-pressed') === 'true' ? 'Stop' : 'Listen',
      run: () => mic.click(),
    })
  } else if (visible($('welcomeVoice'))) {
    push({
      id: 'voice-settings',
      group: 'actions',
      label: tr('语音设置', 'Voice setup', 'Ajustes de voz'),
      desc: tr('麦克风与离线播报', 'Microphone and offline speech', 'Micrófono y voz sin conexión'),
      keywords: 'voice mic audio 语音 麦克风 设置',
      icon: 'mic',
      hint: 'Voice',
      run: () => $('welcomeVoice').click(),
    })
  }
  const stop = visible($('stop')) ? $('stop') : visible($('voiceIslandStop')) ? $('voiceIslandStop') : visible($('trialStop')) ? $('trialStop') : null
  if (stop) {
    push({
      id: 'stop',
      group: 'actions',
      label: tr('停止当前动作', 'Stop current action', 'Detener la acción'),
      desc: tr('立即中止正在执行或播报的内容', 'Halt what is running right now', 'Interrumpir lo que se está ejecutando'),
      keywords: 'stop cancel abort 停止 取消 中断 打断',
      icon: 'stop',
      hint: 'Esc',
      run: () => stop.click(),
    })
  }
  if (visible($('updateBadge'))) {
    push({
      id: 'update',
      group: 'actions',
      label: tr('查看更新', 'Check for updates', 'Comprobar actualizaciones'),
      desc: $('updateBadge').textContent.trim() || tr('有新版本可用', 'An update is available', 'Hay una actualización'),
      keywords: 'update upgrade release 更新 升级 版本',
      icon: 'update',
      hint: 'Update',
      run: () => $('updateBadge').click(),
    })
  }
  return actions
}
function renderPalette(query = '') {
  const { listEl } = palette
  if (!listEl) return
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const actions = availableActions()
  palette.actions = actions
  const matched = actions.filter((action) => {
    if (!tokens.length) return true
    const haystack = `${action.label} ${action.desc} ${action.keywords} ${action.id}`.toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
  listEl.replaceChildren()
  palette.items = []
  palette.active = 0
  if (!matched.length) {
    const empty = document.createElement('div')
    empty.className = 'dawnPaletteEmpty'
    empty.innerHTML = `<b>${esc(tr('没有匹配的命令', 'No matching commands', 'Sin comandos'))}</b><span>${esc(tr('换个关键词试试，或按 Esc 返回', 'Try another keyword, or press Esc', 'Prueba otra palabra o pulsa Esc'))}</span>`
    listEl.append(empty)
    return
  }
  const groups = [
    ['navigate', tr('导航', 'Navigate', 'Navegar')],
    ['actions', tr('操作', 'Actions', 'Acciones')],
  ]
  let flatIndex = 0
  for (const [groupId, groupTitle] of groups) {
    const group = matched.filter((action) => action.group === groupId)
    if (!group.length) continue
    const heading = document.createElement('div')
    heading.className = 'dawnPaletteGroup'
    heading.textContent = groupTitle
    listEl.append(heading)
    for (const action of group) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'dawnPaletteItem'
      button.setAttribute('role', 'option')
      button.setAttribute('aria-selected', 'false')
      button.dataset.actionId = action.id
      button.style.setProperty('--dawn-i', String(flatIndex))
      button.innerHTML = `<span class="dawnPaletteGlyph">${iconSvg(action.icon, 15)}</span><span class="dawnPaletteCopy"><b>${esc(action.label)}</b><small>${esc(action.desc)}</small></span><span class="dawnPaletteHint">${esc(action.hint || '')}</span>`
      button.addEventListener('pointermove', () => setPaletteActive(palette.items.indexOf(button)))
      button.addEventListener('click', () => runPaletteItem(action))
      listEl.append(button)
      palette.items.push(button)
      flatIndex += 1
    }
  }
  setPaletteActive(0, false)
}
function setPaletteActive(index, scroll = true) {
  if (!palette.items.length) {
    palette.active = -1
    return
  }
  palette.active = (index + palette.items.length) % palette.items.length
  palette.items.forEach((item, i) => {
    const active = i === palette.active
    item.classList.toggle('isActive', active)
    item.setAttribute('aria-selected', String(active))
  })
  if (scroll) palette.items[palette.active].scrollIntoView({ block: 'nearest' })
}
function runPaletteItem(action) {
  if (!action) return
  closePalette(false)
  queueMicrotask(() => {
    try {
      action.run()
    } catch (error) {
      console.error('[dawn] palette action failed', error)
    }
  })
}
function ensurePalette() {
  if (palette.root) return
  const root = document.createElement('div')
  root.className = 'dawnPaletteBackdrop'
  root.dataset.dawnLayer = 'palette'
  root.hidden = true
  root.innerHTML = `<div class="dawnPalette" role="dialog" aria-modal="true" aria-label="SIDiver Command Palette"><div class="dawnPaletteSearch">${iconSvg('search', 17)}<input type="text" autocomplete="off" spellcheck="false" data-i18n-skip /><kbd>Esc</kbd></div><div class="dawnPaletteList" role="listbox"></div><div class="dawnPaletteFoot" data-i18n-skip></div></div>`
  document.body.append(root)
  palette.root = root
  palette.input = root.querySelector('input')
  palette.listEl = root.querySelector('.dawnPaletteList')
  palette.input.addEventListener('input', () => renderPalette(palette.input.value))
  root.addEventListener('pointerdown', (event) => {
    if (event.target === root) closePalette()
  })
}
function updatePaletteCopy() {
  if (!palette.root) return
  const lang = currentLang()
  if (palette.root.dataset.dawnLang === lang) return
  palette.root.dataset.dawnLang = lang
  palette.input.placeholder = tr('搜索命令、页面或操作…', 'Search commands, pages and actions…', 'Buscar comandos, páginas y acciones…')
  palette.root.querySelector('.dawnPaletteFoot').innerHTML = `<span><kbd>↑</kbd><kbd>↓</kbd> ${esc(tr('选择', 'Select', 'Elegir'))}</span><span><kbd>↵</kbd> ${esc(tr('执行', 'Run', 'Ejecutar'))}</span><span><kbd>Esc</kbd> ${esc(tr('关闭', 'Close', 'Cerrar'))}</span><span>SIDiver · Dawn</span>`
}
function openPalette() {
  if (isCompactDesktop()) return
  ensurePalette()
  updatePaletteCopy()
  palette.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  palette.input.value = ''
  palette.root.hidden = false
  palette.open = true
  renderPalette('')
  requestAnimationFrame(() => palette.input?.focus({ preventScroll: true }))
}
function closePalette(restoreFocus = true) {
  if (!palette.root) return
  palette.open = false
  palette.root.hidden = true
  if (restoreFocus && palette.previousFocus?.isConnected) {
    try {
      palette.previousFocus.focus({ preventScroll: true })
    } catch {}
  }
}
function togglePalette() {
  if (palette.open) closePalette()
  else openPalette()
}
function installPaletteKeys() {
  if (docEl.dataset.dawnPaletteKeys === '1') return
  docEl.dataset.dawnPaletteKeys = '1'
  document.addEventListener(
    'keydown',
    (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        if (isCompactDesktop()) return
        event.preventDefault()
        event.stopPropagation()
        togglePalette()
        return
      }
      if (!palette.open) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        closePalette()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setPaletteActive(palette.active + 1)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setPaletteActive(palette.active - 1)
      } else if (event.key === 'Home') {
        event.preventDefault()
        setPaletteActive(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setPaletteActive(palette.items.length - 1)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        event.stopImmediatePropagation()
        const active = palette.items[palette.active]
        const action = active ? palette.actions.find((a) => a.id === active.dataset.actionId) : null
        if (action) runPaletteItem(action)
      } else if (event.key === 'Tab') {
        event.preventDefault()
        palette.input?.focus({ preventScroll: true })
      }
    },
    true,
  )
}

/* ── Copy buttons → toast confirmation ─────────────────────────────────── */
function installCopyToast() {
  if (docEl.dataset.dawnCopyToast === '1') return
  docEl.dataset.dawnCopyToast = '1'
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('#wfJsonCopy') : null
    if (!target || target.hidden) return
    setTimeout(() => toast(tr('已复制到剪贴板', 'Copied to clipboard', 'Copiado al portapapeles')), 40)
  })
}

/* ── Feedback status text: soft streaming tick ─────────────────────────── */
let lastStatusText = ''
function tickFeedbackText() {
  const status = $('status')
  if (!status) return
  const text = status.textContent || ''
  if (text === lastStatusText) return
  lastStatusText = text
  if (!text || reducedMotion()) return
  status.classList.remove('dawnTextTick')
  void status.offsetWidth
  status.classList.add('dawnTextTick')
}

/* ── Hydration loop ────────────────────────────────────────────────────── */
let scheduled = false
let firstHydrate = true
function schedule(fn = hydrate) {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    fn()
  })
}

function hydrate() {
  decorateCards()
  decorateSwitches()
  decoratePolicyMenu()
  decorateSelectHints()
  decorateWorkflows()
  installPromptComposer()
  syncTabInk({ animate: !firstHydrate })
  updatePaletteCopy()
  tickFeedbackText()
  firstHydrate = false
}

function init() {
  if (docEl.dataset.dawnReady === '1') return
  docEl.dataset.dawnReady = '1'
  docEl.classList.add('dawn-ready')
  installTilt()
  installPaletteKeys()
  installCopyToast()
  ensurePalette()
  hydrate()
  // Second pass after app.mjs finishes its synchronous bootstrap.
  queueMicrotask(() => requestAnimationFrame(hydrate))

  const observer = new MutationObserver((records) => {
    let relevant = false
    let tabChanged = false
    let langChanged = false
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement
      if (!target) continue
      if (target.closest('[data-dawn-layer]') || target.closest('.dawnToasts')) continue
      relevant = true
      if (record.type === 'attributes') {
        if (record.attributeName === 'lang') langChanged = true
        if (record.attributeName === 'aria-selected' || record.attributeName === 'data-tab') tabChanged = true
      } else if (record.type === 'childList') {
        if (target.id === 'status') tickFeedbackText()
      }
    }
    if (!relevant) return
    schedule(() => {
      hydrate()
      if (tabChanged) {
        syncTabInk({ animate: true })
        replaySettingsPanel()
      }
      if (langChanged) {
        updateWfSearchCopy()
        decorateSelectHints()
      }
    })
  })
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['hidden', 'aria-selected', 'data-tab', 'disabled', 'open', 'lang'],
  })

  // Settings tab changes and open/close land on #settings itself, not children.
  const settings = $('settings')
  if (settings) {
    new MutationObserver(() => {
      requestAnimationFrame(() => {
        syncTabInk({ animate: !reducedMotion() })
        replaySettingsPanel()
      })
    }).observe(settings, { attributes: true, attributeFilter: ['data-tab', 'hidden'] })
  }
  window.addEventListener('resize', () => schedule(() => syncTabInk({ animate: false })), { passive: true })
}

// Small public surface for diagnostics/tests.
window.__sidiverDawn = {
  version: '1.0.0',
  features: [
    'gooey-tab-bar',
    'elastic-switch',
    'tilt-card',
    'prompt-composer',
    'slash-commands',
    'prompt-recall',
    'voice-pulse',
    'honest-thinking',
    'command-search',
    'toast-stack',
    'accordion',
    'model-picker',
    'command-palette',
  ],
  openPalette,
  closePalette,
  toast,
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true })
else queueMicrotask(init)

export { init as installDawnUI }