import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { logger, sanitizeMeta } from '../logger'
import { parseJsonBody } from '../api-validation'
import { getClientIp, checkRateLimit, checkRateLimitByUser } from '../rate-limit'

describe('Security & Resilience Controls', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.restoreAllMocks()
  })

  it('masks all PII and secret fields recursively in structured logs', () => {
    const masked = sanitizeMeta({
      email: 'alice.mbappe@company.cm',
      phone: '+237699112233',
      token: 'eyJhbGciOiJIUzI1NiJ9.secret',
      password: 'MySecretPassword123',
      authorization: 'Bearer abc',
      nested: {
        secret: 'campay-key',
        safeField: 'visible-value'
      },
      items: [{ email: 'bob@org.sn', companyName: 'Acme' }]
    })

    expect(masked.email).toBe('al***@company.cm')
    expect(masked.phone).toBe('***2233')
    expect(masked.token).toBe('[REDACTED]')
    expect(masked.password).toBe('[REDACTED]')
    expect(masked.authorization).toBe('[REDACTED]')
    expect((masked.nested as Record<string, unknown>).secret).toBe('[REDACTED]')
    expect((masked.nested as Record<string, unknown>).safeField).toBe('visible-value')
    expect(((masked.items as Array<Record<string, unknown>>)[0])?.email).toBe('bo***@org.sn')

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    logger.warn('test_security_event', { email: 'test@example.com' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
    const logged = JSON.parse(String(warnSpy.mock.calls[0]?.[0]))
    expect(logged.level).toBe('warn')
    expect(logged.event).toBe('test_security_event')
    expect(logged.email).toBe('te***@example.com')
  })

  it('rejects malformed JSON and invalid Zod payloads uniformly with 400', async () => {
    const schema = z.object({
      name: z.string().min(2),
      amount: z.number().finite().min(0)
    })

    const badJsonReq = new NextRequest('https://app.example.com/api/test', {
      method: 'POST',
      body: '{invalid-json'
    })
    const res1 = await parseJsonBody(badJsonReq, schema)
    expect(res1.ok).toBe(false)
    if (!res1.ok) {
      expect(res1.response.status).toBe(400)
    }

    const badFieldsReq = new NextRequest('https://app.example.com/api/test', {
      method: 'POST',
      body: JSON.stringify({ name: 'A', amount: -50 })
    })
    const res2 = await parseJsonBody(badFieldsReq, schema)
    expect(res2.ok).toBe(false)
    if (!res2.ok) {
      expect(res2.response.status).toBe(400)
      const body = await res2.response.json()
      expect(body.details).toBeDefined()
    }
  })

  it('prioritizes platform-injected x-vercel-forwarded-for over client-spoofable headers', () => {
    const req = new NextRequest('https://app.example.com/api/auth/google', {
      headers: {
        'x-real-ip': '1.2.3.4',
        'cf-connecting-ip': '5.6.7.8',
        'x-vercel-forwarded-for': '41.202.219.10, 10.0.0.1'
      }
    })
    expect(getClientIp(req)).toBe('41.202.219.10')
  })

  it('degrades safely with stricter fallback and telemetry when Redis is unreachable in production', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'production',
      UPSTASH_REDIS_REST_URL: 'https://mock-upstash.example.com',
      UPSTASH_REDIS_REST_TOKEN: 'mock-token'
    }

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Redis timeout'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})

    // Limit 9 in prod -> fallback limit becomes max(3, floor(9/3)) = 3
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`
    const r1 = await checkRateLimit(ip, { limit: 9, windowMs: 60_000 })
    const r2 = await checkRateLimit(ip, { limit: 9, windowMs: 60_000 })
    const r3 = await checkRateLimit(ip, { limit: 9, windowMs: 60_000 })
    const r4 = await checkRateLimit(ip, { limit: 9, windowMs: 60_000 })

    expect(r1.success).toBe(true)
    expect(r2.success).toBe(true)
    expect(r3.success).toBe(true)
    expect(r4.success).toBe(false)
    expect(warnSpy).toHaveBeenCalled()
  })

  it('isolates rate-limit counters across distinct route scopes for the same IP and user', async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`
    const uid = `user-scope-${Math.random().toString(36).slice(2, 10)}`

    // Saturate ai-transcribe scope for both IP and user
    for (let i = 0; i < 4; i += 1) {
      await checkRateLimit(ip, { limit: 10, windowMs: 60_000, scope: 'ai-transcribe' })
      await checkRateLimitByUser(uid, { limit: 10, windowMs: 60_000, scope: 'ai-transcribe' })
    }

    // ai-chat scope for the same IP and user must remain untouched
    const chatIpRes = await checkRateLimit(ip, { limit: 3, windowMs: 60_000, scope: 'ai-chat' })
    const chatUserRes = await checkRateLimitByUser(uid, {
      limit: 3,
      windowMs: 60_000,
      scope: 'ai-chat'
    })

    expect(chatIpRes.success).toBe(true)
    expect(chatUserRes.success).toBe(true)
  })
})
