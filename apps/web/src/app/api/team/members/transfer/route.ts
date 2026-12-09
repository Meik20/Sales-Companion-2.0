import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import { isTargetPeriodExpired } from '@/lib/monthly-cycle'

export const dynamic = 'force-dynamic'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * POST /api/team/members/transfer
 * Transfert individuel d'un commercial terrain ('member') entre deux Team Managers par le Senior Manager.
 *
 * RÈGLES D'OR ARCHITECTURALES (AGENTS.md §12) :
 * 1. Tout Senior Manager peut arbitrer et transférer des commerciaux entre les Team Managers de son segment respectif.
 *    (Aucun Senior Manager n'est « titulaire » ou « propriétaire » de l'organisation — celle-ci appartient à la personne morale.
 *    Le seul privilège du SM1 est l'émission technique d'invitations pour les autres SM. Sur le plan opérationnel, tous les SM sont égaux).
 * 2. PORTEFEUILLE ACTIF UNIQUEMENT : Seules les opportunités au statut 'prospection' ou 'negociation'
 *    suivent le commercial vers le nouveau Team Manager. Les affaires 'conclue' (closed/won) restent
 *    définitivement dans la base clients (collection 'clients') de l'ANCIEN Team Manager. La collection
 *    'clients' n'est JAMAIS modifiée lors d'un transfert de commercial.
 * 3. Cohérence atomique : users/{memberUid}, team_accesses, pipeline actif et team_assignments
 *    sont synchronisés simultanément dans un batch Firestore.
 */

