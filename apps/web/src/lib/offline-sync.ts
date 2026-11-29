/**
 * offline-sync.ts
 * Gestion de la file d'attente hors-ligne (Offline Mutation Queue) pour les commerciaux terrain.
 * - Chaque mutation porte un `mutationId` unique transmis via `X-Idempotency-Key` pour empêcher tout doublon au replay.
 * - Distingue les erreurs temporaires (5xx / 429 / réseau) des erreurs permanentes (4xx).
 * - Les mutations en échec définitif sont déplacées dans une file d'échecs persistante (Dead-Letter Queue)
 *   et ne sont JAMAIS supprimées silencieusement.
 */

export interface QueuedOfflineMutation {
  id: string
  mutationId: string
  type: 'update_pipeline' | 'add_activity' | 'add_pipeline'
  endpoint: string
  method: 'POST' | 'PUT' | 'PATCH'
  payload: Record<string, unknown>
  description: string
  queuedAt: string
  retryCount: number
  lastError?: string
  lastStatus?: number
}

export interface FailedOfflineMutation extends QueuedOfflineMutation {
  failedAt: string
  reason: string
}

const STORAGE_KEY = 'SC_OFFLINE_MUTATION_QUEUE_V1'
const FAILED_STORAGE_KEY = 'SC_OFFLINE_FAILED_QUEUE_V1'
const MAX_TRANSIENT_RETRIES = 5

const PERMANENT_CLIENT_STATUSES = new Set([400, 403, 404, 409, 422])

function generateMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mut_${crypto.randomUUID()}`
  }
  return `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function saveQueue(queue: QueuedOfflineMutation[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
    window.dispatchEvent(new CustomEvent('sc-offline-queue-changed', { detail: { count: queue.length } }))
  } catch (e) {
    console.warn('[offline-sync] Queue storage failed:', e)
  }
}

function saveFailedQueue(failed: FailedOfflineMutation[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(FAILED_STORAGE_KEY, JSON.stringify(failed))
    window.dispatchEvent(new CustomEvent('sc-offline-failed-changed', { detail: { count: failed.length } }))
  } catch (e) {
    console.warn('[offline-sync] Failed queue storage failed:', e)
  }
}

/**
 * Récupère la liste des mutations en attente dans le stockage local
 */
