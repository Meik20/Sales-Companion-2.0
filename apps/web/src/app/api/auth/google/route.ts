import { NextRequest, NextResponse } from 'next/server'
import { getClientIp, checkRateLimit } from '@/lib/rate-limit'
import { COUNTRY_NAMES } from '@sales-companion/shared'

/**
 * POST /api/auth/google
 *
 * Vercel-only serverless route.
 * Receives a Firebase ID token from the client after signInWithPopup/Redirect,
 * verifies it server-side with Firebase Admin SDK, and returns the decoded claims.
 *
 * The actual Firestore profile upsert is done on the client (useAuthActions.ts)
 * directly via the Firebase client SDK, so this route is lightweight and purely
 * used for server-side token verification (e.g. if you need a server session cookie).
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request)
    const ipLimit = await checkRateLimit(ip, {
      limit: 20,
      windowMs: 60 * 1000,
      scope: 'auth-google'
    })
    if (!ipLimit.success) {
      return NextResponse.json(
        { error: 'Trop de tentatives, veuillez réessayer plus tard.' },
        { status: 429 }
      )
    }

    const body = await request.json().catch(() => null)
    if (!body?.idToken) {
      return NextResponse.json({ error: 'idToken manquant.' }, { status: 400 })
    }

    const { idToken, country: bodyCountry } = body as { idToken: string; country?: string }

    // Lazy import — keeps Firebase Admin out of the client bundle
    const { adminAuth } = await import('@/lib/firebase-admin')

    const decoded = await adminAuth.verifyIdToken(idToken, true /* checkRevoked */)
    if (decoded.firebase?.sign_in_provider !== 'google.com' || decoded.email_verified !== true) {
      return NextResponse.json({ error: 'Connexion Google vérifiée requise.' }, { status: 403 })
    }

    const cookieCountry = request.cookies.get('sc_country')?.value?.toUpperCase()
    const candidateCountry = bodyCountry?.toUpperCase() || cookieCountry
    const resolvedCountry =
      candidateCountry && candidateCountry in COUNTRY_NAMES ? candidateCountry : null

    const { adminDb } = await import('@/lib/firebase-admin')
    const userRef = adminDb.collection('users').doc(decoded.uid)
    try {
      await userRef.create({
        uid: decoded.uid,
        email: decoded.email ?? null,
        displayName: decoded.name ?? '',
        name: decoded.name ?? '',
        role: 'independent',
        // Pays : fourni par le client ou le cookie sc_country validé, sinon null
        // Ne pas figer CM en défaut — le pays sera défini lors de l'onboarding
        country: resolvedCountry,
        phone: null,
        plan: 'free',
        dailyLimit: 10,
        dailyUsed: 0,
        active: true,
        activated: true,
        emailVerificationPending: false,
        emailVerified: true,
        provider: 'google',
        photoURL: decoded.picture ?? null,
        companyId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastLogin: new Date(),
        preferences: {
          darkMode: false,
          emailNotifications: true,
          language: 'fr'
        }
      })
    } catch (error) {
      const code = (error as { code?: number | string }).code
      if (code !== 6 && code !== 'already-exists') throw error
    }

    return NextResponse.json({
      success: true,
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name ?? null,
      picture: decoded.picture ?? null,
      provider: decoded.firebase?.sign_in_provider ?? 'google.com'
    })
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code ?? ''
    const message = (error as { message?: string })?.message ?? 'Erreur inconnue'

    console.error('[api/auth/google] Token verification failed:', code, message)

    if (code === 'auth/id-token-expired') {
      return NextResponse.json({ error: 'Token expiré. Reconnectez-vous.' }, { status: 401 })
    }
    if (code === 'auth/id-token-revoked') {
      return NextResponse.json({ error: 'Session révoquée.' }, { status: 401 })
    }

    return NextResponse.json({ error: 'Token invalide.' }, { status: 401 })
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Méthode non autorisée' }, { status: 405 })
}