/** Statuts considérés comme « actifs » (portefeuille en cours de traitement). */
const ACTIVE_PIPELINE_STATUSES = [
  'prospection',
  'negociation',
  'prospect',
  'negotiation',
  'lead',
  'in_progress',
  'contact',
  'to_contact'
]
export async function POST(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdmin()

    // ── 1. Authentification ────────────────────────────────────────────────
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

    // ── 2. Vérification des droits Senior Manager ─────────────────────────
    const callerDoc = await adminDb.collection('users').doc(callerUid).get()
    const callerData = callerDoc.data()
    if (!hasActivePaidManagerAccess(callerData) || callerData?.orgRole !== 'senior_manager') {
      return NextResponse.json(
        { message: 'Action strictement réservée au Senior Manager avec abonnement actif' },
        { status: 403 }
      )
    }

    const orgCode = callerData.orgCode as string | undefined
    if (!orgCode) {
      return NextResponse.json(
        { message: 'Aucun code organisation associé à votre compte' },
        { status: 400 }
      )
    }

    // ── 3. Validation du corps de requête ─────────────────────────────────
    const body = await request.json().catch(() => null)
    if (!body) {
      return NextResponse.json({ message: 'Corps de requête JSON invalide' }, { status: 400 })
    }

    const { memberUid, targetManagerUid } = body as {
      memberUid?: string
      targetManagerUid?: string
    }

    if (!memberUid || !targetManagerUid) {
      return NextResponse.json(
        { message: 'Le commercial (memberUid) et le Team Manager cible (targetManagerUid) sont requis' },
        { status: 400 }
      )
    }

    // Récupérer le profil du commercial
    const memberDoc = await adminDb.collection('users').doc(memberUid).get()
    const memberData = memberDoc.data()
    if (!memberDoc.exists || !memberData) {
      return NextResponse.json({ message: 'Commercial introuvable' }, { status: 404 })
    }

    // Vérifier le cloisonnement par segment : chaque SM arbitre son segment respectif
    const callerSegment = (callerData.segment as string | undefined)?.trim()

    if (memberData.orgCode !== orgCode) {
      return NextResponse.json(
        { message: "Le commercial n'appartient pas à votre organisation" },
        { status: 400 }
      )
    }

    if (callerSegment && memberData.segment && (memberData.segment as string).trim().toLowerCase() !== callerSegment.toLowerCase()) {
      return NextResponse.json(
        { message: `Ce commercial est rattaché au segment "${memberData.segment}", distinct de votre segment ("${callerSegment}")` },
        { status: 400 }
      )
    }

    const memberName = memberData.displayName || memberData.name || memberData.email || 'Commercial'
    const sourceManagerUid = (memberData.managerUid as string) || null

    if (sourceManagerUid === targetManagerUid) {
      return NextResponse.json(
        { message: 'Le commercial est déjà rattaché à ce Team Manager' },
        { status: 400 }
      )
    }

    // Récupérer le Team Manager cible
    const targetDoc = await adminDb.collection('users').doc(targetManagerUid).get()
    const targetData = targetDoc.data()
    if (!targetDoc.exists || !targetData) {
      return NextResponse.json({ message: 'Team Manager cible introuvable' }, { status: 404 })
    }

    if (
      targetData.orgCode !== orgCode ||
      targetData.role !== 'manager' ||
      targetData.orgRole === 'senior_manager' ||
      targetData.orgRole === 'executive'
    ) {
      return NextResponse.json(
        {
          message:
            "Le destinataire doit être un Team Manager de votre organisation (un Senior Manager ou membre de la Direction ne gère pas de commerciaux)"
        },
        { status: 400 }
      )
    }

    if (callerSegment && targetData.segment && (targetData.segment as string).trim().toLowerCase() !== callerSegment.toLowerCase()) {
      return NextResponse.json(
        { message: `Le Team Manager cible (${targetData.displayName || targetData.email}) n'appartient pas à votre segment (${callerSegment}). Les transferts s'effectuent entre Team Managers d'un même segment.` },
        { status: 400 }
      )
    }

    const targetManagerName =
      targetData.displayName || targetData.name || targetData.email || 'Team Manager'
    const targetManagerEmail = targetData.email || ''

    // Récupérer l'ancien Team Manager s'il existe
    let sourceManagerName = 'Ancien Manager'
    if (sourceManagerUid) {
      const srcDoc = await adminDb.collection('users').doc(sourceManagerUid).get()
      if (srcDoc.exists) {
        const sd = srcDoc.data()
        sourceManagerName = sd?.displayName || sd?.name || sd?.email || 'Ancien Manager'
        if (callerSegment && sd?.segment && (sd.segment as string).trim().toLowerCase() !== callerSegment.toLowerCase()) {
          return NextResponse.json(
            { message: `L'ancien Team Manager (${sourceManagerName}) n'appartient pas à votre segment (${callerSegment}).` },
            { status: 400 }
          )
        }
      }
    }

    const now = new Date()

    // ── 4. Récupérer les documents liés au commercial ─────────────────────
    const [
      pipelineUserSnap,
      pipelineAssignedSnap,
      assignmentsSnap,
      accessesSnap,
      crmAssignedSnap,
      crmOwnerSnap,
      targetsSnap
    ] = await Promise.all([
      // Fiches de pipeline créées par ce commercial
      adminDb.collection('pipeline').where('userId', '==', memberUid).get(),
      // Fiches de pipeline assignées à ce commercial
      adminDb.collection('pipeline').where('assignedTo', '==', memberUid).get(),
      // Assignations actives de ce commercial
      adminDb.collection('team_assignments').where('memberId', '==', memberUid).get(),
      // Fiche d'accès team_accesses du commercial
      adminDb.collection('team_accesses').where('orgCode', '==', orgCode).get(),
      // Fiches CRM dédiées assignées ou créées par ce commercial
      adminDb.collection('crm_clients').where('assignedTo', '==', memberUid).get(),
      adminDb.collection('crm_clients').where('owner', '==', memberUid).get(),
      // Objectifs d'équipe (teamTargets) définis pour ce commercial
      adminDb.collection('teamTargets').where('memberId', '==', memberUid).get()
      // ⚠️ RÈGLE MÉTIER INVARIANTE : La collection 'clients' (base clients conclues) n'est JAMAIS
      // récupérée ici. Les affaires conclues restent définitivement sous la supervision de l'ANCIEN
      // Team Manager — elles constituent son bilan commercial et ne suivent pas le commercial.
    ])

    // ── PORTEFEUILLE ACTIF UNIQUEMENT ────────────────────────────────────────
    // Agréger et dédoublonner toutes les fiches pipeline du commercial,
    // EN EXCLUANT STRICTEMENT les affaires conclues (statut 'conclue').
    // Les conclues sont clôturées et restent dans le bilan de l'ancien TM.
    const pipelineDocsMap = new Map<string, any>()
    for (const d of [...pipelineUserSnap.docs, ...pipelineAssignedSnap.docs]) {
      const data = d.data()
      // Multi-tenant isolation : si orgCode est renseigné, il doit matcher
      if (!data.orgCode || data.orgCode === orgCode) {
        // 🔒 FILTRE ACTIF : exclure toute affaire conclue (won/closed)
        if (ACTIVE_PIPELINE_STATUSES.includes(data.status)) {
          pipelineDocsMap.set(d.id, d)
        }
      }
    }

    // Récupérer les fiches pointées par les assignations actives (si non encore dans la map)
    const activeAssignmentDocs: FirebaseFirestore.QueryDocumentSnapshot[] = []
    for (const aDoc of assignmentsSnap.docs) {
      const pEntryId = aDoc.data()?.pipelineEntryId
      if (pEntryId) {
        if (!pipelineDocsMap.has(pEntryId)) {
          try {
            const pDoc = await adminDb.collection('pipeline').doc(pEntryId).get()
            if (pDoc.exists) {
              const pData = pDoc.data()
              if ((!pData?.orgCode || pData?.orgCode === orgCode) && ACTIVE_PIPELINE_STATUSES.includes(pData?.status)) {
                pipelineDocsMap.set(pDoc.id, pDoc)
                activeAssignmentDocs.push(aDoc)
              }
            }
          } catch (err) {
            console.warn('[POST /api/team/members/transfer] pipelineEntryId fetch error:', err)
          }
        } else {
          // La fiche de pipeline est déjà dans la map (active) — inclure l'assignation
          activeAssignmentDocs.push(aDoc)
        }
      }
    }

    // Trouver les accès correspondant à ce commercial
    const matchingAccessDocs = accessesSnap.docs.filter((d) => {
      const ad = d.data()
      return (
        ad.firebaseUid === memberUid ||
        ad.memberId === memberUid ||
        (memberData.accessId && d.id.toLowerCase() === String(memberData.accessId).toLowerCase()) ||
        (memberData.email && ad.email && String(ad.email).toLowerCase() === String(memberData.email).toLowerCase())
      )
    })

    // ── 5. Exécution du batch atomique Firestore ──────────────────────────
    let batch = adminDb.batch()
    let opCount = 0

    const commitBatchIfFull = async () => {
      if (opCount >= 400) {
        await batch.commit()
        batch = adminDb.batch()
        opCount = 0
      }
    }

    // A. Mettre à jour le document utilisateur du commercial (hérite du segment & sous-segment du TM cible)
    const targetSegment = targetData.segment ?? null
    const targetZone = targetData.zone ?? null
    const targetDisplaySegment =
      targetData.displaySegment ??
      (targetZone && targetSegment ? `${targetSegment} (${targetZone})` : targetSegment ?? null)

    batch.update(memberDoc.ref, {
      managerUid: targetManagerUid,
      previousManagerUid: sourceManagerUid,
      segment: targetSegment,
      zone: targetZone,
      displaySegment: targetDisplaySegment,
      transferredAt: now,
      transferredByUid: callerUid,
      updatedAt: now
    })
    opCount++
    await commitBatchIfFull()

    // B. Mettre à jour les accès d'équipe
    for (const d of matchingAccessDocs) {
      batch.update(d.ref, {
        managerUid: targetManagerUid,
        managerName: targetManagerName,
        managerEmail: targetManagerEmail,
        previousManagerUid: sourceManagerUid,
        segment: targetSegment,
        zone: targetZone,
        displaySegment: targetDisplaySegment,
        transferredAt: now,
        updatedAt: now
      })
      opCount++
      await commitBatchIfFull()
    }

    // C. Transférer UNIQUEMENT les opportunités actives (prospection + négociation)
    // ⚠️ INVARIANT MÉTIER : les affaires 'conclue' ne sont JAMAIS transférées.
    // Elles restent dans la base clients (collection 'clients') de l'ancien TM.
    let transferredPipelineCount = 0
    for (const d of pipelineDocsMap.values()) {
      // Double-vérification défensive du statut (le filtre amont est déjà appliqué)
      const pData = d.data()
      if (!ACTIVE_PIPELINE_STATUSES.includes(pData?.status)) {
        console.warn(
          `[POST /api/team/members/transfer] Fiche ${d.id} ignorée (statut non actif: ${pData?.status})`
        )
        continue
      }
      batch.update(d.ref, {
        managerUid: targetManagerUid,
        managerName: targetManagerName,
        previousManagerUid: sourceManagerUid,
        orgCode: orgCode,
        assignedTo: memberUid,
        updatedAt: now
      })
      transferredPipelineCount++
      opCount++
      await commitBatchIfFull()
    }

    // D. Mettre à jour uniquement les assignations liées aux opportunités actives transférées
    for (const d of activeAssignmentDocs) {
      batch.update(d.ref, {
        managerUid: targetManagerUid,
        managerName: targetManagerName,
        updatedAt: now
      })
      opCount++
      await commitBatchIfFull()
    }

    // E. Base Clients (collection 'clients') — INTOUCHABLE
    // ⛔ Les fiches conclues (clients) de la collection 'clients' restent DÉFINITIVEMENT
    //    attachées à l'ancien Team Manager. Elles ne sont PAS modifiées lors du transfert
    //    du commercial. C'est une règle métier fondamentale de gouvernance commerciale.

    // F. Mettre à jour les fiches CRM actives ("crm_clients")
    // Seules les fiches CRM en cours (non conclues) sont transférées avec le commercial.
    const crmDocsMap = new Map<string, any>()
    for (const d of [...crmAssignedSnap.docs, ...crmOwnerSnap.docs]) {
      const crmData = d.data()
      // Exclure les fiches CRM de type 'client converti' (statut conclue) — elles restent à l'ancien TM
      if (crmData?.status === 'conclue' || crmData?.type === 'client') continue
      crmDocsMap.set(d.id, d)
    }
    for (const d of crmDocsMap.values()) {
      batch.update(d.ref, {
        managerUid: targetManagerUid,
        previousManagerUid: sourceManagerUid,
        updatedAt: now
      })
      opCount++
      await commitBatchIfFull()
    }

    // G. Transfert des objectifs d'équipe (teamTargets) — Option 1
    // Les objectifs de l'équipe A diminuent de la part de ce commercial pour le mois en cours M
    // (et périodes futures non échues), et sont transportés dans l'équipe B (nouveau Team Manager).
    // Les périodes échues (mois passés) restent intactes pour préserver l'historique comptable de l'ancien TM.
    let transferredTargetsCount = 0
    for (const tDoc of targetsSnap.docs) {
      const tData = tDoc.data()
      const isFromSource = !sourceManagerUid || tData.managerUid === sourceManagerUid
      const isExpired = isTargetPeriodExpired(tData.period, now)

      if (isFromSource && !isExpired) {
        const newDocId = `${targetManagerUid}_${memberUid}${tData.period ? `_${tData.period}` : ''}`

        if (tDoc.id !== newDocId) {
          batch.set(
            adminDb.collection('teamTargets').doc(newDocId),
            {
              ...tData,
              managerUid: targetManagerUid,
              previousManagerUid: sourceManagerUid,
              orgCode: orgCode,
              updatedAt: now,
              transferredAt: now
            },
            { merge: true }
          )
          batch.delete(tDoc.ref)
        } else {
          batch.update(tDoc.ref, {
            managerUid: targetManagerUid,
            previousManagerUid: sourceManagerUid,
            orgCode: orgCode,
            updatedAt: now,
            transferredAt: now
          })
        }

        transferredTargetsCount++
        opCount++
        await commitBatchIfFull()
      }
    }

    // Valider le batch restant
    if (opCount > 0) {
      await batch.commit()
    }

    // ── 6. Heartbeat organisation en temps réel ───────────────────────────
    try {
      await adminDb.collection('organisations').doc(orgCode).update({
        lastPipelineUpdate: now.toISOString(),
        lastTeamUpdate: now.toISOString(),
        updatedAt: now
      })
    } catch (orgErr) {
      console.warn('[POST /api/team/members/transfer] org heartbeat failed:', orgErr)
    }

    // ── 7. Notifications In-App ──────────────────────────────────────────
    try {
      const { createUserNotification } = await import('@/lib/user-notifications')
      const callerName = callerData.displayName || callerData.name || 'Senior Manager'

      // Notification pour le commercial
      await createUserNotification({
        userId: memberUid,
        type: 'general',
        title: 'Changement de Team Manager',
        message: `Votre affectation d'équipe a été mise à jour par le Senior Manager (${callerName}). Votre nouveau Team Manager est désormais ${targetManagerName}. Vos opportunités en cours restent actives dans votre pipeline.`,
        link: '/pipeline'
      })

      // Notification pour le nouveau Team Manager
      await createUserNotification({
        userId: targetManagerUid,
        type: 'general',
        title: 'Nouveau commercial dans votre équipe',
        message: `Le commercial ${memberName} a été transféré dans votre équipe par le Senior Manager (${callerName}), avec ${transferredPipelineCount} opportunité(s) active(s) et ses objectifs en cours (${transferredTargetsCount > 0 ? `${transferredTargetsCount} objectif(s) transféré(s)` : 'non définis'}). Les affaires conclues antérieures restent dans la base clients de l'ancien Team Manager.`,
        link: '/team'
      })

      // Notification pour l'ancien Team Manager s'il existe
      if (sourceManagerUid) {
        await createUserNotification({
          userId: sourceManagerUid,
          type: 'general',
          title: 'Réaffectation d’un commercial',
          message: `Le commercial ${memberName} a été réaffecté vers l'équipe de ${targetManagerName} par le Senior Manager (${callerName}). Ses objectifs en cours ont été déduits de votre équipe et transférés vers le nouveau gestionnaire. Vos affaires conclues avec ce commercial restent intégralement dans votre base clients.`,
          link: '/team'
        })
      }
    } catch (notifErr) {
      console.warn('[POST /api/team/members/transfer] Notification error:', notifErr)
    }

    return NextResponse.json({
      success: true,
      member: {
        uid: memberUid,
        name: memberName
      },
      sourceManager: {
        uid: sourceManagerUid,
        name: sourceManagerName
      },
      targetManager: {
        uid: targetManagerUid,
        name: targetManagerName
      },
      // Nombre d'opportunités ACTIVES transférées (conclues exclues — restent à l'ancien TM)
      transferredActivePipelineCount: transferredPipelineCount,
      // Nombre d'objectifs mensuels transférés vers le nouveau TM
      transferredTargetsCount
    })
  } catch (error: any) {
    console.error('[POST /api/team/members/transfer] error:', error)
    return NextResponse.json(
      { message: error?.message || 'Erreur interne lors du transfert du commercial' },
      { status: 500 }
    )
  }
}
