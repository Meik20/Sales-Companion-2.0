import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

describe('proxy rate limiter & Redis fallback', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.resetModules()
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
    vi.restoreAllMocks()
  })

  it('uses Upstash Redis pipeline when configured and blocks when limit exceeded', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.example.com'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 31 }]), { status: 200 })
      )

    const { proxy } = await import('@/proxy')
    const req = new NextRequest('https://app.example.com/api/search/companies', {
      headers: { 'user-agent': 'Mozilla/5.0', 'x-real-ip': '10.0.0.42' }
    })

    const res = await proxy(req)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(res.status).toBe(429)
  })

  it('applies stricter fallback limit on sensitive endpoints when Redis is unreachable', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.example.com'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token'

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Redis ECONNREFUSED'))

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
