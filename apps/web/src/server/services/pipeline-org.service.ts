// apps/web/src/server/services/pipeline-org.service.ts
// Service métier d'agrégation du pipeline consolidé pour le Senior Manager.
// Protège l'invariant hiérarchique à 4 niveaux et respecte la limite de 30 éléments de Firestore 'in'.

export interface OrgPipelineQueryParams {
  orgCode: string
  callerUid: string
  callerOrgRole?: 'senior_manager' | 'team_manager' | 'executive' | null
  callerSegment?: string | null
  filterManagerUid?: string | null
  filterStatus?: string | null
  limit?: number
  period?: string | null
}

import {
  normalizePipelineStatus,
  getItemLineCount,
  type CanonicalPipelineStatus
} from '@/lib/pipeline-metrics'
import { isPendingMigrationDeal } from '@/lib/monthly-cycle'
import { matchesOrgSegment, isDirectionSegmentName } from '@/lib/org-scope'
import { COUNTRY_CURRENCIES, type CountryCode } from '@sales-companion/shared'

export interface PipelineStatusBucket {
  prospection: number
  negociation: number
  conclue: number
  perdue?: number
  other: number
  total: number
}

export interface ConsolidatedPipelineResult {
  items: Record<string, unknown>[]
  managers: { uid: string; name: string; orgRole: string; segment?: string | null; email?: string; stats?: any }[]
  counts: PipelineStatusBucket
  lineCounts: PipelineStatusBucket
  values: PipelineStatusBucket
  hasMore: boolean
  totalFetched: number
  orgCode: string
  availableSegments?: string[]
  totalSalespeopleCount?: number
  totalSupervisorsCount?: number
  currency?: string
}

