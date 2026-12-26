import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { appBundles, frameFor, layoutCommand, windowLayout, windowsOpenTargets } from '../desktop/window-layout.mjs'
import {
  createWindowsLayoutApi,
  dipRectToPhysicalRect,
  frameInsets,
  outerRectForVisible,
  physicalRectToDipRect,
} from '../desktop/window-layout-windows.mjs'
const area = { x: -1001, y: 0, width: 1001, height: 800 }
const workArea = { ...area, y: 24, height: 776 }
const scope = () => ({ area, workArea })

test('offline grammar only opens exact app directories from fixed roots', () => {
  assert.deepEqual(layoutCommand('右半屏 Safari'), { op: 'right', name: 'Safari' })
  assert.deepEqual(layoutCommand('/app open TextEdit'), { op: 'open', name: 'TextEdit' })
  for (const name of ['../App', 'file:app', '/tmp/X', '.hidden', 'X\\Y'])
    assert.equal(layoutCommand('/app open ' + name), null)
  assert.deepEqual(
    appBundles('TextEdit', (dir) =>
      dir === '/Applications'
        ? [
            { name: 'TextEdit.app', isDirectory: () => true },
            { name: 'TextEdit.app', isDirectory: () => false },
          ]
        : [],
    ),
    ['/Applications/TextEdit.app'],
  )
  assert.deepEqual(frameFor('left', workArea), { x: -1001, y: 24, width: 500, height: 776 })
  assert.deepEqual(frameFor('right', workArea), { x: -501, y: 24, width: 501, height: 776 })
})

