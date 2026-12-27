import { createRequire } from 'node:module'

// Native Windows window-layout backend for /app commands (open/switch/left/right/
// maximize/restore). Uses the same window tokens ({hwnd}:{pid}) as desktop/windows.mjs
// so focus verification and activation stay consistent with desktop control.

const GW_HWNDNEXT = 2
const GW_OWNER = 4
const GWL_EXSTYLE = -20
const WS_EX_TRANSPARENT = 0x00000020
const WS_EX_TOOLWINDOW = 0x00000080
const WS_EX_APPWINDOW = 0x00040000
const WS_EX_NOACTIVATE = 0x08000000
const DWMWA_EXTENDED_FRAME_BOUNDS = 9
const DWMWA_CLOAKED = 14
const SW_MAXIMIZE = 3
const SW_RESTORE = 9
const SWP_NOZORDER = 0x0004
const SWP_NOACTIVATE = 0x0010
const MAX_WINDOWS = 512
const MIN_DIP_WIDTH = 48
const MIN_DIP_HEIGHT = 32

export function frameInsets(outer, visible) {
  return {
    left: visible.left - outer.left,
    top: visible.top - outer.top,
    right: outer.right - visible.right,
    bottom: outer.bottom - visible.bottom,
  }
}

export function outerRectForVisible(visible, insets) {
  return {
    left: visible.left - insets.left,
    top: visible.top - insets.top,
    right: visible.right + insets.right,
    bottom: visible.bottom + insets.bottom,
  }
}

export function dipRectToPhysicalRect(screen, rect) {
  if (typeof screen?.dipToScreenPoint === 'function') {
    const tl = screen.dipToScreenPoint({ x: Math.round(rect.x), y: Math.round(rect.y) })
    const br = screen.dipToScreenPoint({
      x: Math.round(rect.x + rect.width),
      y: Math.round(rect.y + rect.height),
    })
    if ([tl?.x, tl?.y, br?.x, br?.y].every(Number.isFinite)) {
      return { left: Math.round(tl.x), top: Math.round(tl.y), right: Math.round(br.x), bottom: Math.round(br.y) }
    }
  }
  return {
    left: Math.round(rect.x),
    top: Math.round(rect.y),
    right: Math.round(rect.x + rect.width),
    bottom: Math.round(rect.y + rect.height),
  }
}

export function physicalRectToDipRect(screen, phys) {
  const rect = { x: phys.left, y: phys.top, width: phys.right - phys.left, height: phys.bottom - phys.top }
  if (typeof screen?.screenToDipRect === 'function') {
    const dip = screen.screenToDipRect(null, rect)
    if (dip && [dip.x, dip.y, dip.width, dip.height].every(Number.isFinite)) {
      return { x: dip.x, y: dip.y, width: dip.width, height: dip.height }
    }
  }
  if (typeof screen?.screenToDipPoint === 'function') {
    const tl = screen.screenToDipPoint({ x: rect.x, y: rect.y })
    const br = screen.screenToDipPoint({ x: rect.x + rect.width, y: rect.y + rect.height })
    if ([tl?.x, tl?.y, br?.x, br?.y].every(Number.isFinite)) {
      return { x: tl.x, y: tl.y, width: br.x - tl.x, height: br.y - tl.y }
    }
  }
  return rect
}

