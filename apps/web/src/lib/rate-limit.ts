import { NextRequest } from 'next/server'
import { logger } from '@/lib/logger'

interface RateLimitStore {
  timestamps: number[]
}

// Memory fallback store for local development if Upstash is not configured
const memoryStore = new Map<string, RateLimitStore>()

// Helper to get client IP safely and prevent header spoofing
export function getClientIp(request: NextRequest): string {
  // Priorité 1 : en-tête injecté par Vercel (non contrôlable par le client)
  // x-vercel-forwarded-for est valorisé par l'infrastructure Vercel, pas par le navigateur
  const vercelIp = request.headers.get('x-vercel-forwarded-for')
  if (vercelIp && vercelIp.trim()) {
    // Prendre la première IP (côté client originel dans la chaîne Vercel)
    const first = vercelIp.split(',')[0]?.trim()
    if (first) return first
  }

  // Priorité 2 : x-forwarded-for — dernier proxy de confiance (injecté par Cloudflare/reverse-proxy)
  // On prend la dernière IP de la chaîne (ajoutée par le proxy le plus proche du serveur)
  const xff = request.headers.get('x-forwarded-for')
  if (xff) {
    const parts = xff
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    // La dernière entrée est ajoutée par le premier proxy de confiance (Vercel edge)
    if (parts.length > 0) {
      return parts[parts.length - 1] ?? '127.0.0.1'
    }
  }

  // Fallback : en-têtes plateforme (cf-connecting-ip = Cloudflare, x-real-ip = Nginx)
  // Ces en-têtes sont fiables UNIQUEMENT si le WAF/CDN amont les injecte et les protège
  const cfIp = request.headers.get('cf-connecting-ip')
  if (cfIp && cfIp.trim()) return cfIp.trim()

  const realIp = request.headers.get('x-real-ip')
  if (realIp && realIp.trim()) return realIp.trim()

  return '127.0.0.1'
}

interface RateLimitOptions {
  limit: number
  windowMs: number
  scope?: string
}

interface RateLimitResult {
  success: boolean
  limit: number
  remaining: number
  reset: Date
}

// In-memory sliding window implementation for fallback
function checkMemoryRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const now = Date.now()
  const windowStart = now - options.windowMs

  let record = memoryStore.get(key)
  if (!record) {
    record = { timestamps: [] }
    memoryStore.set(key, record)
  }

  // Filter out expired timestamps
  record.timestamps = record.timestamps.filter((ts) => ts > windowStart)

  const currentCount = record.timestamps.length

  if (currentCount >= options.limit) {
    const oldestTimestamp = record.timestamps[0] || now
    const resetTime = oldestTimestamp + options.windowMs
    return {
      success: false,
      limit: options.limit,
      remaining: 0,
      reset: new Date(resetTime)
    }
  }

  record.timestamps.push(now)
  const remaining = options.limit - record.timestamps.length

  return {
    success: true,
    limit: options.limit,
    remaining,
    reset: new Date(now + options.windowMs)
  }
}

// Upstash Redis pipeline rate limiting
async function checkRedisRateLimit(
  key: string,
  options: RateLimitOptions
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN

  if (!url || !token) {
    return null
  }

  const now = Date.now()
  const windowStart = now - options.windowMs
  const expireSec = Math.ceil(options.windowMs / 1000)
  const member = `${now}:${Math.random().toString(36).slice(2, 10)}`

  try {
    const response = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([
        ['ZREMRANGEBYSCORE', key, 0, windowStart],
        ['ZADD', key, now, member],
        ['ZCARD', key],
        ['EXPIRE', key, expireSec]
      ]),
      // Short timeout to avoid blocking requests if Upstash is slow/down
      signal: AbortSignal.timeout(3000)
    })

    if (!response.ok) {
      console.warn(`[RateLimit] Upstash Redis returned status ${response.status}`)
      return null
    }

    const results = await response.json()
    // Pipeline responses look like: [ { result: 0 }, { result: 1 }, { result: 5 }, { result: 1 } ]
    const zcardResult = results[2]
    if (!zcardResult || typeof zcardResult.result !== 'number') {
      console.warn('[RateLimit] Upstash pipeline output format invalid:', results)
      return null
    }

    const currentCount = zcardResult.result

    if (currentCount > options.limit) {
      // Remove the rejected entry so blocked retries do not extend the lockout window
      void fetch(`${url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([['ZREM', key, member]]),
        signal: AbortSignal.timeout(1500)
      }).catch(() => {})

      return {
        success: false,
        limit: options.limit,
        remaining: 0,
        reset: new Date(now + options.windowMs)
      }
    }

    return {
      success: true,
      limit: options.limit,
      remaining: options.limit - currentCount,
      reset: new Date(now + options.windowMs)
    }
  } catch (error) {
    console.error('[RateLimit] Redis call failed, falling back to memory:', error)
    return null
  }
}

/**
 * Checks the rate limit for a specific IP.
 */
export async function checkRateLimit(
  ip: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const key = options.scope ? `ratelimit:${options.scope}:ip:${ip}` : `ratelimit:ip:${ip}`

  const redisResult = await checkRedisRateLimit(key, options)
  if (redisResult !== null) {
    return redisResult
  }

  // Fallback en mémoire avec télémétrie structurée et durcissement en production
  const isProd = process.env.NODE_ENV === 'production'
  logger.warn('ratelimit_redis_fallback', {
    scope: 'ip',
    env: process.env.NODE_ENV || 'development'
  })
  const fallbackOptions = isProd
    ? { ...options, limit: Math.max(3, Math.floor(options.limit / 3)) }
    : options
  return checkMemoryRateLimit(key, fallbackOptions)
}

/**
 * Checks the rate limit for a specific User ID.
 */
export async function checkRateLimitByUser(
  userId: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const key = options.scope ? `ratelimit:${options.scope}:user:${userId}` : `ratelimit:user:${userId}`

  const redisResult = await checkRedisRateLimit(key, options)
  if (redisResult !== null) {
    return redisResult
  }

  // Fallback en mémoire avec télémétrie structurée et durcissement en production
  const isProd = process.env.NODE_ENV === 'production'
  logger.warn('ratelimit_redis_fallback', {
    scope: 'user',
    env: process.env.NODE_ENV || 'development'
  })
  const fallbackOptions = isProd
    ? { ...options, limit: Math.max(3, Math.floor(options.limit / 3)) }
    : options
  return checkMemoryRateLimit(key, fallbackOptions)
}
