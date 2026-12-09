import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import {
  buildRevokedOrgUserUpdate,
  syncRevokedUserAuthState
} from '@/server/services/org-revocation.service'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * DELETE /api/team/support-links/[id]
 * Révoque un lien cross-équipe
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { adminDb, adminAuth } = await getAdmin()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

    const decodedToken = await adminAuth.verifyIdToken(token)
    const managerUid = decodedToken.uid
    const managerDoc = await adminDb.collection('users').doc(managerUid).get()
    if (!hasActivePaidManagerAccess(managerDoc.data()) || decodedToken.email_verified !== true) {
      return NextResponse.json(
        { error: 'Un abonnement Manager actif et vérifié est requis.' },
        { status: 403 }
      )
    }

    const linkDoc = await adminDb.collection('support_agent_links').doc(id).get()
    const linkData = linkDoc.data()
    if (!linkDoc.exists || !linkData) {
      return NextResponse.json({ error: 'Lien introuvable' }, { status: 404 })
    }

    if (linkData.managerUid !== managerUid) {
      return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    }

    // Soft delete: passer le statut à 'revoked'
    const now = new Date()
    await adminDb.collection('support_agent_links').doc(id).update({
      status: 'revoked',
      revokedAt: now,
      revokedBy: managerUid
    })

    // Retirer le managerUid de linkedManagerUids et vérifier s'il reste des liens actifs dans l'organisation
    const { FieldValue } = await import('firebase-admin/firestore')
    const agentRef = adminDb.collection('users').doc(linkData.agentUid)
    const agentDoc = await agentRef.get()
    const agentData = agentDoc.data()

    const activeLinksSnap = await adminDb
      .collection('support_agent_links')
      .where('agentUid', '==', linkData.agentUid)
      .where('status', '==', 'active')
      .get()

    const remainingManagers = Array.from(
      new Set([
        ...((agentData?.linkedManagerUids as string[]) || []).filter((uid: string) => uid !== managerUid),
        ...activeLinksSnap.docs.map((d) => d.data()?.managerUid).filter((u): u is string => Boolean(u && u !== managerUid))
      ])
    )

    if (remainingManagers.length === 0) {
      // L'Agent Support n'est plus rattaché à aucun manager : perte totale des droits d'organisation + retour FREE
      const orgCode = agentData?.orgCode || linkData.orgCode || managerDoc.data()?.orgCode || null
      await agentRef.update(
        buildRevokedOrgUserUpdate({
          revokedFromOrgCode: orgCode,
          revokedByUid: managerUid,
          previousRole: 'support_agent',
          now
        })
      )

      const accessSnap = await adminDb
        .collection('team_accesses')
        .where('firebaseUid', '==', linkData.agentUid)
        .get()
      for (const accDoc of accessSnap.docs) {
        if (accDoc.data()?.status !== 'revoked') {
          await accDoc.ref.update({
            status: 'revoked',
            revokedAt: now,
            revokedBy: managerUid
          })
        }
      }

      await syncRevokedUserAuthState(adminAuth, linkData.agentUid)
    } else {
      const updates: Record<string, unknown> = {
        linkedManagerUids: FieldValue.arrayRemove(managerUid)
      }
      if (agentData?.managerUid === managerUid) {
        updates.managerUid = remainingManagers[0]
        updates.managerEmail = null
      }

      await agentRef.update(updates)
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('[team/support-links DELETE]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
