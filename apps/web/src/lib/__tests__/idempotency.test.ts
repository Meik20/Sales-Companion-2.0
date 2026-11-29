import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { executeWithIdempotency, extractIdempotencyKey } from '../idempotency'

function createMockDb(initialStore: Record<string, Record<string, unknown>> = {}) {
  const store = { ...initialStore }

  const makeRef = (docId: string) => ({
    get: async () => ({
      exists: docId in store,
      data: () => store[docId]
    }),
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      store[docId] = opts?.merge ? { ...(store[docId] ?? {}), ...data } : { ...data }
    },
    delete: async () => {
      delete store[docId]
    }
  })

  const runTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      get: async (ref: ReturnType<typeof makeRef>) => ref.get(),
      set: (ref: ReturnType<typeof makeRef>, data: Record<string, unknown>) => {
        void ref.set(data)
      }
    }
    return fn(tx)
  })

  const db = {
    collection: () => ({
      doc: (id: string) => makeRef(id)
    }),
    runTransaction
  }

  return { db: db as unknown as Parameters<typeof executeWithIdempotency>[0], store, runTransaction }
}

describe('idempotency.ts', () => {
  it('extrait uniquement les clés X-Idempotency-Key valides', () => {
    const validReq = new NextRequest('http://localhost/api/test', {
      headers: { 'X-Idempotency-Key': 'mut_abc12345' }
    })
    const invalidReq = new NextRequest('http://localhost/api/test', {
      headers: { 'X-Idempotency-Key': 'bad key with spaces!' }
    })
    const emptyReq = new NextRequest('http://localhost/api/test')

    expect(extractIdempotencyKey(validReq)).toBe('mut_abc12345')
    expect(extractIdempotencyKey(invalidReq)).toBeNull()
    expect(extractIdempotencyKey(emptyReq)).toBeNull()
  })

  it('exécute directement le handler sans transaction si X-Idempotency-Key est absent', async () => {
    const { db, runTransaction } = createMockDb()
    const req = new NextRequest('http://localhost/api/pipeline/add', { method: 'POST' })
    const handler = vi.fn().mockResolvedValue({ statusCode: 200, body: { id: 'p1' } })

    const res = await executeWithIdempotency(db, req, 'user-1', 'pipeline_add', handler)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: 'p1' })
    expect(handler).toHaveBeenCalledTimes(1)
    expect(runTransaction).not.toHaveBeenCalled()
  })

  it('déduplique un replay avec la même clé X-Idempotency-Key sans ré-exécuter le handler', async () => {
    const { db } = createMockDb()
    const handler = vi.fn().mockResolvedValue({ statusCode: 200, body: { success: true, id: 'p42' } })

    const req1 = new NextRequest('http://localhost/api/pipeline/add', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': 'mut_replay_001' }
    })
    const res1 = await executeWithIdempotency(db, req1, 'user-1', 'pipeline_add', handler)
    expect(res1.status).toBe(200)
    expect(await res1.json()).toEqual({ success: true, id: 'p42' })

    const req2 = new NextRequest('http://localhost/api/pipeline/add', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': 'mut_replay_001' }
    })
    const res2 = await executeWithIdempotency(db, req2, 'user-1', 'pipeline_add', handler)
    expect(res2.status).toBe(200)
    expect(await res2.json()).toEqual({ success: true, id: 'p42', idempotentReplay: true })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('retourne 409 Conflict si une requête identique est déjà in_progress', async () => {
    const { db } = createMockDb({
      'user-1__pipeline_add__mut_busy_001': { status: 'in_progress' }
    })
    const handler = vi.fn()
    const req = new NextRequest('http://localhost/api/pipeline/add', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': 'mut_busy_001' }
    })

    const res = await executeWithIdempotency(db, req, 'user-1', 'pipeline_add', handler)
    expect(res.status).toBe(409)
    expect(handler).not.toHaveBeenCalled()
  })

  it('libère le verrou si le handler lève une exception afin de permettre un retry', async () => {
    const { db, store } = createMockDb()
    const failingHandler = vi.fn().mockRejectedValueOnce(new Error('Firestore down'))
    const req1 = new NextRequest('http://localhost/api/pipeline/add', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': 'mut_retry_001' }
    })

    await expect(
      executeWithIdempotency(db, req1, 'user-1', 'pipeline_add', failingHandler)
    ).rejects.toThrow('Firestore down')
    expect(store['user-1__pipeline_add__mut_retry_001']).toBeUndefined()

    const okHandler = vi.fn().mockResolvedValue({ statusCode: 200, body: { id: 'ok' } })
    const req2 = new NextRequest('http://localhost/api/pipeline/add', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': 'mut_retry_001' }
    })
    const res2 = await executeWithIdempotency(db, req2, 'user-1', 'pipeline_add', okHandler)
    expect(res2.status).toBe(200)
  })
})
