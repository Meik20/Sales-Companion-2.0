import { NextRequest, NextResponse } from 'next/server'
import type { Firestore } from 'firebase-admin/firestore'

const IDEMPOTENCY_COLLECTION = 'idempotency_keys'
const KEY_PATTERN = /^[a-zA-Z0-9_:-]{6,128}$/

export interface IdempotentResult {
  statusCode: number
  body: Record<string, unknown>
}

/**
 * Extrait et valide la clé d'idempotence depuis l'en-tête `X-Idempotency-Key`.
 * Retourne `null` si absente ou invalide.
 */
export function extractIdempotencyKey(request: NextRequest): string | null {
  const raw = request.headers.get('x-idempotency-key')?.trim()
  if (!raw || !KEY_PATTERN.test(raw)) return null
  return raw
}

/**
 * Exécute une mutation de manière idempotente via une transaction Firestore
 * lorsque l'en-tête `X-Idempotency-Key` est fourni.
 *
 * - Si la clé n'est pas fournie : exécute directement `handler()`.
 * - Si la clé a déjà abouti (`completed`) : rejoue la réponse enregistrée sans ré-exécuter `handler()`.
 * - Si la clé est en cours d'exécution (`in_progress`) : retourne `409 Conflict`.
 * - En cas d'erreur serveur (5xx ou exception) : libère le verrou pour permettre un retry légitime.
 */
export async function executeWithIdempotency(
  adminDb: Firestore,
  request: NextRequest,
  userId: string,
  routeScope: string,
  handler: () => Promise<IdempotentResult>
): Promise<NextResponse> {
  const key = extractIdempotencyKey(request)
  if (!key) {
    const result = await handler()
    return NextResponse.json(result.body, { status: result.statusCode })
  }

  const safeScope = routeScope.replace(/[^a-zA-Z0-9_-]/g, '_')
  const docId = `${userId}__${safeScope}__${key}`
  const ref = adminDb.collection(IDEMPOTENCY_COLLECTION).doc(docId)

  const claim = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists) {
      const data = snap.data() as {
        status?: string
        statusCode?: number
        responseBody?: Record<string, unknown>
      }
      if (data.status === 'completed' && data.responseBody) {
        return {
          state: 'replay' as const,
          statusCode: data.statusCode ?? 200,
          body: data.responseBody
        }
      }
      if (data.status === 'in_progress') {
        return { state: 'in_progress' as const }
      }
    }

    tx.set(ref, {
      status: 'in_progress',
      userId,
      routeScope: safeScope,
      key,
      createdAt: new Date().toISOString()
    })

    return { state: 'claimed' as const }
  })

  if (claim.state === 'replay') {
    return NextResponse.json(
      { ...claim.body, idempotentReplay: true },
      { status: claim.statusCode }
    )
  }

  if (claim.state === 'in_progress') {
    return NextResponse.json(
      {
        error: 'idempotency_in_progress',
        message: 'Une requête identique est déjà en cours de traitement.'
      },
      { status: 409 }
    )
  }

  try {
    const result = await handler()

    if (result.statusCode >= 500) {
      await ref.delete().catch(() => undefined)
    } else {
      await ref.set(
        {
          status: 'completed',
          statusCode: result.statusCode,
          responseBody: result.body,
          completedAt: new Date().toISOString()
        },
        { merge: true }
      )
    }

    return NextResponse.json(result.body, { status: result.statusCode })
  } catch (error) {
    await ref.delete().catch(() => undefined)
    throw error
  }
}
