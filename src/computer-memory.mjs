// MiniSkydive-inspired cross-session Computer Memory, stored locally as JSON.
// Only a short goal, app name and sanitized action summary are persisted;
// typed text, secrets, screenshots and model responses are never written.
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { redactSecrets, safeMemoryAction, safeMemoryText } from './privacy-guard.mjs'

export const COMPUTER_MEMORY_MAX = 100
export const COMPUTER_MEMORY_MAX_BYTES = 512 * 1024

const FAILED_TASK_RE = /打断|取消|失败|出错|错误|已停止|未完成|interrupted|cancel+ed|cancel|fail(?:ed|ure)?|error|stopped|aborted/i

function clampTime(value, fallback) {
  return Number.isFinite(value) && value > 0 && value < 9_999_999_999_999 ? Math.trunc(value) : fallback
}

export function normalizeMemoryEntry(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || typeof raw.goal !== 'string') return null
  const rawGoal = raw.goal.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()
  // Freefall principle: a task that touched credentials/PII is not remembered
  // at all, instead of storing even a partially redacted goal.
  if (redactSecrets(rawGoal) !== rawGoal) return null
  const goal = safeMemoryText(raw.goal, 300)
  if (!goal) return null
  const app = safeMemoryText(raw.app, 80)
  const actions = Array.isArray(raw.actions)
    ? raw.actions.slice(-6).map(safeMemoryAction).filter(Boolean)
    : []
  const result = typeof raw.result === 'string' ? raw.result : ''
  const success = raw.success !== false && !FAILED_TASK_RE.test(result)
  return {
    goal,
    app,
    actions,
    outcome: success ? 'completed' : 'interrupted',
    success,
    time: clampTime(raw.time, now),
  }
}

function queryTokens(text) {
  const normalized = String(text ?? '').toLowerCase().normalize('NFC')
  const out = new Set()
  for (const word of normalized.match(/[a-z0-9]{2,}/g) ?? []) out.add(word)
  for (const run of normalized.match(/[\u3400-\u9fff]+/g) ?? []) {
    const chars = Array.from(run)
    if (chars.length === 1) out.add(run)
    for (let i = 0; i < chars.length - 1; i++) out.add(chars[i] + chars[i + 1])
  }
  return out
}

function relevance(query, entry) {
  const wanted = queryTokens(query)
  if (!wanted.size) return 0
  const haystack = `${entry.goal} ${entry.app} ${entry.actions.join(' ')}`.toLowerCase()
  const have = queryTokens(haystack)
  let score = 0
  for (const token of wanted) {
    if (have.has(token)) score += token.length > 2 ? 2 : 1
    else if (haystack.includes(token)) score += 1
  }
  return score
}

export function createComputerMemoryStore(file, { enabled: initialEnabled = true, max = COMPUTER_MEMORY_MAX, now = () => Date.now() } = {}) {
  if (typeof file !== 'string' || !file) throw Error('Computer memory requires a file path')
  let enabled = initialEnabled !== false
  let entries = []
  let loaded = false

  function load() {
    if (loaded) return
    loaded = true
    try {
      const stat = lstatSync(file)
      if (!stat.isFile() || stat.size > COMPUTER_MEMORY_MAX_BYTES) throw Error('invalid')
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (typeof parsed.enabled === 'boolean') enabled = parsed.enabled
        const list = Array.isArray(parsed.entries) ? parsed.entries : []
        entries = list
          .slice(0, max)
          .map((item) => normalizeMemoryEntry(item, now()))
          .filter(Boolean)
      } else if (Array.isArray(parsed)) {
        entries = parsed.slice(0, max).map((item) => normalizeMemoryEntry(item, now())).filter(Boolean)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        entries = []
        enabled = initialEnabled !== false
      }
    }
  }

  function save() {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const temp = `${file}.${randomUUID()}.tmp`
    const payload = JSON.stringify({ version: 1, enabled, entries }, null, 2) + '\n'
    writeFileSync(temp, payload, { mode: 0o600 })
    renameSync(temp, file)
  }

  function publicEntry(entry) {
    return { goal: entry.goal, app: entry.app, actions: entry.actions.slice(), outcome: entry.outcome, success: entry.success, time: entry.time }
  }

  function status(limit = 20) {
    load()
    return {
      enabled,
      count: entries.length,
      max,
      entries: entries.slice(0, Math.max(0, Math.min(Number(limit) || 20, max))).map(publicEntry),
    }
  }

  function setEnabled(value) {
    load()
    enabled = value === true
    save()
    return status()
  }

  function remember(raw) {
    load()
    if (!enabled) return null
    const entry = normalizeMemoryEntry(raw, now())
    if (!entry) return null
    entries = entries.filter((item) => !(item.goal === entry.goal && item.app === entry.app))
    entries.unshift(entry)
    if (entries.length > max) entries.length = max
    save()
    return publicEntry(entry)
  }

  // Returns the small shape consumed by src/session.mjs memory planning.
  function search(query, limit = 3) {
    load()
    if (!enabled) return []
    const capped = Math.max(1, Math.min(Number(limit) || 3, 5))
    return entries
      .filter((entry) => entry.success)
      .map((entry) => ({ entry, score: relevance(query, entry) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || b.entry.time - a.entry.time)
      .slice(0, capped)
      .map(({ entry }) => ({
        goal: entry.goal,
        actions: entry.actions.slice(),
        result: entry.app ? `previously completed in ${entry.app}` : 'previously completed',
      }))
  }

  function clear() {
    load()
    entries = []
    save()
    return status()
  }

  return { status, setEnabled, remember, search, clear }
}