test('Windows instant open uses safe built-ins, known folders and exact Start Menu shortcuts', () => {
  const env = {
    WINDIR: 'C:\\Windows',
    USERPROFILE: 'C:\\Users\\demo',
    APPDATA: 'C:\\Users\\demo\\AppData\\Roaming',
    PROGRAMDATA: 'C:\\ProgramData',
  }
  const programs = join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  const read = (dir, options) => {
    assert.equal(options.withFileTypes, true)
    if (dir === programs) {
      return [
        { name: 'Chrome Helper.lnk', isFile: () => true },
        { name: 'Google Chrome.lnk', isFile: () => true },
        { name: 'Notepad.lnk', isFile: () => true },
        { name: 'Readme.txt', isFile: () => true },
        { name: 'Sub', isDirectory: () => true },
      ]
    }
    if (dir === join(programs, 'Sub')) return [{ name: 'Chrome Beta.lnk', isFile: () => true }]
    return []
  }
  assert.deepEqual(windowsOpenTargets('设置', { env, read }), [{ kind: 'url', value: 'ms-settings:', label: '设置' }])
  assert.deepEqual(windowsOpenTargets('calculator', { env, read }), [
    { kind: 'path', value: join(env.WINDIR, 'System32', 'calc.exe'), label: 'calc.exe' },
  ])
  assert.deepEqual(windowsOpenTargets('Desktop', { env, read }), [
    { kind: 'path', value: join(env.USERPROFILE, 'Desktop'), label: 'Desktop' },
  ])
  const chrome = windowsOpenTargets('Chrome', { env, read })
  assert.equal(chrome.length, 3)
  assert.equal(chrome[0].label, 'Chrome Helper', 'substring matches are allowed but capped and labelled')
  assert.ok(chrome.some((target) => target.label === 'Google Chrome'))
  assert.equal(windowsOpenTargets('Google Chrome', { env, read }).length, 1)
  assert.equal(windowsOpenTargets('Google Chrome', { env, read })[0].value, join(programs, 'Google Chrome.lnk'))
  for (const bad of ['../App', 'C:\\Windows\\calc.exe', 'file:foo', '', '.hidden'])
    assert.deepEqual(windowsOpenTargets(bad, { env, read }), [])
})
function setup() {
  const ws = [1, 2].map((id) => ({
    pid: 80001,
    id,
    alpha: 1,
    layer: 0,
    rect: { x: -900 + id * 30, y: 60, width: 300, height: 260 },
  }))
  const env = { ws, writes: [], refs: [1, 2], released: [], activated: [] }
  const driver = { focusName: () => 'Editor', activate: (id) => env.activated.push(id) }
  const api = {
    onScreenWindows: () => ws.map((w) => ({ ...w })),
    createApplication: () => 12,
    setTimeout() {},
    close() {},
    copyAttribute: () => ({ refs: env.refs }),
    getWindowId: (ref) => ref % 10,
    equal: (a, b) => a === b,
    raiseWindow: () => true,
    setWindowGeometry(ref, kind, rect) {
      assert.ok(rect.x >= area.x && rect.x + rect.width <= area.x + area.width)
      assert.ok(rect.y >= area.y && rect.y + rect.height <= area.y + area.height)
      if (env.rejectMove && kind === 'position') return false
      ws[(ref % 10) - 1].rect = rect
      env.writes.push(ref)
      return true
    },
    release: (ref) => env.released.push(ref),
  }
  const layout = windowLayout(driver, api)
  env.run = (
    op,
    choose = async (labels) => {
      assert.equal(labels.length, 2)
      return 1
    },
  ) => layout.run({ op, name: 'Editor' }, scope, choose, inverse => { env.inverse = inverse })
  env.undo = () => layout.run(env.inverse, scope, async labels => {
    assert.equal(labels.length, 1)
    return 0
  })
  env.close = layout.close
  return env
}
test('undo restores the previous layout and rejects a moved or replaced window', async () => {
  const e = setup()
  await e.run('left')
  const left = { ...e.ws[1].rect }
  await e.run('right')
  await e.undo()
  assert.deepEqual(e.ws[1].rect, left)
  await e.run('maximize')
  const count = e.writes.length
  e.ws[1].rect.x += 12
  await assert.rejects(e.undo())
  e.ws[1].rect.x -= 12
  e.refs = [1, 12]
  await assert.rejects(e.undo())
  assert.equal(e.writes.length, count)
  e.close()
})
test('multiple windows require a choice, restore moves only that window back to its initial bounds', async () => {
  const e = setup()
  const original = structuredClone(e.ws)
  await e.run('switch')
  assert.equal(e.writes.length, 0)
  await e.run('left')
  assert.deepEqual(e.ws[1].rect, frameFor('left', workArea))
  await e.run('maximize')
  assert.deepEqual(e.ws[1].rect, workArea)
  await e.run('restore')
  assert.deepEqual(e.ws, original)
  assert.deepEqual(e.writes, [2, 2, 2, 2, 2])
  await assert.rejects(e.run('restore'))
  e.close()
})
test('cancellation, lost identity, stale bounds and recycled window ids fail closed', async () => {
  const e = setup()
  assert.equal(await e.run('left', async () => -1), false)
  await assert.rejects(
    e.run('left', async () => {
      e.ws[1].id = 5
      return 1
    }),
  )
  e.ws[1].id = 2
  await assert.rejects(
    e.run('left', async () => {
      e.ws[1].rect = { ...e.ws[1].rect, y: 70 }
      return 1
    }),
  )
  assert.deepEqual(e.writes, [])
  await e.run('left')
  e.refs = [1, 12]
  await assert.rejects(e.run('restore'))
  assert.deepEqual(e.writes, [2, 2])
  e.close()
})
test('closing while the picker is open cannot reactivate the app', async () => {
  const e = setup()
  assert.equal(
    await e.run('switch', async () => {
      e.close()
      return 0
    }),
    false,
  )
  assert.deepEqual(e.activated, [])
})

test('a refused move cannot expand a window across the display edge', async () => {
  const e = setup()
  e.ws[1].rect = { x: -300, y: 24, width: 300, height: 300 }
  e.rejectMove = true
  await assert.rejects(e.run('maximize'))
  assert.deepEqual(e.writes, [])
  e.close()
})