export function getQueuedMutations(): QueuedOfflineMutation[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as QueuedOfflineMutation[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Récupère la liste des mutations en échec définitif (Dead-Letter Queue)
 */
export function getFailedMutations(): FailedOfflineMutation[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(FAILED_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as FailedOfflineMutation[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Enregistre une mutation dans la file d'attente hors-ligne avec clé d'idempotence
 */
export function enqueueOfflineMutation(
  mutation: Omit<QueuedOfflineMutation, 'id' | 'mutationId' | 'queuedAt' | 'retryCount'> & {
    mutationId?: string
  }
): QueuedOfflineMutation {
  const mutationId = mutation.mutationId || generateMutationId()
  const item: QueuedOfflineMutation = {
    ...mutation,
    id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mutationId,
    queuedAt: new Date().toISOString(),
    retryCount: 0
  }

  if (typeof window !== 'undefined') {
    const current = getQueuedMutations()
    current.push(item)
    saveQueue(current)
  }

  return item
}

/**
 * Supprime une mutation de la file après exécution réussie
 */
export function removeQueuedMutation(id: string): void {
  if (typeof window === 'undefined') return
  const current = getQueuedMutations().filter((m) => m.id !== id)
  saveQueue(current)
}

/**
 * Déplace une mutation en échec vers la Dead-Letter Queue (sans perte silencieuse)
 */
function moveMutationToFailedQueue(item: QueuedOfflineMutation, reason: string, status?: number): void {
  removeQueuedMutation(item.id)
  const failed = getFailedMutations()
  failed.push({
    ...item,
    lastStatus: status,
    lastError: reason,
    failedAt: new Date().toISOString(),
    reason
  })
  saveFailedQueue(failed)
}

/**
 * Permet de réessayer manuellement une mutation depuis la Dead-Letter Queue
 */
export function retryFailedMutation(id: string): void {
  if (typeof window === 'undefined') return
  const failed = getFailedMutations()
  const target = failed.find((f) => f.id === id)
  if (!target) return

  saveFailedQueue(failed.filter((f) => f.id !== id))
  const queue = getQueuedMutations()
  queue.push({
    id: target.id,
    mutationId: target.mutationId,
    type: target.type,
    endpoint: target.endpoint,
    method: target.method,
    payload: target.payload,
    description: target.description,
    queuedAt: target.queuedAt,
    retryCount: 0
  })
  saveQueue(queue)
}

/**
 * Ignore / acquitte manuellement une mutation en échec
 */
export function dismissFailedMutation(id: string): void {
  if (typeof window === 'undefined') return
  saveFailedQueue(getFailedMutations().filter((f) => f.id !== id))
}

/**
 * Vide intégralement la file d'attente
 */
export function clearQueuedMutations(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(STORAGE_KEY)
    window.dispatchEvent(new CustomEvent('sc-offline-queue-changed', { detail: { count: 0 } }))
  } catch (e) {
    console.warn('[clearQueuedMutations] Storage clear failed:', e)
  }
}

/**
 * Rejoue toutes les mutations en attente séquentiellement dès que le réseau est disponible.
 * Envoie `X-Idempotency-Key` pour garantir l'idempotence serveur.
 */
export async function processOfflineQueue(token?: string): Promise<{
  processed: number
  failed: number
  movedToFailed: number
  remaining: number
}> {
  const queue = getQueuedMutations()
  if (queue.length === 0) return { processed: 0, failed: 0, movedToFailed: 0, remaining: 0 }

  let processed = 0
  let failed = 0
  let movedToFailed = 0

  let authToken = token
  if (!authToken && typeof window !== 'undefined') {
    try {
      const { auth } = await import('@/services/firebase/client')
      authToken = (await auth.currentUser?.getIdToken()) || undefined
    } catch {
      // ignore
    }
  }

  for (const item of queue) {
    const mutationId = item.mutationId || item.id
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': mutationId
      }
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`
      }

      const res = await fetch(item.endpoint, {
        method: item.method,
        headers,
        body: JSON.stringify({
          ...item.payload,
          mutationId
        })
      })

      if (res.ok) {
        removeQueuedMutation(item.id)
        processed++
        continue
      }

      // 401 Non authentifié : interrompre la file pour préserver la mutation jusqu'à reconnexion
      if (res.status === 401) {
        failed++
        break
      }

      // Erreurs métier/validation permanentes (400, 403, 404, 409, 422) -> Dead-Letter Queue immédiate
      if (PERMANENT_CLIENT_STATUSES.has(res.status)) {
        const errBody = await res.json().catch(() => ({}))
        const reason =
          (errBody as { message?: string; error?: string }).message ||
          (errBody as { message?: string; error?: string }).error ||
          `HTTP ${res.status}`
        moveMutationToFailedQueue(item, reason, res.status)
        failed++
        movedToFailed++
        continue
      }

      // Erreurs temporaires (408, 429, 5xx) : incrémenter et PERSISTER retryCount
      const nextRetry = (item.retryCount || 0) + 1
      if (nextRetry > MAX_TRANSIENT_RETRIES) {
        moveMutationToFailedQueue(item, `Max retries exceeded (HTTP ${res.status})`, res.status)
        movedToFailed++
      } else {
        const updatedQueue = getQueuedMutations().map((q) =>
          q.id === item.id
            ? { ...q, retryCount: nextRetry, lastStatus: res.status, lastError: `HTTP ${res.status}` }
            : q
        )
        saveQueue(updatedQueue)
      }
      failed++
    } catch (networkErr) {
      // Toujours hors ligne ou perte de connexion intermittente : on conserve la mutation intacte
      console.warn('[processOfflineQueue] Network still unreachable for item:', item.id, networkErr)
      failed++
      break
    }
  }

  const remaining = getQueuedMutations().length
  return { processed, failed, movedToFailed, remaining }
}
