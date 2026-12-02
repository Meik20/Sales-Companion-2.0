import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../route'

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
  checkRateLimitByUser: vi.fn().mockResolvedValue({ success: true }),
  userPlan: 'pro',
  groqAdminKey: 'gsk_test_key'
}))

vi.mock('@/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: mocks.verifyIdToken
  },
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId: string) => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () =>
            colName === 'users'
              ? { plan: mocks.userPlan }
              : colName === 'config' && docId === 'admin'
                ? { groq_api_key: mocks.groqAdminKey }
                : {}
        })
      }))
    }))
  }
}))

vi.mock('@/lib/rate-limit', () => ({
  getClientIp: vi.fn(() => '127.0.0.1'),
  checkRateLimit: mocks.checkRateLimit,
  checkRateLimitByUser: mocks.checkRateLimitByUser
}))

describe('POST /api/ai/transcribe', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.userPlan = 'pro'
    mocks.groqAdminKey = 'gsk_test_key'
    mocks.verifyIdToken.mockResolvedValue({ uid: 'user-123' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rejects unauthenticated requests with 401', async () => {
    const req = new NextRequest('http://localhost/api/ai/transcribe', { method: 'POST' })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('rejects free plan users with 403', async () => {
    mocks.userPlan = 'free'
    const form = new FormData()
    form.append('audio', new Blob(['audio-bytes'], { type: 'audio/webm' }), 'voice.webm')

    const req = new NextRequest('http://localhost/api/ai/transcribe', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    })
    vi.spyOn(req, 'formData').mockResolvedValue(form)

    const res = await POST(req)
    expect(res.status).toBe(403)
  })

  it('returns 400 when audio file is missing', async () => {
    const form = new FormData()
    form.append('lang', 'fr')

    const req = new NextRequest('http://localhost/api/ai/transcribe', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    })
    vi.spyOn(req, 'formData').mockResolvedValue(form)

    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('transcribes audio successfully via Groq Whisper fallback', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: 'Trouve 3 pharmacies à Douala' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const form = new FormData()
    form.append('audio', new Blob(['fake-audio-content'], { type: 'audio/webm' }), 'voice.webm')
    form.append('lang', 'fr')

    const req = new NextRequest('http://localhost/api/ai/transcribe', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' }
    })
    vi.spyOn(req, 'formData').mockResolvedValue(form)

    const res = await POST(req)
    const json = (await res.json()) as { text?: string }

    expect(res.status).toBe(200)
    expect(json.text).toBe('Trouve 3 pharmacies à Douala')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.groq.com/openai/v1/audio/transcriptions',
      expect.objectContaining({ method: 'POST' })
    )
  })
})