test('Windows windows use native tokens, localized titles and maximize restore state', async () => {
  const ws = [{
    id: '101', pid: 90001, alpha: 1, layer: 0, title: '无标题 - 记事本',
    rect: { ...workArea },
  }]
  const env = { activated: [], maximized: true, restoreCalls: 0 }
  const driver = {
    focusName: (target) => target === '101:90001' ? 'Notepad' : null,
    activate: (target) => env.activated.push(target),
  }
  const api = {
    windowTarget: (w) => `${w.id}:${w.pid}`,
    onScreenWindows: () => ws.map((w) => ({ ...w, rect: { ...w.rect } })),
    createApplication: () => 12,
    setTimeout() {},
    close() {},
    copyAttribute: () => ({ refs: [{ id: '101', pid: 90001, handle: 101n }] }),
    getWindowId: (ref) => ref.id,
    equal: (a, b) => a.id === b.id && a.handle === b.handle,
    raiseWindow: () => true,
    windowState: () => ({ maximized: env.maximized }),
    maximizeWindow() {
      env.maximized = true
      ws[0].rect = { ...workArea }
      return true
    },
    setWindowGeometry(ref, kind, rect) {
      assert.ok(rect.x >= area.x && rect.x + rect.width <= area.x + area.width)
      if (env.maximized) env.restoreCalls += 1
      env.maximized = false
      ws[0].rect = rect
      return true
    },
    release() {},
  }
  const layout = windowLayout(driver, api)
  let inverse
  const run = (op, name = '记事本', choose = async (labels) => {
    assert.equal(labels.length, 1)
    assert.match(labels[0], /记事本|Notepad/)
    return 0
  }) => layout.run({ op, name }, scope, choose, (entry) => { inverse = entry })
  await run('left')
  assert.deepEqual(ws[0].rect, frameFor('left', workArea))
  assert.deepEqual(env.activated, ['101:90001'])
  assert.equal(env.maximized, false)
  assert.ok(env.restoreCalls > 0, 'moving a maximized window restores it before resizing')
  await layout.run(inverse, scope, async (labels) => {
    assert.equal(labels.length, 1)
    return 0
  })
  assert.equal(env.maximized, true)
  assert.deepEqual(ws[0].rect, workArea)
  await run('left')
  await run('restore')
  assert.equal(env.maximized, true)
  assert.deepEqual(ws[0].rect, workArea)
  layout.close()
})

