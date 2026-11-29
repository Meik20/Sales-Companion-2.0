import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockGet = vi.fn()
const mockListUsers = vi.fn()

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => ({
      limit: () => ({
        get: mockGet
      })
    })
  },
  adminAuth: {
    listUsers: mockListUsers
  }
}))

describe('GET /api/ready', () => {
  const originalEnv = process.env

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  afterEach(() => {
    process.env = originalEnv
    vi.restoreAllMocks()
  })

  it('returns 200 when Firestore and Auth are reachable (optional deps not configured)', async () => {
    mockGet.mockResolvedValueOnce({ empty: false, docs: [] })
    mockListUsers.mockResolvedValueOnce({ users: [] })

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.status).toBe('ready')
    expect(json.services.firestore).toBe('connected')
    expect(json.services.auth).toBe('connected')
    expect(json.services.supabase).toBe('not_configured')
    expect(json.services.redis).toBe('not_configured')
  })

  it('returns 200 when all dependencies including Supabase and Redis are reachable', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-supa-key'
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-redis-token'

    mockGet.mockResolvedValueOnce({ empty: false, docs: [] })
    mockListUsers.mockResolvedValueOnce({ users: [] })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('PONG', { status: 200 }))

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.services.firestore).toBe('connected')
    expect(json.services.auth).toBe('connected')
    expect(json.services.supabase).toBe('connected')
    expect(json.services.redis).toBe('connected')
  })

  it('returns 503 with safe error code and no internal details when Firestore fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('Internal secret Firestore connection string'))
    mockListUsers.mockResolvedValueOnce({ users: [] })

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(503)
    expect(json.status).toBe('unavailable')
    expect(json.code).toBe('DEPENDENCY_UNAVAILABLE')
    expect(json.services.firestore).toBe('error')
    expect(json.services.auth).toBe('connected')
    expect(json.message).toBeUndefined()
  })

  it('returns 503 when Firebase Auth or Redis fails', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-redis-token'

    mockGet.mockResolvedValueOnce({ empty: false, docs: [] })
    mockListUsers.mockRejectedValueOnce(new Error('Auth IAM secret failure'))
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('ERR', { status: 500 }))

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(503)
    expect(json.code).toBe('DEPENDENCY_UNAVAILABLE')
    expect(json.services.auth).toBe('error')
    expect(json.services.redis).toBe('error')
    expect(json.message).toBeUndefined()
  })
})
