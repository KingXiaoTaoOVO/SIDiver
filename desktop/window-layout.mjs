import { readdirSync } from 'node:fs'
import { join, posix } from 'node:path'
import { macAxApi } from './ax-macos.mjs'
import { windowsLayoutApi } from './window-layout-windows.mjs'

const verbs = new Map([
  ['打开应用', 'open'],
  ['切换应用', 'switch'],
  ['左半屏', 'left'],
  ['右半屏', 'right'],
  ['最大化', 'maximize'],
  ['恢复布局', 'restore'],
])
export function layoutCommand(text) {
  const match = text
    .trim()
    .match(
      /^(?:\/app\s+(open|switch|left|right|maximize|restore)\s+|(打开应用|切换应用|左半屏|右半屏|最大化|恢复布局)\s*)(.+)$/i,
    )
  if (!match) return null
  const name = match[3].trim()
  if (!name || name.length > 100 || /[\/\\:\x00-\x1f]/.test(name) || name.startsWith('.')) return null
  return { op: match[1]?.toLowerCase() || verbs.get(match[2]), name }
}

export function appBundles(name, read = readdirSync) {
  return ['/Applications', '/System/Applications', '/System/Applications/Utilities'].flatMap((dir) => {
    try {
      return read(dir, { withFileTypes: true })
        .filter((file) => file.isDirectory() && file.name.toLowerCase() === name.toLowerCase() + '.app')
        .map((file) => posix.join(dir, file.name))
    } catch {
      return []
    }
  })
}

const WINDOWS_FOLDERS = new Map([
  ['desktop', ['USERPROFILE', 'Desktop']],
  ['桌面', ['USERPROFILE', 'Desktop']],
  ['downloads', ['USERPROFILE', 'Downloads']],
  ['下载', ['USERPROFILE', 'Downloads']],
  ['documents', ['USERPROFILE', 'Documents']],
  ['文档', ['USERPROFILE', 'Documents']],
  ['pictures', ['USERPROFILE', 'Pictures']],
  ['图片', ['USERPROFILE', 'Pictures']],
  ['videos', ['USERPROFILE', 'Videos']],
  ['视频', ['USERPROFILE', 'Videos']],
])
const WINDOWS_PROGRAMS = new Map([
  ['settings', { url: 'ms-settings:' }],
  ['设置', { url: 'ms-settings:' }],
  ['系统设置', { url: 'ms-settings:' }],
  ['notepad', { exe: 'notepad.exe' }],
  ['记事本', { exe: 'notepad.exe' }],
  ['calculator', { exe: 'calc.exe' }],
  ['calc', { exe: 'calc.exe' }],
  ['计算器', { exe: 'calc.exe' }],
  ['explorer', { exe: 'explorer.exe' }],
  ['file explorer', { exe: 'explorer.exe' }],
  ['files', { exe: 'explorer.exe' }],
  ['文件资源管理器', { exe: 'explorer.exe' }],
])