function loadWin32() {
  if (process.platform !== 'win32' || !['x64', 'arm64'].includes(process.arch)) {
    throw Error('Windows 窗口布局后端仅支持 Windows')
  }
  const koffi = createRequire(import.meta.url)('koffi')
  const user32 = koffi.load('user32.dll')
  const dwmapi = koffi.load('dwmapi.dll')
  const kernel = koffi.load('kernel32.dll')
  return {
    getTopWindow: user32.func('uintptr_t GetTopWindow(uintptr_t)'),
    getWindow: user32.func('uintptr_t GetWindow(uintptr_t, uint32_t)'),
    getShellWindow: user32.func('uintptr_t GetShellWindow()'),
    getForegroundWindow: user32.func('uintptr_t GetForegroundWindow()'),
    setForegroundWindow: user32.func('int SetForegroundWindow(uintptr_t)'),
    isWindow: user32.func('int IsWindow(uintptr_t)'),
    isWindowVisible: user32.func('int IsWindowVisible(uintptr_t)'),
    isIconic: user32.func('int IsIconic(uintptr_t)'),
    isZoomed: user32.func('int IsZoomed(uintptr_t)'),
    getWindowTextW: user32.func('int GetWindowTextW(uintptr_t, void *, int)'),
    getWindowThreadProcessId: user32.func('uint32_t GetWindowThreadProcessId(uintptr_t, _Out_ uint32_t *)'),
    getWindowLongW: user32.func('int32_t GetWindowLongW(uintptr_t, int)'),
    getWindowRect: user32.func('int GetWindowRect(uintptr_t, void *)'),
    getWindowDwm: dwmapi.func('int32_t DwmGetWindowAttribute(uintptr_t, uint32_t, void *, uint32_t)'),
    showWindow: user32.func('int ShowWindow(uintptr_t, int)'),
    setWindowPos: user32.func('int SetWindowPos(uintptr_t, intptr_t, int, int, int, int, uint32_t)'),
    openProcess: kernel.func('void *OpenProcess(uint32_t, int, uint32_t)'),
    queryProcessImage: kernel.func('int QueryFullProcessImageNameW(void *, uint32_t, void *, _Inout_ uint32_t *)'),
    closeHandle: kernel.func('int CloseHandle(void *)'),
  }
}

function readWinRect(fn, hwnd) {
  const buf = Buffer.alloc(16)
  if (!fn(hwnd, buf)) return null
  const left = buf.readInt32LE(0)
  const top = buf.readInt32LE(4)
  const right = buf.readInt32LE(8)
  const bottom = buf.readInt32LE(12)
  return right > left && bottom > top ? { left, top, right, bottom } : null
}

function readDwmRect(api, hwnd) {
  const buf = Buffer.alloc(16)
  if (api.getWindowDwm(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, buf, buf.length) !== 0) return null
  const left = buf.readInt32LE(0)
  const top = buf.readInt32LE(4)
  const right = buf.readInt32LE(8)
  const bottom = buf.readInt32LE(12)
  return right > left && bottom > top ? { left, top, right, bottom } : null
}

function readProcessName(api, pid) {
  if (!api?.openProcess || !api?.queryProcessImage || !api?.closeHandle) return ''
  const handle = api.openProcess(0x1000, 0, pid) // PROCESS_QUERY_LIMITED_INFORMATION
  if (!handle) return ''
  try {
    const path = Buffer.alloc(65536)
    const length = [path.length / 2]
    if (!api.queryProcessImage(handle, 0, path, length)) return ''
    return path.toString('utf16le', 0, length[0] * 2).split('\\').pop().replace(/\.exe$/i, '')
  } catch {
    return ''
  } finally {
    try {
      api.closeHandle(handle)
    } catch {}
  }
}

