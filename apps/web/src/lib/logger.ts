/**
 * logger.ts
 * Logger structuré centralisé pour les routes API et services serveur.
 * - Émet du JSON structuré avec niveau, événement et timestamp.
 * - Masque automatiquement les champs sensibles / PII (email, téléphone, tokens, secrets).
 */

export type LogLevel = 'info' | 'warn' | 'error'

const SENSITIVE_KEYS = new Set([
  'email',
  'phone',
  'telephone',
  'token',
  'idtoken',
  'authorization',
  'secret',
  'password',
  'apikey',
  'api_key',
  'signature'
])

function maskEmail(value: string): string {
  const [local, domain] = value.split('@')
  if (!local || !domain) return '***'
  const visible = local.slice(0, 2)
  return `${visible}***@${domain}`
}

function maskValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined) return value
  const lowerKey = key.toLowerCase()

  if (SENSITIVE_KEYS.has(lowerKey)) {
    if (typeof value === 'string') {
      if (lowerKey === 'email' && value.includes('@')) {
        return maskEmail(value)
      }
      if (lowerKey === 'phone' || lowerKey === 'telephone') {
        return value.length > 4 ? `***${value.slice(-4)}` : '***'
      }
      return '[REDACTED]'
    }
    return '[REDACTED]'
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === 'object' && item !== null ? sanitizeMeta(item as Record<string, unknown>) : item
    )
  }

  if (typeof value === 'object') {
    return sanitizeMeta(value as Record<string, unknown>)
  }

  return value
}

export function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(meta)) {
    out[k] = maskValue(k, v)
  }
  return out
}

function emit(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const payload = JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...sanitizeMeta(meta)
  })
  if (level === 'error') {
    console.error(payload)
  } else if (level === 'warn') {
    console.warn(payload)
  } else {
    console.log(payload)
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emit('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emit('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emit('error', event, meta)
}