// Safe instant-open allowlist for Windows: known folders, a small built-in
// program map, and matching Start Menu shortcuts. Never accepts raw paths,
// URLs or arbitrary executables (the same policy as OpenSky's instant open).
export function windowsOpenTargets(name, { env = process.env, read = readdirSync } = {}) {
  const raw = String(name || '').trim().replace(/\.(?:exe|lnk)$/i, '')
  const query = raw.toLowerCase().replace(/\s+/g, ' ')
  if (!query || raw.length > 100 || /[\/\\:\x00-\x1f]/.test(raw) || query.startsWith('.')) return []
  const targets = []
  const seen = new Set()
  const add = (target) => {
    const key = target.kind + ':' + target.value
    if (seen.has(key)) return
    seen.add(key)
    targets.push(target)
  }
  const folder = WINDOWS_FOLDERS.get(query)
  if (folder && env[folder[0]]) add({ kind: 'path', value: join(env[folder[0]], folder[1]), label: folder[1], exact: true })
  const program = WINDOWS_PROGRAMS.get(query)
  if (program?.url) add({ kind: 'url', value: program.url, label: query, exact: true })
  else if (program?.exe) {
    const win = env.WINDIR || env.SystemRoot
    if (win) add({ kind: 'path', value: join(win, 'System32', program.exe), label: program.exe, exact: true })
  }
  const roots = [
    env.APPDATA && join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    env.PROGRAMDATA && join(env.PROGRAMDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ].filter(Boolean)
  let budget = 2000
  const walk = (dir, depth) => {
    if (depth > 3 || budget <= 0) return
    let entries
    try {
      entries = read(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (budget-- <= 0) break
      const full = join(dir, entry.name)
      if (entry.isDirectory?.()) {
        walk(full, depth + 1)
        continue
      }
      if (!entry.isFile?.() || !/\.lnk$/i.test(entry.name)) continue
      const label = entry.name.replace(/\.lnk$/i, '')
      const norm = label.toLowerCase().replace(/\s+/g, ' ')
      if (norm === query || norm.includes(query)) add({ kind: 'path', value: full, label, exact: norm === query })
    }
  }
  for (const root of roots) walk(root, 0)
  return targets.sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, 8).map(({ exact, ...target }) => target)
}

export function frameFor(op, area) {
  const { x, y, width, height } = area
  const half = Math.floor(width / 2)
  if (op === 'left') return { x, y, width: half, height }
  if (op === 'right') return { x: x + half, y, width: width - half, height }
  if (op === 'maximize') return { x, y, width, height }
  throw Error('Unknown window layout')
}

const inside = (r, a) =>
  r && r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height
const same = (a, b) => a && b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 2)

