import test from 'node:test'
import assert from 'node:assert/strict'
import { browserAddress, quickPlan } from '../src/fast.mjs'
import { shortcut } from '../src/local.mjs'
import { action } from '../src/actions.mjs'
import { TLDS, TLD_COUNT } from '../src/tlds.mjs'
import { buildReadiness } from '../src/readiness.mjs'

const desktop = { mode: 'vision', desktop: true, quick: true }
const done = { name: 'done', text: '已完成' }

test('Freefall instant browser commands resolve offline', () => {
  assert.deepEqual(quickPlan('zoom in', desktop), [{ name: 'key', key: 'primary+plus' }, done])
  assert.deepEqual(quickPlan('zoom out', desktop), [{ name: 'key', key: 'primary+minus' }, done])
  assert.deepEqual(quickPlan('reset zoom', desktop), [{ name: 'key', key: 'primary+0' }, done])
  assert.deepEqual(quickPlan('reload', desktop), [{ name: 'key', key: 'primary+r' }, done])
  assert.deepEqual(shortcut('放大页面'), { name: 'key', key: 'primary+plus' })
  assert.deepEqual(shortcut('缩小'), { name: 'key', key: 'primary+minus' })
  assert.deepEqual(shortcut('刷新页面'), { name: 'key', key: 'primary+r' })
  for (const key of ['primary+r', 'primary+plus', 'primary+minus', 'primary+0'])
    assert.equal(action({ name: 'key', key }).key, key)
})

test('again repeats the previous scroll within 15 seconds and expires afterwards', () => {
  const previous = { axis: 'y', direction: -1, amount: 380, time: 1000 }
  assert.deepEqual(quickPlan('again', desktop, previous, 2000), [{ name: 'scroll', dy: -380 }, done])
  assert.deepEqual(quickPlan('再来一次', desktop, previous, 2000), [{ name: 'scroll', dy: -380 }, done])
  assert.deepEqual(quickPlan('again', desktop, { ...previous, axis: 'x', direction: 1 }, 2000), [
    { name: 'scroll', dx: 380 },
    done,
  ])
  assert.equal(quickPlan('again', desktop, previous, 17000), null)
  assert.throws(() => quickPlan('again', { ...desktop, mode: 'local' }), /向上或向下滚动/)
})

test('another page repeats the previous direction or scrolls one page down', () => {
  const previous = { axis: 'y', direction: -1, amount: 380, time: 1000 }
  assert.deepEqual(quickPlan('another page', desktop, previous, 2000), [{ name: 'scroll', dy: -600 }, done])
  assert.deepEqual(quickPlan('one more page', desktop), [{ name: 'scroll', dy: 600 }, done])
  assert.deepEqual(quickPlan('再翻一页', desktop, { ...previous, direction: 1 }, 2000), [
    { name: 'scroll', dy: 600 },
    done,
  ])
})

test('bare domains open as HTTPS links only when the IANA TLD is real', () => {
  assert.ok(TLDS.has('com') && TLDS.has('ai') && TLDS.has('cn'))
  assert.ok(TLD_COUNT > 1000)
  assert.deepEqual(browserAddress('open example.com'), { url: 'https://example.com/', edge: false })
  assert.deepEqual(browserAddress('打开 example.com/path?q=1'), { url: 'https://example.com/path?q=1', edge: false })
  assert.deepEqual(browserAddress('在edge浏览器打开docs.python.org'), {
    url: 'https://docs.python.org/',
    edge: true,
  })
  for (const text of [
    'open notes',
    'open budgets.csv',
    'open script.exe',
    'open com.example.app',
    'open my.unknown-tld-zzzz',
    'open localhost:3000',
    'do not open example.com',
    'open example.com then click Save',
  ])
    assert.equal(browserAddress(text), null, text)
})

test('copy screen is an offline quick action', () => {
  assert.deepEqual(quickPlan('copy screen', desktop), [{ name: 'copyScreen' }, done])
  assert.deepEqual(quickPlan('截屏到剪贴板', desktop), [{ name: 'copyScreen' }, done])
  assert.equal(quickPlan('copy screen', { ...desktop, quick: false }), null)
})

test('readiness report strips diagnostics detail and lists problems only', () => {
  const report = buildReadiness(
    {
      platform: 'win32',
      ok: false,
      checks: [
        { id: 'node', label: 'Node.js', status: 'ok', detail: 'v22.12', fix: '' },
        { id: 'key', label: 'Model key', status: 'missing', detail: 'sk-secret-123', fix: 'Add a key.' },
      ],
    },
    1700000000000,
  )
  assert.equal(report.ready, false)
  assert.equal(report.platform, 'win32')
  assert.deepEqual(report.problems, [
    { id: 'key', label: 'Model key', status: 'missing', fix: 'Add a key.' },
  ])
  assert.equal(JSON.stringify(report).includes('sk-secret'), false)
  assert.equal('detail' in report.checks[0], false)
  assert.equal(new Date(report.updatedAt).getTime(), 1700000000000)
})