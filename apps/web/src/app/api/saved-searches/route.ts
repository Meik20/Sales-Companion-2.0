import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { parseJsonBody } from '@/lib/api-validation'

const saveSearchSchema = z.object({
  label: z.string().trim().min(1, 'label est requis').max(200),
  filters: z.record(z.string(), z.unknown()),
  resultCount: z.number().int().min(0).optional()
})

export const dynamic = 'force-dynamic'
async function getAdminModules() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * GET /api/saved-searches
 * Récupère les recherches sauvegardées de l'utilisateur.
 */
export async function GET(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdminModules()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let userId: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      userId = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    // Note: orderBy + where requires a Firestore composite index.
    // Sorting in memory avoids that dependency entirely.
    const snapshot = await adminDb.collection('saved_searches').where('userId', '==', userId).get()

    const items = snapshot.docs
      .map((doc) => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate?.()?.toISOString() ?? null
      }))
      .sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0
        return tb - ta // desc
      })

    return NextResponse.json(items)
  } catch (error) {
    console.error('[saved-searches/GET] Error:', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}

/**
 * POST /api/saved-searches
 * Sauvegarde une recherche pour l'utilisateur.
 */
export async function POST(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdminModules()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let userId: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      userId = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const parsed = await parseJsonBody(request, saveSearchSchema, 'label et filters sont requis')
    if (!parsed.ok) return parsed.response
    const { label, filters, resultCount } = parsed.data

    const docRef = await adminDb.collection('saved_searches').add({
      userId,
      label,
      filters,
      resultCount: resultCount ?? 0,
      createdAt: new Date()
    })

    return NextResponse.json({ success: true, id: docRef.id })
  } catch (error) {
    console.error('[saved-searches/POST] Error:', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}
