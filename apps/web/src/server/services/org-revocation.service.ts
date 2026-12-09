import { PLAN_LIMITS } from '@sales-companion/shared'

export interface RevokeOrgMembershipOptions {
  revokedFromOrgCode?: string | null
  revokedByUid?: string | null
  previousRole?: string | null
  now?: Date
}

/**
 * Construit la mise à jour Firestore canonique lors de la révocation d'un membre
 * d'une organisation (Team Manager, Commercial, Agent Support, Exécutif ou SM).
 *
 * RÈGLE ARCHITECTURALE & COMMERCIALE :
 * - Tout membre révoqué d'une organisation perd immédiatement 100 % des droits et
 *   attributs organisationnels (role -> 'independent', orgCode -> null, orgRole -> null).
 * - La licence payante appartient à l'organisation : l'utilisateur révoqué retombe
 *   immédiatement au forfait personnel FREE (PLAN_LIMITS.free) sans échéance héritée.
 */
export function buildRevokedOrgUserUpdate(
  options: RevokeOrgMembershipOptions = {}
): Record<string, unknown> {
  const now = options.now ?? new Date()
  return {
    role: 'independent',
    orgRole: null,
    orgCode: null,
    managerUid: null,
    managerEmail: null,
    seniorManagerUid: null,
    linkedManagerUids: [],
    segment: null,
    zone: null,
    displaySegment: null,
    interimSegments: [],
    observedSegments: [],
    segments: [],
    customRoleLabel: null,
    isPrimarySeniorManager: false,
    invitedByUid: null,
    joinedOrgAt: null,
    plan: 'free',
    dailyLimit: PLAN_LIMITS.free,
    dailyUsed: 0,
    subscriptionExpiresAt: null,
    subscriptionStartedAt: null,
    planExpiresAt: null,
    subscriptionExpired: false,
    paymentPending: false,
    active: true,
    activated: true,
    revokedFromOrgCode: options.revokedFromOrgCode ?? null,
    revokedPreviousRole: options.previousRole ?? null,
    revokedAt: now,
    revokedByUid: options.revokedByUid ?? null,
    updatedAt: now
  }
}

/**
 * Synchronise Firebase Auth avec le déclassement independent/FREE :
 * - Maintient le compte Auth actif pour son usage personnel FREE
 * - Réinitialise les Custom Claims (role: 'independent', orgRole: null, orgCode: null)
 * - Révoque les refresh tokens pour invalider immédiatement la session organisationnelle
 */
export async function syncRevokedUserAuthState(adminAuth: any, uid: string): Promise<void> {
  if (!adminAuth || !uid) return

  if (typeof adminAuth.updateUser === 'function') {
    await adminAuth.updateUser(uid, { disabled: false }).catch((err: unknown) => {
      console.warn('[org-revocation] updateUser warn:', err)
    })
  }
  if (typeof adminAuth.setCustomUserClaims === 'function') {
    await adminAuth
      .setCustomUserClaims(uid, {
        role: 'independent',
        orgRole: null,
        orgCode: null,
        segment: null
      })
      .catch((err: unknown) => {
        console.warn('[org-revocation] setCustomUserClaims warn:', err)
      })
  }
  if (typeof adminAuth.revokeRefreshTokens === 'function') {
    await adminAuth.revokeRefreshTokens(uid).catch((err: unknown) => {
      console.warn('[org-revocation] revokeRefreshTokens warn:', err)
    })
  }
}

const CONCLUDED_STATUSES = new Set(['conclue', 'conclusion', 'closed', 'won', 'gagne', 'signe'])

/**
 * Détache toutes les opportunités, assignations et objectifs d'un commercial révoqué
 * chez un manager donné :
 * - Aucun dossier de l'entreprise ne reste accessible à l'ex-membre via userId
 * - Les affaires actives passent en "Non assignées" pour reprise immédiate par le manager
 * - Les affaires conclues restent intactes dans le patrimoine du manager
 */
export async function detachMemberPipelineAndAssignments(params: {
  adminDb: any
  managerUid: string
  memberUid?: string | null
  accessId?: string | null
  now?: Date
}): Promise<{ pipelineUnassigned: number; assignmentsDeleted: number; targetsDeleted: number }> {
  const { adminDb, managerUid, memberUid, accessId } = params
  const now = params.now ?? new Date()

  const queries: Array<Promise<{ docs: any[] }>> = []
  if (memberUid) {
    queries.push(
      adminDb
        .collection('pipeline')
        .where('managerUid', '==', managerUid)
        .where('userId', '==', memberUid)
        .get()
    )
    queries.push(
      adminDb
        .collection('pipeline')
        .where('managerUid', '==', managerUid)
        .where('assignedTo', '==', memberUid)
        .get()
    )
  }
  if (accessId) {
    queries.push(
      adminDb
        .collection('pipeline')
        .where('managerUid', '==', managerUid)
        .where('userId', '==', accessId)
        .get()
    )
  }

  const pipelineSnaps = await Promise.all(queries)
  const allMemberDeals = new Map<string, any>()
  for (const snap of pipelineSnaps) {
    for (const d of snap.docs || []) {
      allMemberDeals.set(d.id, d)
    }
  }

  let pipelineUnassigned = 0
  for (const doc of allMemberDeals.values()) {
    const data = doc.data() || {}
    const st = String(data.status || '').toLowerCase().trim()
    const updates: Record<string, unknown> = { updatedAt: now }

    // Verrou d'isolation multi-tenant : l'ex-membre ne doit plus accéder aux fiches de l'entreprise via userId
    if ((memberUid && data.userId === memberUid) || (accessId && data.userId === accessId)) {
      updates.userId = managerUid
      updates.previousUserId = data.userId
    }

    if (!CONCLUDED_STATUSES.has(st)) {
      updates.assignedTo = null
      updates.assignedName = null
      updates.previousAssignedTo = memberUid || accessId || null
      updates.unassignedReason = 'member_revoked'
      updates.unassignedAt = now
      pipelineUnassigned++
    }

    await doc.ref.update(updates)
  }

  const memberIdsToClean = Array.from(
    new Set([accessId, memberUid].filter((id): id is string => Boolean(id)))
  )

  let assignmentsDeleted = 0
  let targetsDeleted = 0

  for (const mId of memberIdsToClean) {
    const assignmentsSnap = await adminDb
      .collection('team_assignments')
      .where('managerUid', '==', managerUid)
      .where('memberId', '==', mId)
      .get()
    for (const doc of assignmentsSnap.docs || []) {
      await doc.ref.delete()
      assignmentsDeleted++
    }

    const targetsSnap = await adminDb
      .collection('teamTargets')
      .where('managerUid', '==', managerUid)
      .where('memberId', '==', mId)
      .get()
    for (const doc of targetsSnap.docs || []) {
      await doc.ref.delete()
      targetsDeleted++
    }
  }

  return { pipelineUnassigned, assignmentsDeleted, targetsDeleted }
}
