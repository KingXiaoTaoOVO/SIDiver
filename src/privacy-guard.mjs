// Freefall-inspired privacy helpers: redact credentials before anything is
// persisted to local memory or exported. Pure ESM so UI, tests and main share it.

const SECRET_PATTERNS = [
  /\b(?:sk-[A-Za-z0-9_-]{8,}|sk-ant-[A-Za-z0-9_-]{8,}|sk-or-v1-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|nvapi-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{12,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16})\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi,
  /\b(?:password|passwd|passcode|passphrase|api[\s_-]?key|access[\s_-]?token|refresh[\s_-]?token|auth[\s_-]?token|session[\s_-]?token|client[\s_-]?secret|private[\s_-]?key|secret|token|cookie|authorization|otp|2fa|mfa)\s*[:=：]\s*[^\s,;'"`]{2,}/gi,
  /\b(?:password|passwd|passcode|passphrase)\s+(?:is|was)\s+[^\s,;'"`]{2,}/gi,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{1,4}\b/g,
  /(?:密码|验证码|动态码|支付密码|银行卡号?|卡号|身份证号?|密钥|口令)\s*(?:是|为|:|：)\s*[^\s，,;；。]{2,}/g,
]

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g
const PHONE_RE = /(?<!\d)(?:\+?86[-\s]?)?1[3-9]\d{9}(?!\d)/g
const SENSITIVE_HINT_RE = /密码|口令|验证码|密钥|私钥|银行卡|信用卡|身份证|password|passcode|api[\s_-]?key|token|secret|cvv|credit\s+card/i

export function redactSecrets(text) {
  if (typeof text !== 'string' || !text) return ''
  let out = String(text)
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[redacted]')
  out = out.replace(EMAIL_RE, '[email]').replace(PHONE_RE, '[phone]')
  return out.replace(/\s+/g, ' ').trim()
}

export function hasSensitiveHint(text) {
  return typeof text === 'string' && SENSITIVE_HINT_RE.test(text)
}

// Keep memory entries short, single-line and scrub credentials/PII. Returns ''
// when nothing useful and safe remains; callers drop empty results.
export function safeMemoryText(value, maxLen = 280) {
  if (typeof value !== 'string') return ''
  let text = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  text = redactSecrets(text)
  if (!text || text === '[redacted]') return ''
  return text.length > maxLen ? text.slice(0, maxLen - 1).trimEnd() + '…' : text
}

// Action descriptions from src/actions.mjs include typed text for `type`
// actions. Freefall's no-record-typed-input rule means we replace it with a
// placeholder before saving; paste shortcuts are likewise opaque.
export function safeMemoryAction(description) {
  const raw = String(description ?? '').trim()
  if (!raw) return ''
  if (/^(?:输入|type)(?:\s|$)/i.test(raw) || /\btype\s+["“]/i.test(raw)) return 'type [hidden]'
  if (/^(?:按下\s+)?(?:primary|ctrl|cmd|meta)\+(?:v|shift\+v)\b/i.test(raw) || /\bpaste\b/i.test(raw)) {
    return 'paste [hidden]'
  }
  return safeMemoryText(raw, 120)
}