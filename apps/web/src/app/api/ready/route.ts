import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/ready
 *
 * Probe de disponibilité serveur (Readiness) pour le monitoring externe et les alertes.
 * Contrairement à `/api/health` (qui sert de probe réseau mobile et répond toujours 200),
 * `/api/ready` retourne HTTP 503 si les dépendances critiques (Firestore) sont indisponibles.
 */
export async function GET() {
  const start = Date.now()

  try {
    const { adminDb } = await import('@/lib/firebase-admin')
    const firestorePromise = adminDb.collection('app_config').limit(1).get()
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))
    const result = await Promise.race([firestorePromise, timeoutPromise])

    const duration = Date.now() - start

    if (result === null) {
      return NextResponse.json(
        {
          status: 'unavailable',
          timestamp: new Date().toISOString(),
          services: {
            firestore: 'timeout',
            latencyMs: duration
          }
        },
        {
          status: 503,
          headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
        }
      )
    }

    return NextResponse.json(
      {
        status: 'ready',
        timestamp: new Date().toISOString(),
        services: {
          firestore: 'connected',
          latencyMs: duration
        }
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      }
    )
  } catch (err) {
    const duration = Date.now() - start
    console.error('[api/ready] Readiness check failed:', err)
    return NextResponse.json(
      {
        status: 'error',
        code: 'DEPENDENCY_UNAVAILABLE',
        timestamp: new Date().toISOString(),
        services: {
          firestore: 'error',
          latencyMs: duration
        }
      },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      }
    )
  }
}
