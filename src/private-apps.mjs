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