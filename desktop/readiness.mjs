import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { buildReadiness } from '../src/readiness.mjs'

export function writeReadiness(directory, report, now = Date.now()) {
  if (!directory) return null
  const payload = buildReadiness(report, now)
  const path = join(directory, 'readiness.json')
  const temp = path + '.' + randomUUID()
  try {
    mkdirSync(directory, { recursive: true })
    writeFileSync(temp, JSON.stringify(payload, null, 2), { flag: 'wx', mode: 0o600 })
    renameSync(temp, path)
    return path
  } catch {
    return null
  }
}