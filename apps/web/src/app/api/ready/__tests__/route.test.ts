import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGet = vi.fn()

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => ({
      limit: () => ({
        get: mockGet
      })
    })
  }
}))

describe('GET /api/ready', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 200 when Firestore is reachable', async () => {
    mockGet.mockResolvedValueOnce({ empty: false, docs: [] })

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.status).toBe('ready')
    expect(json.services.firestore).toBe('connected')
  })

  it('returns 503 with safe error code and no internal details when Firestore fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('Internal secret Firestore connection string'))

    const { GET } = await import('../route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(503)
    expect(json.status).toBe('error')
    expect(json.code).toBe('DEPENDENCY_UNAVAILABLE')
    expect(json.services.firestore).toBe('error')
    expect(json.message).toBeUndefined()
  })
})