export function createWindowsLayoutApi({ screen = null, win32 = null, ownPid = process.pid } = {}) {
  let api = win32
  let closed = false
  const ensure = () => {
    if (closed) throw Error('窗口布局已关闭')
    api ??= loadWin32()
    return api
  }

  function windowPid(hwnd) {
    const out = [0]
    ensure().getWindowThreadProcessId(hwnd, out)
    return out[0]
  }

  function readTitle(hwnd) {
    const max = 512
    const buf = Buffer.alloc(max * 2)
    const len = ensure().getWindowTextW(hwnd, buf, max)
    if (!(len > 0)) return ''
    return buf.toString('utf16le', 0, Math.min(len, max) * 2).trim()
  }

  function readRects(hwnd) {
    const outer = readWinRect(ensure().getWindowRect, hwnd)
    const visible = readDwmRect(ensure(), hwnd) ?? outer
    return outer && visible ? { outer, visible } : null
  }

  function makeRef(id, pid, hwnd) {
    return Object.freeze({ id: String(id), pid, hwnd })
  }

  function validRef(ref) {
    if (!ref || ref.hwnd == null || closed) return false
    const w = ensure()
    if (!w.isWindow(ref.hwnd)) return false
    return windowPid(ref.hwnd) === ref.pid
  }

  function collect({ includeApp = false } = {}) {
    const w = ensure()
    if (closed) return []
    const windows = []
    const seen = new Set()
    const shell = w.getShellWindow()
    const shellKey = shell ? String(shell) : ''
    let hwnd = w.getTopWindow(0n)
    let visited = 0
    while (hwnd && visited < MAX_WINDOWS) {
      visited += 1
      const key = String(hwnd)
      if (seen.has(key)) break
      seen.add(key)
      const next = w.getWindow(hwnd, GW_HWNDNEXT)
      try {
        if (key === shellKey) continue
        if (!w.isWindowVisible(hwnd) || w.isIconic(hwnd)) continue
        const pid = windowPid(hwnd)
        if (!pid || pid === ownPid) continue
        const cloaked = (() => {
          const buf = Buffer.alloc(4)
          return w.getWindowDwm(hwnd, DWMWA_CLOAKED, buf, 4) === 0 && buf.readUInt32LE(0) !== 0
        })()
        if (cloaked) continue
        const exStyle = w.getWindowLongW(hwnd, GWL_EXSTYLE)
        if (exStyle & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT)) continue
        const owner = w.getWindow(hwnd, GW_OWNER)
        if (owner && !(exStyle & WS_EX_APPWINDOW)) continue
        const title = readTitle(hwnd)
        if (!title) continue
        const rects = readRects(hwnd)
        if (!rects) continue
        const rect = physicalRectToDipRect(screen, rects.visible)
        if (!rect || rect.width < MIN_DIP_WIDTH || rect.height < MIN_DIP_HEIGHT) continue
        const entry = { id: key, pid, hwnd, rect, title }
        if (includeApp) entry.app = readProcessName(w, pid)
        windows.push(entry)
      } finally {
        hwnd = next
      }
    }
    return windows
  }

  function setVisibleRect(ref, dipRect) {
    const w = ensure()
    const hwnd = ref.hwnd
    if (!validRef(ref)) return false
    if (w.isZoomed(hwnd)) {
      w.showWindow(hwnd, SW_RESTORE)
      if (!validRef(ref)) return false
    }
    const rects = readRects(hwnd)
    if (!rects) return false
    const insets = frameInsets(rects.outer, rects.visible)
    const visible = dipRectToPhysicalRect(screen, dipRect)
    const outer = outerRectForVisible(visible, insets)
    const width = outer.right - outer.left
    const height = outer.bottom - outer.top
    if (!(width > 0 && height > 0)) return false
    return Boolean(w.setWindowPos(hwnd, 0, outer.left, outer.top, width, height, SWP_NOZORDER | SWP_NOACTIVATE))
  }

  return {
    windowTarget(window) {
      return `${window.id}:${window.pid}`
    },
    onScreenWindows(options = {}) {
      return collect(options).map(({ id, pid, rect, title, app }) => ({
        id,
        pid,
        layer: 0,
        alpha: 1,
        rect: { ...rect },
        title,
        ...(options?.includeApp ? { app: app || title } : {}),
      }))
    },
    createApplication(pid) {
      const refs = collect()
        .filter((w) => w.pid === pid)
        .map((w) => makeRef(w.id, w.pid, w.hwnd))
      return { pid, refs }
    },
    setTimeout() {},
    copyAttribute(app, attribute) {
      return attribute === 'AXWindows' ? { refs: app?.refs ?? [] } : { refs: [] }
    },
    getWindowId(ref) {
      return ref?.id ?? null
    },
    equal(a, b) {
      return Boolean(a && b && a.id === b.id && a.pid === b.pid && a.hwnd === b.hwnd)
    },
    raiseWindow(ref) {
      if (!validRef(ref)) return false
      const w = ensure()
      if (w.getForegroundWindow() === ref.hwnd) return true
      return Boolean(w.setForegroundWindow(ref.hwnd))
    },
    windowState(ref) {
      if (!validRef(ref)) return null
      return { maximized: Boolean(ensure().isZoomed(ref.hwnd)) }
    },
    maximizeWindow(ref) {
      if (!validRef(ref)) return false
      const w = ensure()
      if (!w.isZoomed(ref.hwnd)) w.showWindow(ref.hwnd, SW_MAXIMIZE)
      return Boolean(w.isZoomed(ref.hwnd))
    },
    setWindowGeometry(ref, _kind, rect) {
      return setVisibleRect(ref, rect)
    },
    release() {},
    close() {
      closed = true
    },
  }
}

export function windowsLayoutApi(options) {
  return createWindowsLayoutApi(options)
}