test('Windows layout backend strips invisible borders and filters unsafe windows', () => {
  const visible = { left: 107, top: 100, right: 593, bottom: 393 }
  const outer = { left: 100, top: 100, right: 600, bottom: 400 }
  const insets = frameInsets(outer, visible)
  assert.deepEqual(insets, { left: 7, top: 0, right: 7, bottom: 7 })
  assert.deepEqual(outerRectForVisible({ left: 0, top: 0, right: 600, bottom: 480 }, insets), {
    left: -7, top: 0, right: 607, bottom: 487,
  })
  const scale = {
    dipToScreenPoint: ({ x, y }) => ({ x: Math.round(x * 1.25), y: Math.round(y * 1.25) }),
    screenToDipRect: (_win, rect) => ({
      x: rect.x / 1.25, y: rect.y / 1.25, width: rect.width / 1.25, height: rect.height / 1.25,
    }),
  }
  assert.deepEqual(dipRectToPhysicalRect(scale, { x: 0, y: 0, width: 768, height: 816 }), {
    left: 0, top: 0, right: 960, bottom: 1020,
  })
  assert.deepEqual(physicalRectToDipRect(scale, { left: 0, top: 0, right: 960, bottom: 1020 }), {
    x: 0, y: 0, width: 768, height: 816,
  })
  const s = { x: -800, y: -200, width: 400, height: 300 }
  assert.deepEqual(dipRectToPhysicalRect(null, s), { left: -800, top: -200, right: -400, bottom: 100 })

  const states = new Map([
    [100n, { pid: 500, title: 'Notepad', ex: 0, owner: 0n, visible: true, iconic: false, zoomed: false, cloaked: 0 }],
    [200n, { pid: 501, title: 'Tool', ex: 0x80, owner: 0n, visible: true, iconic: false, zoomed: false, cloaked: 0 }],
    [300n, { pid: 502, title: 'Cloaked', ex: 0, owner: 0n, visible: true, iconic: false, zoomed: false, cloaked: 1 }],
    [400n, { pid: 503, title: 'Owned dialog', ex: 0, owner: 100n, visible: true, iconic: false, zoomed: false, cloaked: 0 }],
    [500n, { pid: 504, title: 'Minimized', ex: 0, owner: 0n, visible: true, iconic: true, zoomed: false, cloaked: 0 }],
  ])
  const order = [100n, 200n, 300n, 400n, 500n]
  const rects = new Map([[100n, { outer: { ...outer }, visible: { ...visible } }]])
  const calls = []
  const writeRect = (buf, r) => {
    buf.writeInt32LE(r.left, 0); buf.writeInt32LE(r.top, 4); buf.writeInt32LE(r.right, 8); buf.writeInt32LE(r.bottom, 12)
  }
  const win32 = {
    getTopWindow: () => order[0],
    getWindow: (hwnd, cmd) => cmd === 2 ? (order[order.indexOf(hwnd) + 1] ?? 0n) : states.get(hwnd)?.owner ?? 0n,
    getShellWindow: () => 999n,
    getForegroundWindow: () => 100n,
    setForegroundWindow: (hwnd) => { calls.push(['foreground', hwnd]); return 1 },
    isWindow: (hwnd) => states.has(hwnd),
    isWindowVisible: (hwnd) => states.get(hwnd)?.visible ?? false,
    isIconic: (hwnd) => states.get(hwnd)?.iconic ?? false,
    isZoomed: (hwnd) => states.get(hwnd)?.zoomed ?? false,
    getWindowTextW: (hwnd, buf, max) => {
      const title = states.get(hwnd)?.title ?? ''
      buf.fill(0); buf.write(title, 0, 'utf16le'); return Math.min(title.length, max)
    },
    getWindowThreadProcessId: (hwnd, out) => { out[0] = states.get(hwnd)?.pid ?? 0; return 1 },
    getWindowLongW: (hwnd) => states.get(hwnd)?.ex ?? 0,
    getWindowRect: (hwnd, buf) => {
      const r = rects.get(hwnd)?.outer
      if (!r) return 0
      writeRect(buf, r); return 1
    },
    getWindowDwm: (hwnd, attr, buf) => {
      if (attr === 14) { buf.writeUInt32LE(states.get(hwnd)?.cloaked ?? 0, 0); return 0 }
      const r = rects.get(hwnd)?.visible
      if (!r) return -1
      writeRect(buf, r); return 0
    },
    showWindow: (hwnd, cmd) => {
      calls.push(['show', hwnd, cmd])
      if (cmd === 3) states.get(hwnd).zoomed = true
      if (cmd === 9) states.get(hwnd).zoomed = false
      return 1
    },
    setWindowPos: (hwnd, _after, x, y, w, h, flags) => {
      calls.push(['pos', hwnd, x, y, w, h, flags])
      const old = rects.get(hwnd)
      const i = frameInsets(old.outer, old.visible)
      const nextOuter = { left: x, top: y, right: x + w, bottom: y + h }
      rects.set(hwnd, {
        outer: nextOuter,
        visible: { left: nextOuter.left + i.left, top: nextOuter.top + i.top, right: nextOuter.right - i.right, bottom: nextOuter.bottom - i.bottom },
      })
      return 1
    },
  }
  const api = createWindowsLayoutApi({ screen: null, win32, ownPid: 999 })
  const listed = api.onScreenWindows()
  assert.deepEqual(listed.map((w) => w.id), ['100'], 'tool, cloaked, owned and minimized windows are excluded')
  assert.equal(listed[0].title, 'Notepad')
  assert.deepEqual(listed[0].rect, { x: 107, y: 100, width: 486, height: 293 })
  assert.equal(api.windowTarget(listed[0]), '100:500')
  const app = api.createApplication(500)
  const refs = api.copyAttribute(app, 'AXWindows').refs
  assert.equal(refs.length, 1)
  assert.equal(api.getWindowId(refs[0]), '100')
  api.setWindowGeometry(refs[0], 'size', { x: 768, y: 0, width: 768, height: 816 })
  const pos = calls.find((call) => call[0] === 'pos')
  assert.deepEqual(pos, ['pos', 100n, 761, 0, 782, 823, 0x14])
  assert.deepEqual(rects.get(100n).visible, { left: 768, top: 0, right: 1536, bottom: 816 })
  states.get(100n).zoomed = true
  const before = calls.length
  api.setWindowGeometry(refs[0], 'size', { x: 0, y: 0, width: 768, height: 816 })
  assert.deepEqual(calls.slice(before).find((call) => call[0] === 'show'), ['show', 100n, 9])
  assert.equal(api.maximizeWindow(refs[0]), true)
  assert.equal(api.windowState(refs[0]).maximized, true)
  assert.equal(api.raiseWindow(refs[0]), true)
  api.close()
})
