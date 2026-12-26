import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { normalizePrivateApps } from '../src/private-apps.mjs'

export function createPrivateAppsStore(directory) {
  const path = join(directory, 'private-apps.json')
  let cached

  function load() {
    if (cached) return cached
    try {
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.size > 64 * 1024) throw Error()
      const parsed = JSON.parse(readFileSync(path, 'utf8'))
      cached = normalizePrivateApps(Array.isArray(parsed) ? parsed : [])
    } catch (e) {
      if (e.code !== 'ENOENT') cached = []
      else cached = []
    }
    return cached
  }

  function save(list) {
    const clean = normalizePrivateApps(list)
    const temp = path + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(clean), { flag: 'wx', mode: 0o600 })
    renameSync(temp, path)
    cached = clean
    return [...clean]
  }

  return {
    list: () => [...load()],
    set: (list) => save(list),
    add(entry) {
      return save([...load(), entry])
    },
    remove(index) {
      const next = [...load()]
      if (!Number.isInteger(index) || index < 0 || index >= next.length) return next
      next.splice(index, 1)
      return save(next)
    },
    clear() {
      return save([])
    },
  }
}