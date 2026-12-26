// Natural-language follow-ups for the most recent completed task: "undo"
// and "what have you done". Kept separate from task goals so a real request
// such as "revoke access in Settings" is never mistaken for a quick command.

const UNDO_PATTERNS = [
  /^(?:撤销|撤回)(?:刚才|刚刚|上一步)?(?:的)?(?:操作|一步|动作)?$/,
  /^(?:deshacer|deshaz|revertir)(?:\s+(?:eso|esto|lo último|el último paso))?$/,
  /^(?:undo|revert)(?:\s+(?:that|it|this|last|the last step|last step|what you (?:just )?did))?$/,
]

const SUMMARY_PATTERNS = [
  /^(?:请)?(?:说说|告诉我|总结一下|汇报一下)?(?:你|您)?(?:刚才|刚刚)?(?:都|到底)?(?:做了什么|干了什么|干了啥|做了啥|操作了什么|执行了什么|做什么了)(?:操作)?$/,
  /^(?:操作摘要|操作总结|任务摘要)$/,
  /^(?:qué|que)\s+(?:hiciste|has hecho|acabas de hacer)$/,
  /^(?:resumen de la última tarea|resume la última tarea)$/,
  /^(?:what (?:did|have) you (?:just )?(?:do|done)|what just happened|show me what you did|summarize (?:what you did|the last task)|task summary)$/,
]

function normalize(text) {
  return String(text ?? '')
    .trim()
    .replace(/[\s。.!！?？~～]+/g, ' ')
    .trim()
    .toLowerCase()
}

export function isUndoCommand(text) {
  const value = normalize(text)
  return Boolean(value) && UNDO_PATTERNS.some((pattern) => pattern.test(value))
}

export function isSummaryCommand(text) {
  const value = normalize(text)
  return Boolean(value) && SUMMARY_PATTERNS.some((pattern) => pattern.test(value))
}

const ACTION_LABELS = {
  click: { zh: '点击', en: 'click', es: 'clic' },
  doubleClick: { zh: '双击', en: 'double-click', es: 'doble clic' },
  rightClick: { zh: '右键点击', en: 'right-click', es: 'clic derecho' },
  type: { zh: '输入文字', en: 'type', es: 'escribir' },
  key: { zh: '按键', en: 'press key', es: 'pulsar tecla' },
  scroll: { zh: '滚动', en: 'scroll', es: 'desplazar' },
  drag: { zh: '拖拽', en: 'drag', es: 'arrastrar' },
  move: { zh: '移动指针', en: 'move pointer', es: 'mover puntero' },
  wait: { zh: '等待', en: 'wait', es: 'esperar' },
  open: { zh: '打开', en: 'open', es: 'abrir' },
  navigate: { zh: '打开网址', en: 'open address', es: 'abrir dirección' },
  copyScreen: { zh: '复制屏幕', en: 'copy screen', es: 'copiar pantalla' },
  mark: { zh: '标注', en: 'mark', es: 'marcar' },
  arrow: { zh: '画箭头', en: 'draw arrow', es: 'dibujar flecha' },
  draw: { zh: '画线', en: 'draw', es: 'dibujar' },
  done: { zh: '完成', en: 'finish', es: 'finalizar' },
}

const LABELS = {
  zh: {
    recent: '最近任务',
    app: '应用',
    none: '还没有已完成的任务。',
    finished: '最近任务已完成。',
    sensitive: '敏感输入（已隐藏）',
    undoHint: '可以说“撤销”恢复上一步',
  },
  en: {
    recent: 'Recent task',
    app: 'App',
    none: 'No completed task yet.',
    finished: 'The last task finished.',
    sensitive: 'sensitive input (hidden)',
    undoHint: 'Say "undo" to revert the last step',
  },
  es: {
    recent: 'Tarea reciente',
    app: 'App',
    none: 'Aún no hay ninguna tarea completada.',
    finished: 'La última tarea terminó.',
    sensitive: 'entrada sensible (oculta)',
    undoHint: 'Di "deshacer" para revertir el último paso',
  },
}

function languageOf(language) {
  return ['zh', 'en', 'es'].includes(language) ? language : 'zh'
}

function cleanTarget(target) {
  if (typeof target !== 'string') return ''
  return target.replace(/\s+/g, ' ').trim().slice(0, 32)
}

function describeStep(step, lang) {
  const labels = LABELS[lang]
  if (!step || typeof step !== 'object') return ''
  if (step.sensitiveFocused) {
    return `${ACTION_LABELS[step.name]?.[lang] || step.name || 'input'}: ${labels.sensitive}`
  }
  const action = ACTION_LABELS[step.name]?.[lang] || step.name || ''
  if (!action) return ''
  const target = cleanTarget(step.target)
  if (!target) return action
  return lang === 'en' ? `${action} "${target}"` : `${action}「${target}」`
}

export function summarizeLastTask(last, state, { undoLabel = '', language = 'zh' } = {}) {
  const lang = languageOf(language)
  const labels = LABELS[lang]
  const steps = Array.isArray(last?.steps) ? last.steps.slice(-6) : []
  const described = steps.map((step) => describeStep(step, lang)).filter(Boolean)
  const parts = []
  if (described.length) parts.push(described.join(' → '))
  if (last?.appHint) {
    const appName = String(last.appHint).replace(/\s+/g, ' ').trim().slice(0, 32)
    if (appName) parts.push(`${labels.app}: ${appName}`)
  }
  if (!parts.length) {
    if (lang === 'zh' && state?.phase === 'done' && state.text) parts.push(String(state.text).slice(0, 160))
    else parts.push(last || state?.phase === 'done' ? labels.finished : labels.none)
  }
  let text = `${labels.recent}: ${parts.join(' · ')}`
  if (undoLabel) text += ` · ${labels.undoHint}`
  return text.slice(0, 500)
}

export function undoDoneText(language) {
  return {
    zh: '已撤销上一步操作。',
    en: 'Undid the last step.',
    es: 'Se deshizo el último paso.',
  }[languageOf(language)]
}