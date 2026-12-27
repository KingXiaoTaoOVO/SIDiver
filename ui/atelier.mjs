// SIDiver Studio — workspace-style settings sheet.
// The legacy flat list is grouped into four tabs and displayed inside a
// two-pane glass dialog (section rail on the left, scrolling panel on the
// right). Every existing control keeps its DOM id and event listener.
import { t } from './language.mjs'

const TABS = [
  { id: 'quick', label: '常用', hint: '日常操作', icon: 'sliders' },
  { id: 'model', label: '模型与语音', hint: '连接与播报', icon: 'wave' },
  { id: 'control', label: '操控', hint: '速度与权限', icon: 'pointer' },
  { id: 'more', label: '更多', hint: '记忆与系统', icon: 'dots' },
]

const MODEL_IDS = new Set(['modelHelp', 'voiceBox', 'voiceNote', 'mirrorOption', 'liveBox'])
const CONTROL_IDS = new Set(['advanced', 'localAxBox', 'axBox'])
const MORE_IDS = new Set([
  'memoryBox',
  'residentBox',
  'doctorBox',
  'updateBox',
  'autoUpdateBox',
  'updateNote',
  'reopenLaunchBox',
])

export function showSettingsTab(tab, focus = null) {
  const settings = document.getElementById('settings')
  if (!settings) return
  pendingTab = tab
  pendingFocus = focus
  if (settings.hidden) return
  // If the sheet just opened in this task, its MutationObserver will consume
  // pendingTab at the microtask checkpoint. Otherwise apply it now.
  queueMicrotask(() => {
    if (settings.hidden || pendingTab !== tab) return
    pendingTab = null
    pendingFocus = null
    setTab(settings, tab, { scroll: false })
    const body = settings.querySelector('.atlSettingsBody')
    const target = focus ? document.getElementById(focus) : null
    if (target && body) {
      requestAnimationFrame(() => {
        body.scrollTop = Math.max(0, target.offsetTop - 14)
        target.focus({ preventScroll: true })
      })
    }
  })
}

function groupFor(el) {
  if (MODEL_IDS.has(el.id)) return 'model'
  if (CONTROL_IDS.has(el.id)) return 'control'
  if (MORE_IDS.has(el.id)) return 'more'
  return 'quick'
}

let activeTab = 'quick'
let pendingTab = null
let pendingFocus = null

function setTab(settings, id, { focus = false, scroll = true } = {}) {
  if (!TABS.some((tab) => tab.id === id)) id = 'quick'
  activeTab = id
  settings.dataset.tab = id
  const panel = settings.querySelector('#atlSettingsPanel')
  if (panel) panel.setAttribute('aria-labelledby', 'settingsTab-' + id)
  for (const button of settings.querySelectorAll('.atlTab')) {
    const selected = button.dataset.tab === id
    button.setAttribute('aria-selected', String(selected))
    button.tabIndex = selected ? 0 : -1
    if (selected && focus) button.focus()
  }
  const advanced = settings.querySelector('#advanced')
  if (advanced && id === 'control' && !advanced.dataset.userToggled) advanced.open = true
  const body = settings.querySelector('.atlSettingsBody')
  if (body && scroll) body.scrollTop = 0
}

const SVG_NS = 'http://www.w3.org/2000/svg'

function settingsGlyph(name, size = 16) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'atlTabIcon')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.6')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.style.width = size + 'px'
  svg.style.height = size + 'px'
  const add = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    svg.appendChild(node)
  }
  if (name === 'sliders') {
    add('path', { d: 'M4 7h9M17 7h3M4 17h3M11 17h9' })
    add('circle', { cx: '15', cy: '7', r: '2' })
    add('circle', { cx: '9', cy: '17', r: '2' })
  } else if (name === 'wave') {
    add('path', { d: 'M4 10.5v3M8 7.5v9M12 4.5v15M16 7.5v9M20 10.5v3' })
  } else if (name === 'pointer') {
    add('path', { d: 'M6.5 3.8 18 10.4l-5.1 1.6-2.3 4.9L6.5 3.8Z' })
    add('path', { d: 'm13.4 13 4.1 4.4' })
  } else {
    add('circle', { cx: '5', cy: '12', r: '1.25', fill: 'currentColor', stroke: 'none' })
    add('circle', { cx: '12', cy: '12', r: '1.25', fill: 'currentColor', stroke: 'none' })
    add('circle', { cx: '19', cy: '12', r: '1.25', fill: 'currentColor', stroke: 'none' })
  }
  return svg
}

function lineGlyph(name, size) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'atlGlyph')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.45')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.style.width = size + 'px'
  svg.style.height = size + 'px'
  svg.style.flex = 'none'
  const add = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    svg.appendChild(node)
  }
  if (name === 'canvas') {
    add('path', { d: 'M4 17.5c2-5.6 5.2-8.4 9.6-8.4 2.6 0 4.6 1 6.4 3' })
    add('path', { d: 'M14.6 15.2 20 15l-.4-5.4' })
    add('circle', { cx: '6.2', cy: '6.6', r: '1.1', fill: 'currentColor', stroke: 'none' })
  } else if (name === 'arrow') {
    add('path', { d: 'M5 12h13.5M13.2 6.6 18.6 12l-5.4 5.4' })
  }
  return svg
}