export async function fetchOrgConsolidatedPipeline(
  params: OrgPipelineQueryParams
): Promise<ConsolidatedPipelineResult> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const { runOpportunisticAutoArchive } = await import('@/server/services/monthly-cycle-archive.service')
  await runOpportunisticAutoArchive(adminDb)

  const { orgCode, callerUid, callerOrgRole, callerSegment, filterManagerUid, filterStatus, limit = 500, period } = params

  const maxLimit = Math.min(Math.max(limit || 500, 1), 2000)

  // Résolution des bornes de la période mensuelle pour le calcul exact des affaires conclues
  let periodBounds: { start: Date; end: Date } | null = null
  if (period) {
    const parts = period.split('-').map(Number)
    if (parts[0] && parts[1]) {
      periodBounds = {
        start: new Date(parts[0], parts[1] - 1, 1, 0, 0, 0, 0),
        end: new Date(parts[0], parts[1], 0, 23, 59, 59, 999)
      }
    }
  }

  const isConcludedInPeriod = (rawDate: unknown): boolean => {
    if (!periodBounds) return true
    if (!rawDate) return false
    const d = new Date(rawDate as string)
    return !isNaN(d.getTime()) && d >= periodBounds.start && d <= periodBounds.end
  }

  // 1. Récupérer tous les managers de l'organisation
  const orgManagersSnap = await adminDb
    .collection('users')
    .where('orgCode', '==', orgCode)
    .where('role', '==', 'manager')
    .get()

  // 2. Le Senior Manager voit TOUS les managers de son orgCode.
  // Le champ `segment` d'un manager est son propre libellé de secteur, pas un critère
  // de visibilité pour le SM. Filtrer par segment ici exclurait les TMs dont le segment
  // diffère de celui du SM après une mise à jour — c'est le bug rapporté.
  // L'appartenance à l'org est garantie par la requête `orgCode == orgCode` ci-dessus.
  const filteredManagersDocs = orgManagersSnap.docs

  const orgManagerUids = filteredManagersDocs.map((d) => d.id)
  const managersMap: Record<string, { name: string; orgRole: string; segment?: string | null; seniorManagerUid?: string | null }> = {}
  const managersList: { uid: string; name: string; orgRole: string; segment?: string | null; seniorManagerUid?: string | null }[] = []

  filteredManagersDocs.forEach((d) => {
    const data = d.data()
    const entry = {
      uid: d.id,
      name: data.displayName || data.name || data.email || 'Manager',
      orgRole: data.orgRole || 'team_manager',
      segment: data.segment || null,
      seniorManagerUid: data.seniorManagerUid || null
    }
    managersMap[d.id] = entry
    managersList.push(entry)
  })

  if (orgManagerUids.length === 0) {
    return {
      items: [],
      managers: [],
      counts: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      lineCounts: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      values: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      hasMore: false,
      totalFetched: 0,
      orgCode
    }
  }

  // 3. Isolation et ciblage des managers
  // - Pour un Coordinateur (non-Exécutif) : ÉTANCHÉITÉ STRICTE sur son propre UID et ses Superviseurs directs
  //   (seniorManagerUid === callerUid). Il ne voit jamais les données d'un autre Coordinateur, même sur le même segment.
  // - Pour un Manager Exécutif : agrégation consolidée par segment (tous Coordinateurs et Superviseurs du segment).
  let targetManagerUids = orgManagerUids
  const isCallerExecutive = callerOrgRole === 'executive'
  const getDocDisplaySegment = (dData?: FirebaseFirestore.DocumentData | null): string | null => {
    if (!dData) return null
    if (dData.displaySegment && typeof dData.displaySegment === 'string') return dData.displaySegment
    if (dData.zone && dData.segment) return `${dData.segment} (${dData.zone})`
    return dData.segment || null
  }
  const matchesSegment = (seg?: string | null) => matchesOrgSegment(seg, callerSegment)
  const callerDocData = filteredManagersDocs.find((d) => d.id === callerUid)?.data()
  const callerDisplaySegment = getDocDisplaySegment(callerDocData) ?? managersMap[callerUid]?.segment ?? null
  const isObservingInterim = Boolean(
    !isCallerExecutive &&
    callerSegment &&
    callerDisplaySegment &&
    !matchesOrgSegment(callerDisplaySegment, callerSegment)
  )

  if (!isCallerExecutive) {
    if (isObservingInterim) {
      // Intérim : cibler UNIQUEMENT les Superviseurs rattachés à ce segment d'intérim (sans mélanger le titulaire)
      const interimSeniorUids = new Set(
        filteredManagersDocs
          .filter((d) => {
            const dData = d.data()
            return (
              (dData.orgRole || 'team_manager') === 'senior_manager' &&
              matchesSegment(getDocDisplaySegment(dData))
            )
          })
          .map((d) => d.id)
      )
      const interimScopeUids = filteredManagersDocs
        .filter((d) => {
          const dData = d.data()
          if ((dData.orgRole || 'team_manager') === 'executive') return false
          return (
            matchesSegment(getDocDisplaySegment(dData)) ||
            Boolean(dData.seniorManagerUid && interimSeniorUids.has(dData.seniorManagerUid))
          )
        })
        .map((d) => d.id)
      targetManagerUids = interimScopeUids
    } else {
      // Titulaire : ses Superviseurs directs et lui-même
      const ownScopeUids = filteredManagersDocs
        .filter((d) => d.id === callerUid || d.data().seniorManagerUid === callerUid)
        .map((d) => d.id)
      targetManagerUids = ownScopeUids.length > 0 ? ownScopeUids : [callerUid]
    }
  } else if (callerSegment && !filterManagerUid) {
    if (!isDirectionSegmentName(callerSegment)) {
      const segmentSmDocs = filteredManagersDocs.filter((d) => {
        const dData = d.data()
        return (
          (dData.orgRole || 'team_manager') === 'senior_manager' &&
          matchesSegment(getDocDisplaySegment(dData))
        )
      })
      const segmentSmUids = new Set(segmentSmDocs.map((d) => d.id))
      const relevantUids = filteredManagersDocs
        .filter((d) => {
          const dData = d.data()
          if ((dData.orgRole || 'team_manager') === 'executive') return false
          return (
            segmentSmUids.has(d.id) ||
            (dData.seniorManagerUid && segmentSmUids.has(dData.seniorManagerUid)) ||
            matchesSegment(getDocDisplaySegment(dData))
          )
        })
        .map((d) => d.id)
      targetManagerUids = relevantUids
    }
  }

  // Si un filtre manager précis est demandé, vérifier qu'il appartient bien au périmètre autorisé
  if (filterManagerUid) {
    const allowedSet = new Set(targetManagerUids)
    const targetMgr = managersMap[filterManagerUid]
    if (!isCallerExecutive && !allowedSet.has(filterManagerUid)) {
      targetManagerUids = []
    } else if (targetMgr && targetMgr.orgRole === 'senior_manager') {
      if (isCallerExecutive && callerSegment && !isDirectionSegmentName(callerSegment)) {
        // Si l'Exécutif observe une zone/segment précis, ne garder que les Superviseurs de cette zone
        const zoneTmUids = filteredManagersDocs
          .filter((d) => {
            const dData = d.data()
            if ((dData.orgRole || 'team_manager') === 'executive') return false
            return (
              (d.id === filterManagerUid || dData.seniorManagerUid === filterManagerUid) &&
              matchesSegment(getDocDisplaySegment(dData))
            )
          })
          .map((d) => d.id)
        targetManagerUids = zoneTmUids
      } else {
        const subordinateTmUids = filteredManagersDocs
          .filter((d) => d.id === filterManagerUid || d.data().seniorManagerUid === filterManagerUid)
          .map((d) => d.id)
        targetManagerUids = subordinateTmUids.length > 0 ? subordinateTmUids : [filterManagerUid]
      }
    } else if (orgManagerUids.includes(filterManagerUid)) {
      targetManagerUids = [filterManagerUid]
    } else {
      targetManagerUids = []
    }
  }

  if (targetManagerUids.length === 0) {
    return {
      items: [],
      managers: [],
      counts: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      lineCounts: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      values: { prospection: 0, negociation: 0, conclue: 0, other: 0, total: 0 },
      hasMore: false,
      totalFetched: 0,
      orgCode
    }
  }

  // 4. Agréger les pipelines par chunks de 30 managers (limite Firestore de l'opérateur 'in')
  const CHUNK_SIZE = 30
  const allItems: Record<string, unknown>[] = []
  const seen = new Set<string>()
  let hasMore = false

  for (let i = 0; i < targetManagerUids.length; i += CHUNK_SIZE) {
    const chunk = targetManagerUids.slice(i, i + CHUNK_SIZE)
    let q = adminDb
      .collection('pipeline')
      .where('managerUid', 'in', chunk) as FirebaseFirestore.Query

    if (filterStatus) {
      const statusVariants =
        filterStatus === 'prospection'
          ? ['prospection', 'prospect', 'to_contact', 'contact', 'nouveau', 'lead']
          : filterStatus === 'negociation'
            ? ['negociation', 'negotiation', 'in_progress', 'en_cours']
            : filterStatus === 'conclue'
              ? ['conclue', 'conclusion', 'won', 'closed', 'gagne', 'signe']
              : [filterStatus]
      q = q.where('status', 'in', statusVariants)
    }

    const snap = await q.limit(maxLimit).get()
    if (snap.docs.length >= maxLimit) {
      hasMore = true
    }

    snap.docs.forEach((d) => {
      if (!seen.has(d.id)) {
        const data = d.data()
        // Exclure les leads archivés
        if (data.archived === true) return

        // Multi-tenant guard strict : si la fiche a un orgCode explicite, il doit correspondre
        if (data.orgCode && data.orgCode !== orgCode) return
        // Note: ne pas filtrer par segment ici — le segment d'un item reflète celui du TM
        // qui l'a créé, pas celui du SM appelant. Le SM consolide tout le pipeline de l'org.

        seen.add(d.id)
        const mgr = managersMap[data.managerUid as string]
        const isPending = (data.pendingMigration === true) || isPendingMigrationDeal(data)
        allItems.push({
          id: d.id,
          ...data,
          pendingMigration: isPending,
          orgCode: data.orgCode || orgCode,
          status: normalizePipelineStatus(data.status),
          managerName: mgr?.name ?? (data.managerName as string) ?? '',
          managerOrgRole: mgr?.orgRole ?? 'team_manager',
          seniorManagerUid: mgr?.seniorManagerUid ?? (data.seniorManagerUid as string) ?? null,
          createdAt: data.createdAt?.toDate
            ? data.createdAt.toDate().toISOString()
            : data.createdAt || null,
          updatedAt: data.updatedAt?.toDate
            ? data.updatedAt.toDate().toISOString()
            : data.updatedAt || null,
          concludedAt: data.concludedAt?.toDate
            ? data.concludedAt.toDate().toISOString()
            : typeof data.concludedAt === 'string'
              ? data.concludedAt
              : null
        })
      }
    })
  }

  // 5. Calcul des totaux par statut + sommes des montants par statut (values)
  // RÈGLE §7A : total = prospection + négociation + conclues filtrées par période
  // Les conclues hors-période (encore en Firestore pendant J+3) ne comptent pas dans le total
  const counts: PipelineStatusBucket = { prospection: 0, negociation: 0, conclue: 0, perdue: 0, other: 0, total: 0 }
  const lineCounts: PipelineStatusBucket = { prospection: 0, negociation: 0, conclue: 0, perdue: 0, other: 0, total: 0 }
  const values: PipelineStatusBucket = { prospection: 0, negociation: 0, conclue: 0, perdue: 0, other: 0, total: 0 }
  allItems.forEach((it) => {
    const st = (it.status as CanonicalPipelineStatus) || 'other'
    const amt = typeof it.amount === 'number' ? it.amount : Number(it.amount) || 0
    const lines = getItemLineCount(it as { lineCount?: unknown })
    if (st === 'prospection') {
      counts.prospection++
      lineCounts.prospection += lines
      values.prospection += amt
    } else if (st === 'negociation') {
      counts.negociation++
      lineCounts.negociation += lines
      values.negociation += amt
    } else if (st === 'conclue') {
      if (isConcludedInPeriod(it.concludedAt ?? it.updatedAt)) {
        counts.conclue++
        lineCounts.conclue += lines
        values.conclue += amt
      }
      // Les conclues hors-période sont exclues du total (elles sont en attente de migration J+3)
    } else if (st === 'perdue') {
      counts.perdue = (counts.perdue || 0) + 1
      lineCounts.perdue = (lineCounts.perdue || 0) + lines
      values.perdue = (values.perdue || 0) + amt
    } else {
      counts.other++
      lineCounts.other += lines
      values.other += amt
    }
  })
  // Recalcul du total : somme des statuts actifs + conclues filtrées par période (+ other)
  counts.total = counts.prospection + counts.negociation + counts.conclue + counts.other
  lineCounts.total = lineCounts.prospection + lineCounts.negociation + lineCounts.conclue + lineCounts.other
  values.total = values.prospection + values.negociation + values.conclue + values.other

  // Tri plus récent en premier
  allItems.sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt as string).getTime() : 0
    const tb = b.createdAt ? new Date(b.createdAt as string).getTime() : 0
    return tb - ta
  })

  // Liste des Team Managers opérationnels pour le décompte des commerciaux actifs
  const teamManagersDocs = filteredManagersDocs.filter(
    (d) => (d.data().orgRole || 'team_manager') === 'team_manager'
  )
  const teamManagerUids = teamManagersDocs.map((d) => d.id)

  // Source de vérité : compter les commerciaux actifs sous contrat (team_accesses) pour chaque Team Manager
  const activeSalespeopleByManager: Record<string, number> = {}
  for (const uid of teamManagerUids) {
    activeSalespeopleByManager[uid] = 0
  }

  for (let i = 0; i < teamManagerUids.length; i += CHUNK_SIZE) {
    const chunk = teamManagerUids.slice(i, i + CHUNK_SIZE)
    const accessSnap = await adminDb
      .collection('team_accesses')
      .where('managerUid', 'in', chunk)
      .get()

    accessSnap.docs.forEach((doc) => {
      const data = doc.data()
      if (data.role === 'support_agent' || data.status === 'promoted') return
      const mUid = data.managerUid
      if (mUid && activeSalespeopleByManager[mUid] != null) {
        activeSalespeopleByManager[mUid]++
      }
    })
  }

  let totalSalespeopleCount = 0
  for (const count of Object.values(activeSalespeopleByManager)) {
    totalSalespeopleCount += count
  }

  // Verrouillage de la devise officielle de l'organisation
  let orgCurrency = 'XAF'
  try {
    const orgDocSnap = await adminDb.collection('organisations').doc(orgCode).get()
    if (orgDocSnap.exists) {
      const orgData = orgDocSnap.data()
      const orgCountry = ((orgData?.country as string) || 'CM').toUpperCase() as CountryCode
      orgCurrency = (orgData?.currency as string) || COUNTRY_CURRENCIES[orgCountry] || 'XAF'
    }
  } catch (err) {
    console.warn('[pipeline-org.service] Impossible de lire la devise org:', err)
  }

  // Liste des managers retournés pour la navigation et le filtrage :
  // - Pour un Executive : afficher UNIQUEMENT les Coordinateurs (Senior Managers, isSenior: true).
  //   L'Executive ne filtre pas les Superviseurs (Team Managers), il n'a aucun lien direct avec eux.
  //   L'Executive lui-même (et tout profil executive) ne figure JAMAIS dans cette liste.
  //   S'il est rattaché à un segment, seuls les Coordinateurs de son segment sont retournés.
  // - Pour un Coordinateur (Senior Manager) : afficher uniquement les Superviseurs (Team Managers) de son segment.
  const targetManagerUidSet = new Set(targetManagerUids)
  const relevantManagersDocs = filteredManagersDocs.filter((d) => {
    const dData = d.data()
    const mRole = dData.orgRole || 'team_manager'
    // RÈGLE ABSOLUE : Un Executive ne figure JAMAIS dans la liste des managers opérationnels
    if (mRole === 'executive' || d.id === callerUid) return false
    if (isCallerExecutive) {
      if (mRole !== 'senior_manager') return false
      if (callerSegment && !isDirectionSegmentName(callerSegment)) {
        const matchesOwn = matchesSegment(getDocDisplaySegment(dData))
        const interims = Array.isArray(dData.interimSegments) ? dData.interimSegments : []
        const matchesInterim = interims.some((it: any) =>
          matchesSegment(it?.displaySegment || (it?.zone && it?.segment ? `${it.segment} (${it.zone})` : it?.segment))
        )
        if (!matchesOwn && !matchesInterim) return false
      }
      return true
    }
    if (isObservingInterim) {
      return mRole !== 'senior_manager' && targetManagerUidSet.has(d.id)
    }
    return mRole !== 'senior_manager' && dData.seniorManagerUid === callerUid
  })

  const managersWithStats = relevantManagersDocs.map((d) => {
    const data = d.data()
    const mRole = data.orgRole || 'team_manager'
    const isSm = mRole === 'senior_manager'

    // Pour un Senior Manager, son pipeline regroupe ses Team Managers subordonnés
    const managerItems = isSm
      ? allItems.filter((i) => {
        const itemMgr = managersMap[i.managerUid as string]
        return i.managerUid === d.id || (itemMgr && itemMgr.seniorManagerUid === d.id)
      })
      : allItems.filter((i) => i.managerUid === d.id)

    const zone = data.zone || null
    const displaySegment = data.displaySegment || (zone && data.segment ? `${data.segment} (${zone})` : (data.segment || null))
    const rawInterims = Array.isArray(data.interimSegments) ? data.interimSegments : []
    const interimSegments = rawInterims
      .filter((it: any) => it && it.segment)
      .map((it: any) => ({
        segment: it.segment as string,
        zone: (it.zone as string | null) ?? null,
        displaySegment:
          (it.displaySegment as string | null) ||
          (it.zone && it.segment ? `${it.segment} (${it.zone})` : (it.segment as string))
      }))

    return {
      uid: d.id,
      name: data.displayName || data.name || data.email || (data.orgRole === 'senior_manager' ? 'Coordinateur' : 'Superviseur'),
      email: data.email || '',
      orgRole: mRole,
      segment: data.segment || null,
      zone: zone,
      displaySegment: displaySegment,
      interimSegments,
      isSenior: isSm,
      isCurrent: false,
      seniorManagerUid: data.seniorManagerUid || null,
      stats: {
        prospection: managerItems.filter((i) => i.status === 'prospection').length,
        negociation: managerItems.filter((i) => i.status === 'negociation').length,
        conclue: managerItems.filter(
          (i) => i.status === 'conclue' && isConcludedInPeriod(i.concludedAt ?? i.updatedAt)
        ).length,
        other: managerItems.filter((i) => i.status === 'other').length,
        prospectionLines: managerItems
          .filter((i) => i.status === 'prospection')
          .reduce((sum, i) => sum + getItemLineCount(i as { lineCount?: unknown }), 0),
        negociationLines: managerItems
          .filter((i) => i.status === 'negociation')
          .reduce((sum, i) => sum + getItemLineCount(i as { lineCount?: unknown }), 0),
        concludedLines: managerItems
          .filter((i) => i.status === 'conclue' && isConcludedInPeriod(i.concludedAt ?? i.updatedAt))
          .reduce((sum, i) => sum + getItemLineCount(i as { lineCount?: unknown }), 0),
        get total() {
          return (
            managerItems.filter((i) => i.status === 'prospection').length +
            managerItems.filter((i) => i.status === 'negociation').length +
            managerItems.filter(
              (i) => i.status === 'conclue' && isConcludedInPeriod(i.concludedAt ?? i.updatedAt)
            ).length +
            managerItems.filter((i) => i.status === 'other').length
          )
        },
        supervisorsCount: isSm
          ? filteredManagersDocs.filter(
              (tm) =>
                (tm.data().orgRole || 'team_manager') === 'team_manager' &&
                tm.data().seniorManagerUid === d.id
            ).length
          : 0,
        salespeopleCount: isSm
          ? filteredManagersDocs
            .filter((tm) => tm.data().seniorManagerUid === d.id)
            .reduce((sum, tm) => sum + (activeSalespeopleByManager[tm.id] ?? 0), 0)
          : (activeSalespeopleByManager[d.id] ?? 0)
      }
    }
  })

  const allSegmentsSet = new Set<string>()
  filteredManagersDocs.forEach((d) => {
    const s = d.data().segment
    if (s && typeof s === 'string' && s.trim()) {
      allSegmentsSet.add(s.trim())
    }
  })
  const availableSegments = Array.from(allSegmentsSet).sort((a, b) => a.localeCompare(b, 'fr'))

  return {
    items: allItems,
    managers: managersWithStats,
    counts,
    lineCounts,
    values,
    hasMore,
    totalFetched: allItems.length,
    orgCode,
    availableSegments,
    totalSalespeopleCount,
    totalSupervisorsCount: teamManagersDocs.length,
    currency: orgCurrency
  }
}
