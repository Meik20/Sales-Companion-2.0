import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

describe('proxy sliding-window rate limiter & Redis fallback telemetry', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.resetModules()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.restoreAllMocks()
  })

  it('uses Upstash Redis ZSET sliding-window pipeline and blocks when ZCARD exceeds limit', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.example.com'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ result: 0 }, { result: 1 }, { result: 31 }, { result: 1 }]),
          { status: 200 }
        )
      )

    const { proxy } = await import('@/proxy')
    const req = new NextRequest('https://app.example.com/api/search/companies', {
      headers: { 'user-agent': 'Mozilla/5.0', 'x-real-ip': '10.0.0.42' }
    })

    const res = await proxy(req)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const init = fetchSpy.mock.calls[0]?.[1]
    const commands = JSON.parse(String(init?.body))
    expect(commands[0][0]).toBe('ZREMRANGEBYSCORE')
    expect(commands[1][0]).toBe('ZADD')
    expect(commands[2][0]).toBe('ZCARD')
    expect(commands[3][0]).toBe('PEXPIRE')
    expect(res.status).toBe(429)
  })

  it('applies stricter fallback limit and emits structured degradation telemetry when Redis is unreachable', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.example.com'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Redis ECONNREFUSED'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })

    const { proxy } = await import('@/proxy')

    // /api/search/companies has SEARCH_RATE_LIMIT = 30 -> sensitive fallback = 10
    let lastStatus = 200
    for (let i = 0; i < 11; i++) {
      const req = new NextRequest('https://app.example.com/api/search/companies', {
        headers: { 'user-agent': 'Mozilla/5.0', 'x-real-ip': '10.0.0.99' }
      })
      const res = await proxy(req)
      lastStatus = res.status
    }
    expect(lastStatus).toBe(429)
    expect(warnSpy).toHaveBeenCalled()
    const parsed = JSON.parse(String(warnSpy.mock.calls[0]?.[0]))
    expect(parsed.event).toBe('ratelimit_redis_fallback')
    expect(parsed.sensitive).toBe(true)
    expect(parsed.fallbackCount).toBe(1)
  })

  it('never rate-limits /api/health or /api/ready probes', async () => {
    const { proxy } = await import('@/proxy')

    for (const path of ['/api/health', '/api/ready']) {
      const req = new NextRequest(`https://app.example.com${path}`, {
        headers: { 'user-agent': 'UptimeRobot/2.0', 'x-real-ip': '10.0.0.99' }
      })
      const res = await proxy(req)
      expect(res.status).toBe(200)
    }
  })
})
