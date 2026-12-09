import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import {
  buildRevokedOrgUserUpdate,
  syncRevokedUserAuthState
} from '@/server/services/org-revocation.service'

export const dynamic = 'force-dynamic'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * POST /api/team/executives/revoke
 * Permet au Coordinateur principal (SM1) de révoquer un Responsable Exécutif
 * de son organisation, entraînant la perte immédiate de ses droits et le retour au forfait FREE.
 */
export async function POST(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdmin()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) {
      return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })
    }

    let callerUid: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      callerUid = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Session expirée ou token invalide' }, { status: 401 })
    }

    const callerSnap = await adminDb.collection('users').doc(callerUid).get()
    const callerData = callerSnap.data()
    const orgCode = callerData?.orgCode as string | undefined

    if (!hasActivePaidManagerAccess(callerData) || callerData?.orgRole !== 'senior_manager' || !orgCode) {
      return NextResponse.json(
        { message: 'Seul le Coordinateur principal (SM1) actif peut révoquer un Responsable Exécutif.' },
        { status: 403 }
      )
    }

    const orgRef = adminDb.collection('organisations').doc(orgCode)
    const orgSnap = await orgRef.get()
    const primarySmUid = orgSnap.data()?.seniorManagerUid
    const isPrimary =
      callerData?.isPrimarySeniorManager !== false &&
      !callerData?.invitedByUid &&
      (!primarySmUid || primarySmUid === callerUid)

    if (!isPrimary) {
      return NextResponse.json(
        { message: 'Seul le Coordinateur principal (SM1) peut révoquer un Responsable Exécutif.' },
        { status: 403 }
      )
    }

    const body = await request.json().catch(() => null)
    const executiveUid = typeof body?.executiveUid === 'string' ? body.executiveUid.trim() : ''
    if (!executiveUid) {
      return NextResponse.json({ message: 'executiveUid requis' }, { status: 400 })
    }
    if (executiveUid === callerUid) {
      return NextResponse.json({ message: 'Auto-révocation interdite' }, { status: 400 })
    }

    const execRef = adminDb.collection('users').doc(executiveUid)
    const execSnap = await execRef.get()
    const execData = execSnap.data()
    if (!execSnap.exists || !execData) {
      return NextResponse.json({ message: 'Responsable Exécutif introuvable' }, { status: 404 })
    }
    if (execData.orgCode !== orgCode || execData.orgRole !== 'executive') {
      return NextResponse.json(
        { message: "Cet utilisateur n'est pas un Responsable Exécutif de votre organisation." },
        { status: 403 }
      )
    }

    const now = new Date()
    await execRef.update(
      buildRevokedOrgUserUpdate({
        revokedFromOrgCode: orgCode,
        revokedByUid: callerUid,
        previousRole: 'executive',
        now
      })
    )
    await syncRevokedUserAuthState(adminAuth, executiveUid)

    await orgRef.update({ lastTeamUpdate: now.toISOString(), updatedAt: now }).catch(() => {})

    return NextResponse.json({
      success: true,
      revokedExecutiveUid: executiveUid
    })
  } catch (err: any) {
    console.error('[POST /api/team/executives/revoke] error:', err)
    return NextResponse.json(
      { message: err?.message || 'Erreur lors de la révocation du Responsable Exécutif.' },
      { status: 500 }
    )
  }
}
