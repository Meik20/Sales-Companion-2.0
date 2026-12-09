import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import {
  buildRevokedOrgUserUpdate,
  syncRevokedUserAuthState,
  detachMemberPipelineAndAssignments
} from '@/server/services/org-revocation.service'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  const { FieldValue } = await import('firebase-admin/firestore')
  return { adminDb, adminAuth, FieldValue }
}

export async function POST(request: NextRequest) {
  try {
    const { adminDb, adminAuth, FieldValue } = await getAdmin()

    // 1. Authentification
    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    let managerUid: string
    let managerData: Record<string, any> | undefined
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      managerUid = decoded.uid
      const managerDoc = await adminDb.collection('users').doc(managerUid).get()
      managerData = managerDoc.data()
      if (!hasActivePaidManagerAccess(managerData) || decoded.email_verified !== true) {
        return NextResponse.json(
          { error: 'Un abonnement Manager actif et vérifié est requis.' },
          { status: 403 }
        )
      }
    } catch {
      return NextResponse.json({ error: 'Token invalide' }, { status: 401 })
    }

    // 2. Body parsing
    const { accessId } = await request.json()
    if (!accessId) {
      return NextResponse.json({ error: 'accessId manquant' }, { status: 400 })
    }

    // 3. Vérification de propriété
    let accessRef = adminDb.collection('team_accesses').doc(accessId)
    let accessDoc = await accessRef.get()
    let accessData = accessDoc.data()

    if (!accessDoc.exists) {
      const byField = await adminDb
        .collection('team_accesses')
        .where('accessId', '==', accessId.toLowerCase().trim())
        .where('managerUid', '==', managerUid)
        .limit(1)
        .get()
      if (!byField.empty && byField.docs[0]) {
        accessRef = byField.docs[0].ref
        accessDoc = byField.docs[0]
        accessData = accessDoc.data()
      }
    }

    if (!accessDoc.exists || !accessData) {
      return NextResponse.json({ error: 'Accès introuvable' }, { status: 404 })
    }
    if (accessData.managerUid !== managerUid) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }

    const now = new Date()
    const orgCode = accessData.orgCode || managerData?.orgCode || null

    // 4. Révocation de l'accès (Mise à jour du statut)
    await accessRef.update({
      status: 'revoked',
      revokedAt: FieldValue.serverTimestamp()
    })

    // 5. Détacher le membre de l'organisation, rétrograder en independent FREE et sécuriser le patrimoine pipeline
    const memberFirebaseUid = accessData.firebaseUid as string | null | undefined
    if (memberFirebaseUid) {
      try {
        const memberSnap = await adminDb.collection('users').doc(memberFirebaseUid).get().catch(() => null)
        const previousRole = (memberSnap?.data()?.role as string | undefined) || (accessData.role as string | undefined) || 'member'
        await adminDb.collection('users').doc(memberFirebaseUid).update(
          buildRevokedOrgUserUpdate({
            revokedFromOrgCode: orgCode,
            revokedByUid: managerUid,
            previousRole,
            now
          })
        )
        await syncRevokedUserAuthState(adminAuth, memberFirebaseUid)
      } catch (err) {
        console.error('[revoke API] erreur lors du détachement utilisateur:', err)
      }
    }

    await detachMemberPipelineAndAssignments({
      adminDb,
      managerUid,
      memberUid: memberFirebaseUid ?? null,
      accessId: accessDoc.id,
      now
    }).catch((err) => {
      console.error('[revoke API] erreur lors du nettoyage pipeline/assignations:', err)
    })

    return NextResponse.json({ success: true, message: 'Accès révoqué avec succès' })
  } catch (error: any) {
    console.error('[revoke API] erreur:', error)
    return NextResponse.json({ error: 'Erreur interne' }, { status: 500 })
  }
}
