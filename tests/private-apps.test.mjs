import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizePrivateApps, isPrivateApp, privateWindowRects, MAX_PRIVATE_APPS } from '../src/private-apps.mjs'
import { createPrivateAppsStore } from '../desktop/private-apps.mjs'
import { Session } from '../src/session.mjs'

test('normalizePrivateApps accepts arrays or newline text and removes duplicates', () => {
  assert.deepEqual(normalizePrivateApps('Notepad.exe\n\n  keePassXC  \nnotepad\nBank, WeChat'), [
    'Notepad',
    'keePassXC',
    'Bank',
    'WeChat',
  ])
  assert.deepEqual(normalizePrivateApps(['a', 'ValidApp', 'validapp', 'x'.repeat(81)]), ['ValidApp'])
  assert.equal(normalizePrivateApps(Array.from({ length: 80 }, (_, i) => 'App' + i)).length, MAX_PRIVATE_APPS)
  assert.deepEqual(normalizePrivateApps(undefined), [])
})

test('privateWindowRects masks background private-app windows and excludes our own pid', () => {
  const windows = [
    { pid: 100, app: 'Notepad', rect: { x: 10, y: 20, width: 300, height: 200 } },
    { pid: 200, app: 'KeePassXC', rect: { x: 400, y: 80, width: 320, height: 240 }, title: 'Passwords' },
    { pid: 300, app: 'KeePassXC', rect: { x: 430, y: 80, width: 320, height: 240 }, title: 'Duplicate' },
    { pid: 200, app: 'KeePassXC', rect: { x: 700, y: 80, width: 320, height: 240 } },
    { pid: 400, app: 'Unknown', title: 'KeePassXC', rect: { x: 900, y: 80, width: 320, height: 240 } },
    { pid: process.pid, app: 'KeePassXC', rect: { x: 0, y: 0, width: 50, height: 50 } },
    { pid: 500, app: 'KeePassXC', rect: { x: 0, y: 0, width: 0, height: 50 } },
  ]
  assert.deepEqual(privateWindowRects(windows, ['KeePassXC'], process.pid), [
    { x: 400, y: 80, width: 320, height: 240, app: 'KeePassXC' },
    { x: 430, y: 80, width: 320, height: 240, app: 'KeePassXC' },
    { x: 700, y: 80, width: 320, height: 240, app: 'KeePassXC' },
  ])
  assert.deepEqual(privateWindowRects(windows, []), [])
})

test('isPrivateApp matches exact names and product names containing the entry', () => {
  assert.equal(isPrivateApp(['Notepad', '1Password'], 'Notepad'), true)
  assert.equal(isPrivateApp(['Notepad'], 'notepad.exe'), true)
  assert.equal(isPrivateApp(['Chrome'], 'Google Chrome'), true)
  assert.equal(isPrivateApp(['Bank'], 'BankOfAmerica'), true)
  assert.equal(isPrivateApp(['Notepad'], 'Calculator'), false)
  assert.equal(isPrivateApp(['Notepad'], ''), false)
  assert.equal(isPrivateApp([], 'Notepad'), false)
})

test('private-apps store persists an atomic JSON list in user data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sidiver-private-'))
  try {
    const store = createPrivateAppsStore(dir)
    assert.deepEqual(store.list(), [])
    assert.deepEqual(store.set('KeePassXC\nBank'), ['KeePassXC', 'Bank'])
    assert.deepEqual(store.add('WeChat'), ['KeePassXC', 'Bank', 'WeChat'])
    assert.deepEqual(store.remove(1), ['KeePassXC', 'WeChat'])
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'private-apps.json'), 'utf8')), ['KeePassXC', 'WeChat'])
    const reloaded = createPrivateAppsStore(dir)
    assert.deepEqual(reloaded.list(), ['KeePassXC', 'WeChat'])
    assert.deepEqual(reloaded.clear(), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a task in a private app is blocked before any planning or screenshot', async () => {
  let planned = 0
  const session = new Session(
    {
      currentAppName: () => 'KeePassXC',
      plan() {
        planned++
        return [{ name: 'done', text: 'no' }]
      },
      perform() {},
    },
    () => {},
  )
  Object.assign(session.config, { desktop: true, mode: 'vision', privateApps: ['KeePassXC'] })
  await session.submit('scroll down')
  assert.equal(session.state.phase, 'error')
  assert.match(session.state.text, /隐私应用清单/)
  assert.equal(planned, 0)
})

test('switching to a non-private app allows the same command', async () => {
  let planned = 0
  let app = 'Notepad'
  const session = new Session(
    {
      currentAppName: () => app,
      plan() {
        planned++
        return [{ name: 'done', text: 'ok' }]
      },
      perform() {},
    },
    () => {},
  )
  Object.assign(session.config, { desktop: true, mode: 'vision', privateApps: ['KeePassXC'] })
  await session.submit('scroll down')
  assert.equal(session.state.phase, 'done')
  assert.equal(planned, 0) // quick local scroll avoids the planner entirely
})

test('copy screen runs through the host clipboard hook', async () => {
  let copied = 0
  const performed = []
  const session = new Session(
    {
      currentAppName: () => 'Notepad',
      copyScreen: async (signal) => {
        assert.ok(signal)
        copied++
        return true
      },
      perform: (a) => performed.push(a),
    },
    () => {},
  )
  Object.assign(session.config, { desktop: true, mode: 'vision', quick: true })
  await session.submit('copy screen')
  assert.equal(copied, 1)
  assert.equal(performed.length, 0)
  assert.equal(session.state.phase, 'done')
  assert.match(session.state.text, /剪贴板/)
})