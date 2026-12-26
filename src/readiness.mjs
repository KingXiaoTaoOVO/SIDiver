// Sanitized readiness report, inspired by Freefall's readiness.json and
// ThinkFlowLab/openSkydive's doctor --json. Never contains keys, endpoints or user text.

export const READINESS_SCHEMA = 1

export function buildReadiness(report, now = Date.now()) {
  const checks = (Array.isArray(report?.checks) ? report.checks : []).map((item) => ({
    id: String(item?.id ?? ''),
    label: String(item?.label ?? ''),
    status: ['ok', 'warn', 'missing'].includes(item?.status) ? item.status : 'warn',
    fix: item?.fix ? String(item.fix) : '',
  }))
  const problems = checks
    .filter((item) => item.status !== 'ok')
    .map((item) => ({ id: item.id, label: item.label, status: item.status, fix: item.fix }))
  return {
    schema: READINESS_SCHEMA,
    updatedAt: new Date(now).toISOString(),
    platform: String(report?.platform ?? ''),
    ready: Boolean(report?.ok) && problems.length === 0,
    problems,
    checks,
  }
}