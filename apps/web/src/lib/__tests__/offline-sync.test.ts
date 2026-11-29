// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getQueuedMutations,
  getFailedMutations,
  enqueueOfflineMutation,
  removeQueuedMutation,
  clearQueuedMutations,
  retryFailedMutation,
  dismissFailedMutation,
  processOfflineQueue
} from '../offline-sync'

describe('Offline Mutation Queue (offline-sync.ts)', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('retourne une liste vide initialement', () => {
    expect(getQueuedMutations()).toEqual([])
    expect(getFailedMutations()).toEqual([])
  })

  it('ajoute une mutation avec mutationId unique dans la file d’attente locale', () => {
    const item = enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: { type: 'call', summary: 'Appel prospect' },
      description: 'Appel prospect'
    })

    expect(item.id).toBeDefined()
    expect(item.mutationId).toMatch(/^mut_/)
    expect(item.retryCount).toBe(0)
    expect(item.queuedAt).toBeDefined()

    const queue = getQueuedMutations()
    expect(queue).toHaveLength(1)
    expect(queue[0]?.mutationId).toBe(item.mutationId)
  })

  it('supprime une mutation par son ID', () => {
    const item1 = enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: { type: 'call', summary: 'Appel 1' },
      description: 'Appel 1'
    })
    const item2 = enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-2/activities',
      method: 'POST',
      payload: { type: 'visit', summary: 'Visite 2' },
      description: 'Visite 2'
    })

    expect(getQueuedMutations()).toHaveLength(2)
    removeQueuedMutation(item1.id)
    const remaining = getQueuedMutations()
    expect(remaining).toHaveLength(1)
    expect(remaining[0]?.id).toBe(item2.id)
  })

  it('vide intégralement la file d’attente', () => {
    enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: {},
      description: 'Test'
    })
    clearQueuedMutations()
    expect(getQueuedMutations()).toHaveLength(0)
  })

  it('rejoue les mutations avec X-Idempotency-Key lors du retour en ligne', async () => {
    const item = enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: { summary: 'Synchronisé' },
      description: 'Action offline'
    })

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true })
    })
    global.fetch = mockFetch

    const result = await processOfflineQueue('fake-token')
    expect(result.processed).toBe(1)
    expect(result.failed).toBe(0)
    expect(result.remaining).toBe(0)
    expect(getQueuedMutations()).toHaveLength(0)

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit]
    const headers = init.headers as Record<string, string>
    expect(headers['X-Idempotency-Key']).toBe(item.mutationId)
  })

  it('déplace une erreur permanente (400) vers la Dead-Letter Queue sans perte silencieuse et permet le replay', async () => {
    const item = enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: { summary: '' },
      description: 'Activité invalide'
    })

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'Données invalides' })
    })

    const result = await processOfflineQueue('fake-token')
    expect(result.processed).toBe(0)
    expect(result.movedToFailed).toBe(1)
    expect(result.remaining).toBe(0)

    const failedQueue = getFailedMutations()
    expect(failedQueue).toHaveLength(1)
    expect(failedQueue[0]?.mutationId).toBe(item.mutationId)
    expect(failedQueue[0]?.reason).toBe('Données invalides')

    // Re-queue manually and verify
    retryFailedMutation(item.id)
    expect(getFailedMutations()).toHaveLength(0)
    expect(getQueuedMutations()).toHaveLength(1)

    // Dismiss directly
    dismissFailedMutation(item.id)
    expect(getFailedMutations()).toHaveLength(0)
  })

  it('persiste retryCount sur erreur temporaire (503) et préserve les données sur 401', async () => {
    enqueueOfflineMutation({
      type: 'add_activity',
      endpoint: '/api/pipeline/deal-1/activities',
      method: 'POST',
      payload: { summary: 'Test 503' },
      description: 'Erreur 503'
    })

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({})
    })

    await processOfflineQueue('fake-token')
    const after503 = getQueuedMutations()
    expect(after503).toHaveLength(1)
    expect(after503[0]?.retryCount).toBe(1)
    expect(after503[0]?.lastStatus).toBe(503)

    // 401 stops queue without moving to failed
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({})
    })
    await processOfflineQueue('expired-token')
    expect(getQueuedMutations()).toHaveLength(1)
    expect(getFailedMutations()).toHaveLength(0)
  })
})