export function windowLayout(driver, api, { platform = process.platform, screen = null } = {}) {
  api ??= platform === 'win32' ? windowsLayoutApi({ screen }) : macAxApi()
  const saved = new Map()
  let closed = false
  function targetFor(w) {
    return api.windowTarget?.(w) ?? w.pid
  }
  function windowNames(w, cache = null) {
    if (cache?.has(w.id)) return cache.get(w.id)
    let driverName = ''
    try {
      driverName = driver.focusName(targetFor(w)) || ''
    } catch {
      // A window can disappear between enumeration and name lookup.
    }
    const names = [driverName, w.owner, w.name, w.title]
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => value.trim().toLowerCase())
    cache?.set(w.id, names)
    return names
  }
  function windows(pid) {
    const app = api.createApplication(pid)
    if (!app) return []
    try {
      api.setTimeout(app, 0.12)
      const value = api.copyAttribute(app, 'AXWindows')
      return value.refs || []
    } finally {
      api.release(app)
    }
  }
  function forget(id) {
    if (saved.has(id)) api.release(saved.get(id).ref)
    saved.delete(id)
  }
  function close() {
    closed = true
    for (const id of saved.keys()) forget(id)
    api.close()
  }
  async function run({ op, name, undo }, scope, choose, record) {
    const { area } = scope()
    const query = name.trim().toLowerCase()
    const visible = () => {
      const windowsOnScreen = api.onScreenWindows()
      const unique = new Map()
      for (const w of windowsOnScreen) {
        if (
          !w ||
          w.pid === process.pid ||
          w.layer !== 0 ||
          !(w.alpha > 0) ||
          !w.rect ||
          !inside(w.rect, area) ||
          unique.has(w.id)
        ) {
          continue
        }
        unique.set(w.id, w)
      }
      const candidates = [...unique.values()]
      const cache = new Map()
      const exact = candidates.filter((w) => windowNames(w, cache).includes(query))
      // Process names are usually ASCII while window titles can be localized
      // ("无标题 - 记事本"). Fall back to a substring match only when no exact
      // name matches; the picker still requires the user to choose explicitly.
      const matches = exact.length
        ? exact
        : candidates.filter((w) => windowNames(w, cache).some((entry) => entry.includes(query)))
      return matches
    }
    const list = visible().filter((w) => !undo || (
      undo.id === w.id && undo.pid === w.pid && same(undo.after, w.rect) && saved.get(w.id) === undo.original
    ))
    if (!list.length) throw Error('当前屏幕没有匹配的可见窗口')
    const index = await choose(
      list.map((w) => {
        const { id, rect: r, title } = w
        const extra = typeof title === 'string' && title.trim() && title.trim().toLowerCase() !== query
          ? ' · ' + title.trim().slice(0, 60)
          : ''
        return name + ' #' + id + ' · ' + Math.round(r.width) + '×' + Math.round(r.height) + ' @ ' +
          Math.round(r.x) + ', ' + Math.round(r.y) + extra
      }),
    )
    if (closed || index < 0) return false
    const item = list[index]
    const { workArea } = scope()
    if (
      !item ||
      !inside(workArea, area) ||
      !visible().some((w) => w.pid === item.pid && w.id === item.id && same(w.rect, item.rect))
    )
      throw Error('窗口或工作区已变化')
    const refs = windows(item.pid)
    let retained
    try {
      const matches = refs.filter((ref) => String(api.getWindowId(ref)) === String(item.id))
      if (matches.length !== 1) throw Error('无法核验窗口')
      const ref = matches[0]
      api.setTimeout(ref, 0.2)
      const prior = saved.get(item.id)
      if (prior && (prior.pid !== item.pid || !api.equal(ref, prior.ref))) forget(item.id)
      const original = saved.get(item.id)
      if ((op === 'restore' || undo) && !original) throw Error('此窗口没有保存的布局')
      scope()
      driver.activate(targetFor(item))
      if (!api.raiseWindow(ref)) throw Error('无法切换窗口')
      if (op === 'switch') return true
      const target = undo ? undo.before : op === 'restore' ? original.rect : frameFor(op, workArea)
      if (!inside(target, area)) throw Error('布局超出屏幕')
      if (!original) {
        if (saved.size >= 32) forget(saved.keys().next().value)
        saved.set(item.id, { ref, pid: item.pid, rect: item.rect, state: api.windowState?.(ref) ?? null })
        retained = ref
      }
      // Shrink before moving, then expand only after the new position is verified.
      const read = () => visible().find(w => w.id === item.id && w.pid === item.pid)?.rect
      let rect = read()
      if (!same(rect, item.rect)) throw Error('窗口已变化')
      const beforeState = api.windowState?.(ref) ?? null
      const targetState = undo
        ? undo.beforeState ?? null
        : op === 'restore'
          ? original.state ?? null
          : op === 'maximize'
            ? { maximized: true }
            : null
      if (targetState?.maximized === true && typeof api.maximizeWindow === 'function') {
        scope()
        if (!api.maximizeWindow(ref)) throw Error('窗口不支持最大化')
        rect = read()
        if (!same(rect, target)) throw Error('应用未采用请求的尺寸，请检查窗口')
      } else {
        const change = (kind, next) => {
          if (same(rect, next)) return
          scope()
          if (!inside(next, area) || !api.setWindowGeometry(ref, kind, next))
            throw Error('窗口不支持请求的布局，请尝试恢复布局')
          rect = read()
          if (!same(rect, next)) throw Error('应用未采用请求的尺寸，请检查窗口')
        }
        change('size', { ...rect, width: Math.min(rect.width, target.width), height: Math.min(rect.height, target.height) })
        change('position', { ...rect, x: target.x, y: target.y })
        change('size', { ...rect, width: target.width, height: target.height })
      }
      const stateMatches = (a, b) => (a?.maximized === true) === (b?.maximized === true)
      if (op === 'restore' || (undo && same(original.rect, target) && stateMatches(original.state, targetState))) forget(item.id)
      else if (!undo && !same(item.rect, rect)) {
        record?.({ op: 'undo', name, undo: {
          id: item.id, pid: item.pid, original: saved.get(item.id), before: item.rect,
          beforeState: beforeState ? { maximized: beforeState.maximized === true } : { maximized: false }, after: rect,
        } })
      }
      return true
    } finally {
      for (const ref of refs) if (ref !== retained) api.release(ref)
    }
  }
  return { run, close }
}
