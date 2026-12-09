import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import {
  buildRevokedOrgUserUpdate,
  syncRevokedUserAuthState,
  detachMemberPipelineAndAssignments
} from '@/server/services/org-revocation.service'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * DELETE /api/team/members/[accessId]
 * Removes a team member completely:
 *  1. Deletes team_accesses/{accessId}
 *  2. Optionally disables the Firebase Auth account (doesn't delete — preserves data integrity)
 *  3. Removes their pipeline items assigned by this manager
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ accessId: string }> }
) {
  try {
    const { adminDb, adminAuth } = await getAdmin()

    // Auth check
    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let managerUid: string
    let managerData: Record<string, any> | undefined
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      managerUid = decoded.uid
      const managerDoc = await adminDb.collection('users').doc(managerUid).get()
      managerData = managerDoc.data()
      if (!hasActivePaidManagerAccess(managerData) || decoded.email_verified !== true) {
        return NextResponse.json(
          { message: 'Un abonnement Manager actif et vérifié est requis.' },
          { status: 403 }
        )
      }
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const { accessId } = await params
    if (!accessId) return NextResponse.json({ message: 'accessId manquant' }, { status: 400 })

    // Verify the access belongs to this manager
    let accessDoc = await adminDb.collection('team_accesses').doc(accessId).get()
    let accessData = accessDoc.data()

    if (!accessDoc.exists) {
      const byField = await adminDb
        .collection('team_accesses')
        .where('accessId', '==', accessId.toLowerCase().trim())
        .where('managerUid', '==', managerUid)
        .limit(1)
        .get()
      if (!byField.empty && byField.docs[0]) {
        accessDoc = byField.docs[0] as any
        accessData = accessDoc.data()
      }
    }

    if (!accessDoc.exists || !accessData) {
      return NextResponse.json({ message: 'Accès introuvable' }, { status: 404 })
    }
    if (accessData.managerUid !== managerUid) {
      return NextResponse.json({ message: 'Non autorisé' }, { status: 403 })
    }

    const memberFirebaseUid: string | null = accessData.firebaseUid ?? null
    const orgCode = accessData.orgCode || managerData?.orgCode || null
    const now = new Date()

    // 1. Delete the team_accesses document
    await accessDoc.ref.delete()

    // 2. Sécurisation patrimoniale anti-perte de données + nettoyage assignations/objectifs
    const { pipelineUnassigned, assignmentsDeleted } = await detachMemberPipelineAndAssignments({
      adminDb,
      managerUid,
      memberUid: memberFirebaseUid,
      accessId: accessDoc.id,
      now
    })

    // 3. Détacher l'utilisateur de l'organisation, rétrograder immédiatement en independent FREE et synchroniser Auth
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
        console.error('[team/members DELETE] failed to update user/auth:', err)
        /* user might not exist yet */
      }
    }

    return NextResponse.json({
      success: true,
      pipelineDeleted: 0,
      pipelineUnassigned,
      assignmentsDeleted
    })
  } catch (error) {
    console.error('[team/members DELETE]', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}
