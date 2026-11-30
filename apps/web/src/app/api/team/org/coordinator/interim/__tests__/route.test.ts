import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mockVerifyIdToken = vi.fn()
const mockUsersDocs: Record<string, any> = {}
const mockOrgsDocs: Record<string, any> = {}
const mockTxUpdate = vi.fn()

function createMockSnapshot(id: string, data: any) {
  return {
    id,
    exists: data !== undefined,
    data: () => data
  }
}

vi.mock('@/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: (...args: any[]) => mockVerifyIdToken(...args)
  },
  adminDb: {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        get: async () =>
          col === 'users'
            ? createMockSnapshot(id, mockUsersDocs[id])
            : createMockSnapshot(id, mockOrgsDocs[id])
      }),
      where: (field: string, _op: string, val: any) => {
        const filters: Array<[string, any]> = [[field, val]]
        const chain: any = {
          where: (f2: string, _op2: string, v2: any) => {
            filters.push([f2, v2])
            return chain
          },
          _filters: filters
        }
        return chain
      }
    }),
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: async (refOrQuery: any) => {
          if (refOrQuery._filters) {
            const docs = Object.entries(mockUsersDocs)
              .filter(([, data]) =>
                refOrQuery._filters.every(([f, v]: [string, any]) => data?.[f] === v)
              )
              .map(([id, data]) => createMockSnapshot(id, data))
            return { docs }
          }
          return createMockSnapshot(refOrQuery.id, mockUsersDocs[refOrQuery.id])
        },
        update: (ref: any, payload: any) => {
          mockTxUpdate(ref.id, payload)
          if (mockUsersDocs[ref.id]) {
            mockUsersDocs[ref.id] = { ...mockUsersDocs[ref.id], ...payload }
          }
        }
      }
      return fn(tx)
    }
  }
}))

describe('POST /api/team/org/coordinator/interim', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(mockUsersDocs)) delete mockUsersDocs[k]
    for (const k of Object.keys(mockOrgsDocs)) delete mockOrgsDocs[k]

    mockVerifyIdToken.mockResolvedValue({ uid: 'sm-1' })
    mockOrgsDocs['ORG-1'] = { seniorManagerUid: 'sm-1' }
    mockUsersDocs['sm-1'] = {
      role: 'manager',
      orgRole: 'senior_manager',
      orgCode: 'ORG-1',
      plan: 'enterprise',
      active: true,
      subscriptionExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      segment: 'SOHO',
      zone: 'Littoral',
      displaySegment: 'SOHO (Littoral)',
      interimSegments: []
    }
    mockUsersDocs['sm-2'] = {
      role: 'manager',
      orgRole: 'senior_manager',
      orgCode: 'ORG-1',
      name: 'Test Coord Ouest',
      segment: 'SOHO',
      zone: 'Ouest',
      displaySegment: 'SOHO (Ouest)',
      interimSegments: [
        {
          segment: 'SOHO',
          zone: 'Centre',
          displaySegment: 'SOHO (Centre)'
        }
      ]
    }
  })

  it('rejette (409) l’affectation d’un intérim sur une zone déjà assurée en intérim par un autre Coordinateur', async () => {
    const { POST } = await import('../route')
    const req = new NextRequest('http://localhost/api/team/org/coordinator/interim', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        coordinatorUid: 'sm-1',
        action: 'assign',
        segment: 'SOHO',
        zone: 'Centre'
      })
    })

    const res = await POST(req)
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.message).toMatch(/déjà couverte en intérim/i)
    expect(mockTxUpdate).not.toHaveBeenCalled()
  })

  it('autorise (200) l’affectation d’un intérim sur une zone réellement vacante', async () => {
    const { POST } = await import('../route')
    const req = new NextRequest('http://localhost/api/team/org/coordinator/interim', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        coordinatorUid: 'sm-1',
        action: 'assign',
        segment: 'PME',
        zone: 'Nord'
      })
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(mockTxUpdate).toHaveBeenCalledTimes(1)
  })
})