// The practice entry lives outside the React welcome root in index.html and is
// wired directly by launch.mjs. Adopt that same node into the quiet row so the
// single entry keeps its ID, its click handler and the new hairline look.
function adoptPracticeButton() {
  const button = document.getElementById('launchPractice')
  const quiet = document.querySelector('#welcome .atlQuiet')
  if (!button || !quiet || button.dataset.atelierAdopted === '1') return
  button.dataset.atelierAdopted = '1'
  button.classList.add('atlQuietBtn')
  const copy = document.createElement('span')
  const title = document.createElement('b')
  title.textContent = t('练习画布')
  const sub = document.createElement('small')
  sub.textContent = t('离线改配色、改标题')
  copy.append(title, sub)
  button.replaceChildren(lineGlyph('canvas', 20), copy, lineGlyph('arrow', 15))
  quiet.prepend(button)
}

// Route every "open settings" entry to the section that matches the task the
// user clicked. Both legacy handlers rely on bubbling clicks, so a capture
// listener can stage the requested tab before the sheet flips from hidden.
function installTabRouting() {
  if (document.documentElement.dataset.atelierRouting === '1') return
  document.documentElement.dataset.atelierRouting = '1'
  const routes = {
    connection: { tab: 'model', focus: null },
    launchCustomMore: { tab: 'model', focus: 'baseUrl' },
    setupVoice: { tab: 'model', focus: 'voiceBox' },
    config: { tab: 'quick' },
    more: { tab: 'quick' },
    computer: { tab: 'quick' },
  }
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('button') : null
      if (!target || !target.id) return
      let route = routes[target.id]
      if (target.id === 'launchSettings') {
        const voiceOpen = !document.getElementById('launchAudio')?.hidden
        const modelOpen = !document.getElementById('launchDesktop')?.hidden
        route = { tab: voiceOpen || modelOpen ? 'model' : 'quick' }
      }
      if (!route) return
      pendingTab = route.tab
      pendingFocus = route.focus || null
    },
    true,
  )
}

export function installAtelier() {
  const settings = document.getElementById('settings')
  if (!settings || settings.dataset.atelier === 'ready') return
  settings.dataset.atelier = 'ready'
  document.documentElement.classList.add('atelier')
  adoptPracticeButton()
  installTabRouting()

  const children = Array.from(settings.children)
  const head = children.find((el) => el.classList?.contains('between'))
  const foot = [...children].reverse().find((el) => el.classList?.contains('between') && el !== head)
  const notice = settings.querySelector(':scope > #notice')

  if (head) {
    head.classList.add('atlSettingsHead')
    const titleWrap = document.createElement('div')
    titleWrap.className = 'atlSettingsTitle'
    const heading = head.querySelector('h2')
    if (heading) {
      heading.textContent = t('设置')
      titleWrap.appendChild(heading)
    }
    const subtitle = document.createElement('p')
    subtitle.className = 'atlSettingsSub'
    subtitle.textContent = t('按需调整，其余保持默认即可。')
    titleWrap.appendChild(subtitle)
    head.prepend(titleWrap)
  }

  const tabs = document.createElement('nav')
  tabs.className = 'atlTabs'
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', t('设置分类'))
  tabs.setAttribute('aria-orientation', 'vertical')
  TABS.forEach((tab) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'settingsTab-' + tab.id
    button.className = 'atlTab'
    button.dataset.tab = tab.id
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-selected', 'false')
    button.setAttribute('aria-controls', 'atlSettingsPanel')
    const icon = settingsGlyph(tab.icon)
    const copy = document.createElement('span')
    copy.className = 'atlTabCopy'
    const label = document.createElement('b')
    label.textContent = t(tab.label)
    const hint = document.createElement('small')
    hint.textContent = t(tab.hint)
    copy.append(label, hint)
    button.append(icon, copy)
    button.addEventListener('click', () => setTab(settings, tab.id, { focus: true }))
    button.addEventListener('keydown', (event) => {
      const current = TABS.findIndex((item) => item.id === button.dataset.tab)
      let next = null
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        next = TABS[(current + 1) % TABS.length]
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        next = TABS[(current - 1 + TABS.length) % TABS.length]
      } else if (event.key === 'Home') {
        next = TABS[0]
      } else if (event.key === 'End') {
        next = TABS[TABS.length - 1]
      }
      if (next) {
        event.preventDefault()
        setTab(settings, next.id, { focus: true })
      }
    })
    tabs.appendChild(button)
  })

  const body = document.createElement('div')
  body.id = 'atlSettingsPanel'
  body.className = 'atlSettingsBody'
  body.setAttribute('role', 'tabpanel')
  for (const el of children) {
    if (el === head || el === foot || el === notice) continue
    if (!(el instanceof HTMLElement)) continue
    el.dataset.at = groupFor(el)
    body.appendChild(el)
  }
  if (notice) body.appendChild(notice)

  const advanced = body.querySelector('#advanced')
  if (advanced) {
    advanced.addEventListener('toggle', () => {
      advanced.dataset.userToggled = '1'
    })
  }

  settings.replaceChildren()
  if (head) settings.appendChild(head)
  settings.appendChild(tabs)
  settings.appendChild(body)
  if (foot) {
    foot.classList.add('atlSettingsFoot')
    settings.appendChild(foot)
  }
  setTab(settings, activeTab)

  // Each opening picks the section requested by the entry point (or returns to
  // the everyday tab); the remembered tab is never used as a surprise default.
  new MutationObserver(() => {
    if (settings.hidden) return
    const next = pendingTab || 'quick'
    const focusTarget = pendingFocus
    pendingTab = null
    pendingFocus = null
    setTab(settings, next)
    if (focusTarget) {
      requestAnimationFrame(() => {
        const el = document.getElementById(focusTarget)
        if (el && body) body.scrollTop = Math.max(0, el.offsetTop - 14)
      })
    }
  }).observe(settings, { attributes: true, attributeFilter: ['hidden'] })
}