// Private-apps guard, aligned with UllrAI/OpenSkydive SensitiveApps and
// Freefall's --exclude-app. Pure helpers shared by renderer, session and desktop.

export const MAX_PRIVATE_APPS = 50
export const MAX_PRIVATE_APP_LEN = 80

function cleanEntry(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.exe$/i, '')
    .trim()
}

/** Accept an array or a newline/comma separated string; returns unique entries. */
export function normalizePrivateApps(value) {
  const raw = Array.isArray(value)
    ? value
    : String(value ?? '').split(/[\r\n,，;；]+/)
  const out = []
  const seen = new Set()
  for (const item of raw) {
    const entry = cleanEntry(item)
    if (entry.length < 2 || entry.length > MAX_PRIVATE_APP_LEN) continue
    const key = entry.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(entry)
    if (out.length >= MAX_PRIVATE_APPS) break
  }
  return out
}

/** True when the focused application belongs to the user's private-apps list. */
export function isPrivateApp(list, appName) {
  const name = cleanEntry(appName).toLowerCase()
  if (!name) return false
  for (const entry of normalizePrivateApps(list)) {
    const key = entry.toLowerCase()
    if (name === key || name.includes(key)) return true
  }
  return false
}

/**
 * Collect visible window rectangles that belong to private apps so every
 * capture can black them out even when another app has focus. Matches the
 * process/bundle name first and only falls back to the window title when the
 * platform did not expose an app identity.
 */
export function privateWindowRects(windows, list, excludePid = null) {
  const apps = normalizePrivateApps(list)
  if (!apps.length || !Array.isArray(windows)) return []
  const out = []
  const seen = new Set()
  for (const win of windows) {
    if (!win || !win.rect || !validWindowRect(win.rect)) continue
    if (excludePid != null && win.pid === excludePid) continue
    if (Number.isFinite(win.alpha) && win.alpha <= 0.01) continue
    const app = cleanEntry(win.app || win.processName || win.owner)
    const title = cleanEntry(win.title)
    if (!app && !title) continue
    if (!isPrivateApp(apps, app || title)) continue
    const key = [win.rect.x, win.rect.y, win.rect.width, win.rect.height].join(',')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...win.rect, app: app || title })
  }
  return out
}

function validWindowRect(rect) {
  return (
    [rect?.x, rect?.y, rect?.width, rect?.height].every(Number.isFinite) &&
    rect.width > 0 &&
    rect.height > 0
  )
}