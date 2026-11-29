import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type ProbeState = 'connected' | 'timeout' | 'error' | 'not_configured'

const PROBE_TIMEOUT_MS = 3000

async function probeWithTimeout(fn: () => Promise<boolean>): Promise<ProbeState> {
  try {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), PROBE_TIMEOUT_MS)
    })
    const result = await Promise.race([
      fn().then((ok) => (ok ? ('connected' as const) : ('error' as const))),
      timeoutPromise
    ])
    if (timer) clearTimeout(timer)
    return result
  } catch (err) {
    console.error('[api/ready] Dependency probe failed:', err)
    return 'error'
  }
}

/**
 * GET /api/ready
 *
 * Probe de disponibilité serveur (Readiness) pour le monitoring externe et les alertes.
 * Contrairement à `/api/health` (probe réseau mobile toujours 200), `/api/ready` sonde
 * les dépendances critiques (Firestore, Firebase Auth, Supabase, Upstash Redis) et retourne
 * HTTP 503 si l'une des dépendances configurées est indisponible, sans exposer de secrets.
 */
export async function GET() {
  const start = Date.now()

  try {
    const { adminDb, adminAuth } = await import('@/lib/firebase-admin')

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim()
    const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

    const [firestore, auth, supabase, redis] = await Promise.all([
      probeWithTimeout(async () => {
        await adminDb.collection('app_config').limit(1).get()
        return true
      }),
      probeWithTimeout(async () => {
        await adminAuth.listUsers(1)
        return true
      }),
      supabaseUrl && supabaseKey
        ? probeWithTimeout(async () => {
            const res = await fetch(`${supabaseUrl}/rest/v1/companies?select=id&limit=1`, {
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`
              },
              signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
            })
            return res.ok
          })
        : Promise.resolve<ProbeState>('not_configured'),
      upstashUrl && upstashToken
        ? probeWithTimeout(async () => {
            const res = await fetch(`${upstashUrl}/ping`, {
              headers: {
                Authorization: `Bearer ${upstashToken}`
              },
              signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
            })
            return res.ok
          })
        : Promise.resolve<ProbeState>('not_configured')
    ])

    const duration = Date.now() - start
    const states = [firestore, auth, supabase, redis]
    const hasFailure = states.some((s) => s === 'error' || s === 'timeout')

    if (hasFailure) {
      return NextResponse.json(
        {
          status: 'unavailable',
          code: 'DEPENDENCY_UNAVAILABLE',
          timestamp: new Date().toISOString(),
          services: {
            firestore,
            auth,
            supabase,
            redis,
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
          firestore,
          auth,
          supabase,
          redis,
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
          auth: 'error',
          supabase: 'error',
          redis: 'error',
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
