import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createComputerMemoryStore, normalizeMemoryEntry } from '../src/computer-memory.mjs'
import { redactSecrets, safeMemoryAction, safeMemoryText } from '../src/privacy-guard.mjs'

test('privacy guard redacts credentials, emails, phones and typed input', () => {
  const text = 'login password=hunter2 contact user@example.com call 13800138000 card 4111 1111 1111 1111'
  const clean = redactSecrets(text)
  assert.doesNotMatch(clean, /hunter2|user@example.com|13800138000|4111/)
  assert.match(clean, /\[redacted\]/)
  assert.match(clean, /\[email\]/)
  assert.equal(safeMemoryAction('输入 “my secret value”'), 'type [hidden]')
  assert.equal(safeMemoryAction('按下 primary+v'), 'paste [hidden]')
  assert.equal(safeMemoryText('密码是 abc12345'), '')
})

test('computer memory persists, recalls relevant completed tasks and hides typed text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sidiver-memory-'))
  try {
    const file = join(dir, 'computer-memory.json')
    const store = createComputerMemoryStore(file, { now: () => 1000 })
    const saved = store.remember({
      goal: 'Update the invoice spreadsheet title',
      app: 'Excel',
      actions: ['点击 “TITLE”', '输入 “Confidential Draft 2026”', '按下 primary+s'],
      result: '已完成',
    })
    assert.equal(saved.goal, 'Update the invoice spreadsheet title')
    assert.deepEqual(saved.actions, ['点击 “TITLE”', 'type [hidden]', '按下 primary+s'])
    const raw = readFileSync(file, 'utf8')
    assert.doesNotMatch(raw, /Confidential Draft/)
    assert.match(raw, /type \[hidden\]/)

    const reopened = createComputerMemoryStore(file, { now: () => 2000 })
    const recalled = reopened.search('change invoice title', 3)
    assert.equal(recalled.length, 1)
    assert.equal(recalled[0].goal, 'Update the invoice spreadsheet title')
    assert.equal(recalled[0].result, 'previously completed in Excel')
    assert.equal(reopened.search('unrelated banana', 3).length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('computer memory rejects secrets, skips interrupted tasks and respects disable/clear', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sidiver-memory-'))
  try {
    const file = join(dir, 'computer-memory.json')
    const store = createComputerMemoryStore(file)
    assert.equal(store.remember({ goal: 'set password=hunter2', app: 'Chrome', actions: [], result: 'completed' }), null)
    store.remember({ goal: 'Open browser settings', app: 'Chrome', actions: ['点击 “设置”'], result: '已完成' })
    store.remember({ goal: 'Export report', app: 'Excel', actions: ['点击 “导出”'], result: '已被新指令打断' })
    const status = store.status()
    assert.equal(status.count, 2)
    assert.equal(store.search('export report', 3).length, 0)
    assert.equal(store.search('open browser', 3).length, 1)

    store.setEnabled(false)
    assert.equal(store.remember({ goal: 'Another task', app: 'Chrome', actions: [], result: 'done' }), null)
    assert.deepEqual(store.search('browser', 3), [])
    const cleared = store.clear()
    assert.equal(cleared.count, 0)
    store.setEnabled(true)
    assert.equal(store.remember({ goal: 'Fresh task', app: 'Notepad', actions: [], result: 'done' }).goal, 'Fresh task')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('normalizeMemoryEntry flags failed results and clamps fields', () => {
  const entry = normalizeMemoryEntry({ goal: 'x'.repeat(500), app: 'A', actions: ['1', '2', '3', '4', '5', '6', '7', '8'], result: 'cancelled' }, 42)
  assert.equal(entry.success, false)
  assert.equal(entry.outcome, 'interrupted')
  assert.equal(entry.actions.length, 6)
  assert.ok(entry.goal.length <= 300)
  assert.equal(entry.time, 42)
})