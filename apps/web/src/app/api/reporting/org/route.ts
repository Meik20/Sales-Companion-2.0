import { NextRequest, NextResponse } from 'next/server'
import { getCurrentCycleContext, getMonthPeriodInfo, getOrgMonthPeriod } from '@/lib/monthly-cycle'
import { normalizePipelineStatus as normalizeStatus, calculateAttainmentRate, getItemLineCount } from '@/lib/pipeline-metrics'
import { resolveCallerSegmentAccess, matchesOrgSegment } from '@/lib/org-scope'
import { COUNTRY_CURRENCIES, type CountryCode } from '@sales-companion/shared'

export const dynamic = 'force-dynamic'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * GET /api/reporting/org
 * Retourne les KPIs consolidés de l'organisation pour le Senior Manager.
 * Agrège les pipelines de tous les managers partageant le même orgCode.
 */
export async function GET(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdmin()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

    const decoded = await adminAuth.verifyIdToken(token)
    const callerDoc = await adminDb.collection('users').doc(decoded.uid).get()
    const callerData = callerDoc.data()
    if (!callerDoc.exists || !callerData)
      return NextResponse.json({ error: 'Utilisateur introuvable' }, { status: 404 })
    if (
      callerData.role !== 'manager' ||
      (callerData.orgRole !== 'senior_manager' && callerData.orgRole !== 'executive')
    ) {
      return NextResponse.json(
        { error: 'Accès réservé au Senior Manager ou à la Direction' },
        { status: 403 }
      )
    }

    const orgCode = callerData.orgCode
    if (!orgCode) {
      return NextResponse.json({ error: 'Aucun code organisation trouvé' }, { status: 404 })
    }

    const orgDoc = await adminDb.collection('organisations').doc(orgCode).get()
    const orgData = orgDoc.data()
    const orgCountry = (orgData?.country as string) || (callerData.country as string) || null
    const orgCurrency =
      (orgData?.currency as string) ||
      (orgCountry ? COUNTRY_CURRENCIES[orgCountry as CountryCode] : undefined) ||
      null

    const { searchParams } = new URL(request.url)
    const reqPeriod = searchParams.get('period')
    const reqFrom = searchParams.get('from')
    const reqTo = searchParams.get('to')
    const reqSegment = searchParams.get('segment')

    // Période par défaut : mois de l'organisation dans son fuseau horaire (jamais UTC brut)
    let activeMonthPeriod = reqPeriod || getOrgMonthPeriod(orgCountry)
    let periodBounds: { start: Date; end: Date } | null = null

    if (reqFrom || reqTo) {
      const start = reqFrom
        ? new Date(reqFrom.length === 10 ? `${reqFrom}T00:00:00.000` : reqFrom)
        : new Date('1970-01-01T00:00:00.000')
      const end = reqTo
        ? new Date(reqTo.length === 10 ? `${reqTo}T23:59:59.999` : reqTo)
        : new Date('2099-12-31T23:59:59.999')
      if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
        periodBounds = { start, end }
      }
      if (reqFrom && reqFrom.length >= 7) {
        activeMonthPeriod = reqFrom.slice(0, 7)
      } else if (reqTo && reqTo.length >= 7) {
        activeMonthPeriod = reqTo.slice(0, 7)
      }
    } else if (activeMonthPeriod) {
      const parts = activeMonthPeriod.split('-').map(Number)
      if (parts[0] && parts[1]) {
        periodBounds = {
          start: new Date(parts[0], parts[1] - 1, 1, 0, 0, 0, 0),
          end: new Date(parts[0], parts[1], 0, 23, 59, 59, 999)
        }
      }
    }

    const isConcludedInPeriod = (item: any): boolean => {
      if (!periodBounds) return true
      const rawDate =
        item.concludedAt?.toDate?.() ??
        (item.concludedAt ? new Date(item.concludedAt) : null) ??
        item.updatedAt?.toDate?.() ??
        (item.updatedAt ? new Date(item.updatedAt) : null)
      if (!rawDate) return false
      const d = rawDate instanceof Date ? rawDate : new Date(rawDate)
      return !isNaN(d.getTime()) && d >= periodBounds.start && d <= periodBounds.end
    }

    // 1. Récupérer tous les managers de l'org
    const managersSnap = await adminDb
      .collection('users')
      .where('orgCode', '==', orgCode)
      .where('role', '==', 'manager')
      .get()

    const callerSegment =
      callerData.displaySegment ||
      (callerData.zone && callerData.segment
        ? `${callerData.segment} (${callerData.zone})`
        : callerData.segment) ||
      null
    const callerOrgRole = callerData.orgRole || 'team_manager'
    const isCallerExecutive = callerOrgRole === 'executive'

    const allSegmentsSet = new Set<string>()
    managersSnap.docs.forEach((d) => {
      const s = d.data().segment
      if (s && typeof s === 'string' && s.trim()) {
        allSegmentsSet.add(s.trim())
      }
    })
    const availableSegments = Array.from(allSegmentsSet).sort((a, b) => a.localeCompare(b, 'fr'))

    // Résolution et contrôle strict du segment d'observation
    const segmentAccess = resolveCallerSegmentAccess({
      callerOrgRole,
      callerSegment,
      callerSegments: Array.isArray(callerData.segments) ? callerData.segments : null,
      callerInterimSegments: Array.isArray(callerData.interimSegments) ? callerData.interimSegments : null,
      requestedSegment: reqSegment
    })
    if (!segmentAccess.ok) {
      return NextResponse.json({ error: segmentAccess.error }, { status: segmentAccess.status })
    }

    const targetSegment = segmentAccess.targetSegment
    const isDirectionSegment = segmentAccess.isDirectionScope
    const matchesTargetSegment = (seg?: string | null) => matchesOrgSegment(seg, targetSegment)
    const isObservingInterim = segmentAccess.isObservingInterim

    const interimSeniorUids = new Set<string>()
    if (!isCallerExecutive && isObservingInterim) {
      managersSnap.docs.forEach((sm) => {
        const smData = sm.data()
        if ((smData.orgRole || 'team_manager') === 'senior_manager') {
          const smDisplaySeg =
            smData.displaySegment ||
            (smData.zone && smData.segment ? `${smData.segment} (${smData.zone})` : smData.segment)
          if (matchesTargetSegment(smDisplaySeg)) {
            interimSeniorUids.add(sm.id)
          }
        }
      })
    }

    const filteredManagersDocs = managersSnap.docs.filter((d) => {
      const mData = d.data()
      const mRole = mData.orgRole || 'team_manager'
      const mDisplaySeg =
        mData.displaySegment ||
        (mData.zone && mData.segment ? `${mData.segment} (${mData.zone})` : mData.segment)
      if (mRole === 'executive') return false
      if (!isCallerExecutive) {
        if (isObservingInterim) {
          return (
            matchesTargetSegment(mDisplaySeg) ||
            Boolean(mData.seniorManagerUid && interimSeniorUids.has(mData.seniorManagerUid))
          )
        }
        return d.id === decoded.uid || mData.seniorManagerUid === decoded.uid
      }
      if (isDirectionSegment) return true
      return (
        matchesTargetSegment(mDisplaySeg) ||
        (mData.seniorManagerUid &&
          managersSnap.docs.some((sm) => {
            const smData = sm.data()
            const smDisplaySeg =
              smData.displaySegment ||
              (smData.zone && smData.segment ? `${smData.segment} (${smData.zone})` : smData.segment)
            return sm.id === mData.seniorManagerUid && matchesTargetSegment(smDisplaySeg)
          }))
      )
    })

    const managerUids = filteredManagersDocs.map((d) => d.id)
    const managersMap: Record<
      string,
      { name: string; email: string; orgRole: string; isSenior: boolean; segment?: string | null; seniorManagerUid?: string | null }
    > = {}
    filteredManagersDocs.forEach((d) => {
      const m = d.data()
      managersMap[d.id] = {
        name: m.displayName || m.name || m.email || (m.orgRole === 'senior_manager' ? 'Coordinateur' : 'Superviseur'),
        email: m.email || '',
        orgRole: m.orgRole || 'team_manager',
        isSenior: m.orgRole === 'senior_manager',
        segment: m.segment || null,
        seniorManagerUid: m.seniorManagerUid || null
      }
    })

    if (managerUids.length === 0) {
      return NextResponse.json({
        orgCode,
        currency: orgCurrency,
        managers: [],
        globalCounts: { prospection: 0, negociation: 0, conclue: 0, total: 0 },
        topPerformers: [],
        conversionRate: 0,
        recentActivity: []
      })
    }

    // 2. Agréger les opportunités (pipeline actif + clients archivés) par batch de 10 pour Firestore
    const allItems: any[] = []
    const seenOrgItemIds = new Set<string>()
    const chunks: string[][] = []
    for (let i = 0; i < managerUids.length; i += 10) {
      chunks.push(managerUids.slice(i, i + 10))
    }

    await Promise.all(
      chunks.map(async (chunk) => {
        const [snap, clientSnap] = await Promise.all([
          adminDb.collection('pipeline').where('managerUid', 'in', chunk).get(),
          adminDb.collection('clients').where('managerUid', 'in', chunk).get().catch(() => ({ docs: [] as any[] }))
        ])

        snap.docs.forEach((d) => {
          const data = d.data()
          // Strict multi-tenant guard: si la fiche a un orgCode explicite, il doit correspondre à celui de l'organisation
          if (data.orgCode && data.orgCode !== orgCode) {
            return
          }
          if (targetSegment && !isDirectionSegment && (data.segment || data.displaySegment) && !matchesTargetSegment(data.segment) && !matchesTargetSegment(data.displaySegment)) {
            return
          }
          if (!seenOrgItemIds.has(d.id)) {
            seenOrgItemIds.add(d.id)
            allItems.push({ id: d.id, ...data, orgCode: data.orgCode || orgCode })
          }
        })

        clientSnap.docs.forEach((d) => {
          const data = d.data()
          if (data.orgCode && data.orgCode !== orgCode) {
            return
          }
          if (targetSegment && !isDirectionSegment && (data.segment || data.displaySegment) && !matchesTargetSegment(data.segment) && !matchesTargetSegment(data.displaySegment)) {
            return
          }
          const origId = data.pipelineItemId || d.id.replace(/^client_/, '')
          if (!seenOrgItemIds.has(origId)) {
            seenOrgItemIds.add(origId)
            allItems.push({
              id: origId,
              ...data,
              status: 'conclue',
              concludedAt: data.concludedAt,
              amount: typeof data.amount === 'number' ? data.amount : Number(data.amount) || 0,
              orgCode: data.orgCode || orgCode
            })
          }
        })
      })
    )

    // 3. Comptes globaux et montants
    // total est recalculé après la boucle (prospection + négociation + conclues filtrées par période)
    const globalCounts = { prospection: 0, negociation: 0, conclue: 0, perdue: 0, total: 0 }
    const globalLineCounts = { prospection: 0, negociation: 0, conclue: 0, perdue: 0, total: 0 }
    let totalConcludedAmount = 0
    let totalPipelineValue = 0
    let totalLostAmount = 0
    const lossReasonsSummary: Record<string, number> = {}

    for (const item of allItems) {
      const ns = normalizeStatus(item.status ?? '')
      const amt = typeof item.amount === 'number' ? item.amount : Number(item.amount) || 0
      const lines = getItemLineCount(item)
      if (ns === 'conclue') {
        if (isConcludedInPeriod(item)) {
          globalCounts.conclue++
          globalLineCounts.conclue += lines
          totalConcludedAmount += amt
        }
      } else if (ns === 'prospection') {
        globalCounts.prospection++
        globalLineCounts.prospection += lines
        totalPipelineValue += amt
      } else if (ns === 'negociation') {
        globalCounts.negociation++
        globalLineCounts.negociation += lines
        totalPipelineValue += amt
      } else if (ns === 'perdue') {
        globalCounts.perdue++
        globalLineCounts.perdue += lines
        totalLostAmount += amt
        const r = (item.lossReason as string) || 'other'
        lossReasonsSummary[r] = (lossReasonsSummary[r] || 0) + 1
      }
    }

    // Recalcul du total : prospection + négociation + conclues filtrées par période
    // (exclut les conclues hors-période encore en Firestore pendant le J+3)
    globalCounts.total = globalCounts.prospection + globalCounts.negociation + globalCounts.conclue
    globalLineCounts.total = globalLineCounts.prospection + globalLineCounts.negociation + globalLineCounts.conclue

    // 4. Stats et CA par manager
    const statsByManager: Record<
      string,
      {
        prospection: number
        negociation: number
        conclue: number
        perdue: number
        total: number
        prospectionLines: number
        negociationLines: number
        concludedLines: number
        concludedAmount: number
      }
    > = {}
    for (const uid of managerUids) {
      statsByManager[uid] = {
        prospection: 0,
        negociation: 0,
        conclue: 0,
        perdue: 0,
        total: 0,
        prospectionLines: 0,
        negociationLines: 0,
        concludedLines: 0,
        concludedAmount: 0
      }
    }
    for (const item of allItems) {
      const uid = item.managerUid
      if (uid && statsByManager[uid]) {
        const ns = normalizeStatus(item.status ?? '')
        const lines = getItemLineCount(item)
        if (ns === 'conclue') {
          if (isConcludedInPeriod(item)) {
            statsByManager[uid].conclue++
            statsByManager[uid].concludedLines += lines
            const amt = typeof item.amount === 'number' ? item.amount : Number(item.amount) || 0
            statsByManager[uid].concludedAmount += amt
          }
        } else if (ns === 'prospection' || ns === 'negociation' || ns === 'perdue') {
          statsByManager[uid][ns]++
          if (ns === 'prospection') statsByManager[uid].prospectionLines += lines
          if (ns === 'negociation') statsByManager[uid].negociationLines += lines
        }
      }
    }
    // Recalcul du total par manager : cohérent avec globalCounts.total
    for (const uid of managerUids) {
      const s = statsByManager[uid]
      if (s) s.total = s.prospection + s.negociation + s.conclue
    }

    // 5. Récupérer les objectifs (teamTargets) pour tous les Team Managers du segment (hors Senior Manager) sur le mois en cours
    // RÈGLE PYRAMIDALE : La source de vérité est l'ensemble des commerciaux actifs sous contrat de chaque Team Manager
    const teamManagerUids = managerUids.filter((uid) => !managersMap[uid]?.isSenior && managersMap[uid]?.orgRole !== 'executive')
    const targetsByManager: Record<string, { targetVolume: number; targetValue: number }> = {}
    let orgTargetVolume = 0
    let orgTargetValue = 0
    // Période active ciblée (par défaut mois civil M en cours, ou période historique demandée)
    const currentMonthPeriod = activeMonthPeriod

    try {
      const targetChunks: string[][] = []
      for (let i = 0; i < teamManagerUids.length; i += 30) {
        targetChunks.push(teamManagerUids.slice(i, i + 30))
      }

      // Récupérer les membres actifs sous contrat pour chaque Team Manager (exclure support_agent et promus)
      const activeMemberIdsByManager: Record<string, Set<string>> = {}
      for (const uid of teamManagerUids) {
        activeMemberIdsByManager[uid] = new Set<string>()
      }

      await Promise.all(
        targetChunks.map(async (c) => {
          const snap = await adminDb.collection('team_accesses').where('managerUid', 'in', c).get()
          snap.docs.forEach((d) => {
            const data = d.data()
            if (data.role === 'support_agent' || data.status === 'promoted') return
            const mUid = data.managerUid
            if (mUid && activeMemberIdsByManager[mUid]) {
              activeMemberIdsByManager[mUid].add(d.id)
              if (data.firebaseUid) activeMemberIdsByManager[mUid].add(data.firebaseUid)
              if (data.activatedUid) activeMemberIdsByManager[mUid].add(data.activatedUid)
              if (data.memberId) activeMemberIdsByManager[mUid].add(data.memberId)
            }
          })
        })
      )

      await Promise.all(
        targetChunks.map(async (c) => {
          const snap = await adminDb.collection('teamTargets').where('managerUid', 'in', c).get()
          snap.docs.forEach((doc) => {
            const d = doc.data()
            // Filtre strict : ne retenir que les objectifs correspondant strictement au mois actif M
            if (!d.period || d.period !== currentMonthPeriod) return

            const mUid = d.managerUid
            // Source de vérité : vérifier que le commercial fait partie des membres actifs sous contrat
            if (!mUid || !d.memberId || !activeMemberIdsByManager[mUid]?.has(d.memberId)) return

            if (!targetsByManager[mUid]) {
              targetsByManager[mUid] = { targetVolume: 0, targetValue: 0 }
            }
            if (typeof d.targetVolume === 'number' && d.targetVolume > 0) {
              targetsByManager[mUid].targetVolume += d.targetVolume
              orgTargetVolume += d.targetVolume
            }
            if (typeof d.targetValue === 'number' && d.targetValue > 0) {
              targetsByManager[mUid].targetValue += d.targetValue
              orgTargetValue += d.targetValue
            }
          })
        })
      )
    } catch (e) {
      console.warn('[reporting/org targets lookup]', e)
    }

    // 6. Top performers
    // - Pour un Responsable Exécutif : répertorier les Coordinateurs (Senior Managers) du segment avec stats et cibles consolidées
    // - Pour un Coordinateur : répertorier les Superviseurs (Team Managers) subordonnés
    const seniorManagerUids = managerUids.filter((uid) => managersMap[uid]?.isSenior)
    const topPerformers = isCallerExecutive
      ? seniorManagerUids
        .map((smUid) => {
          const subordinateTmUids = teamManagerUids.filter(
            (tmUid) => managersMap[tmUid]?.seniorManagerUid === smUid || tmUid === smUid
          )
          const smStats = {
            prospection: statsByManager[smUid]?.prospection ?? 0,
            negociation: statsByManager[smUid]?.negociation ?? 0,
            conclue: statsByManager[smUid]?.conclue ?? 0,
            perdue: statsByManager[smUid]?.perdue ?? 0,
            total: statsByManager[smUid]?.total ?? 0,
            prospectionLines: statsByManager[smUid]?.prospectionLines ?? 0,
            negociationLines: statsByManager[smUid]?.negociationLines ?? 0,
            concludedLines: statsByManager[smUid]?.concludedLines ?? 0,
            concludedAmount: statsByManager[smUid]?.concludedAmount ?? 0
          }
          let smTargetVolume = 0
          let smTargetValue = 0

          subordinateTmUids.forEach((tmUid) => {
            if (tmUid !== smUid) {
              const tmStats = statsByManager[tmUid]
              if (tmStats) {
                smStats.prospection += tmStats.prospection
                smStats.negociation += tmStats.negociation
                smStats.conclue += tmStats.conclue
                smStats.perdue += tmStats.perdue
                smStats.total += tmStats.total
                smStats.prospectionLines += tmStats.prospectionLines
                smStats.negociationLines += tmStats.negociationLines
                smStats.concludedLines += tmStats.concludedLines
                smStats.concludedAmount += tmStats.concludedAmount
              }
            }
            const tmTgt = targetsByManager[tmUid]
            if (tmTgt) {
              smTargetVolume += tmTgt.targetVolume
              smTargetValue += tmTgt.targetValue
            }
          })

          const volRate = calculateAttainmentRate(smStats.concludedLines, smTargetVolume)
          const valRate = calculateAttainmentRate(smStats.concludedAmount, smTargetValue)

          return {
            uid: smUid,
            name: managersMap[smUid]?.name || managersMap[smUid]?.email || 'Coordinateur',
            email: managersMap[smUid]?.email ?? '',
            orgRole: 'senior_manager',
            isSenior: true,
            stats: smStats,
            targetVolume: smTargetVolume > 0 ? smTargetVolume : null,
            targetValue: smTargetValue > 0 ? smTargetValue : null,
            volumeAttainmentRate: volRate,
            valueAttainmentRate: valRate
          }
        })
        .sort((a, b) => b.stats.conclue - a.stats.conclue || b.stats.concludedAmount - a.stats.concludedAmount)
      : teamManagerUids
        .map((uid) => {
          const mStats = statsByManager[uid] ?? {
            prospection: 0,
            negociation: 0,
            conclue: 0,
            total: 0,
            prospectionLines: 0,
            negociationLines: 0,
            concludedLines: 0,
            concludedAmount: 0
          }
          const mTgt = targetsByManager[uid] ?? { targetVolume: 0, targetValue: 0 }
          const volRate = calculateAttainmentRate(mStats.concludedLines, mTgt.targetVolume)
          const valRate = calculateAttainmentRate(mStats.concludedAmount, mTgt.targetValue)

          return {
            uid,
            name: managersMap[uid]?.name || managersMap[uid]?.email || 'Superviseur',
            email: managersMap[uid]?.email ?? '',
            orgRole: managersMap[uid]?.orgRole ?? 'team_manager',
            isSenior: false,
            stats: mStats,
            targetVolume: mTgt.targetVolume > 0 ? mTgt.targetVolume : null,
            targetValue: mTgt.targetValue > 0 ? mTgt.targetValue : null,
            volumeAttainmentRate: volRate,
            valueAttainmentRate: valRate
          }
        })
        .sort((a, b) => b.stats.conclue - a.stats.conclue || b.stats.concludedAmount - a.stats.concludedAmount)

    // 7. Taux de conversion global (conclus / total)
    const conversionRate =
      globalCounts.total > 0 ? Math.round((globalCounts.conclue / globalCounts.total) * 100) : 0

    // 8. Taux d'atteinte consolidés (volume mesuré en lignes conclues)
    const orgVolumeAttainment = calculateAttainmentRate(globalLineCounts.conclue, orgTargetVolume)
    const orgValueAttainment = calculateAttainmentRate(totalConcludedAmount, orgTargetValue)

    // 9. Activité récente (10 derniers prospects conclus avec résolution des noms)
    const recentCandidates = allItems
      .filter((i) => normalizeStatus(i.status ?? '') === 'conclue')
      .sort((a, b) => {
        const tA = a.updatedAt?.toDate?.()?.getTime?.() ?? a.updatedAt ?? 0
        const tB = b.updatedAt?.toDate?.()?.getTime?.() ?? b.updatedAt ?? 0
        return tB - tA
      })
      .slice(0, 10)

    // Résolution par lot des noms humains des membres assignés (AGENTS.md règle 13)
    const uidsToResolve = new Set<string>()
    for (const item of recentCandidates) {
      const assigned = item.assignedTo as string | undefined
      if (assigned && !item.memberName && !managersMap[assigned]) {
        uidsToResolve.add(assigned)
      }
    }

    const memberNamesMap = new Map<string, string>()
    if (uidsToResolve.size > 0) {
      try {
        const uidsArray = Array.from(uidsToResolve)
        const docRefs = uidsArray.map((id) => adminDb.collection('users').doc(id))
        for (let i = 0; i < docRefs.length; i += 100) {
          const chunk = docRefs.slice(i, i + 100)
          const snaps = await adminDb.getAll(...chunk)
          for (const snap of snaps) {
            if (snap.exists) {
              const uData = snap.data()
              const name = uData?.name || uData?.displayName || uData?.email || null
              if (name) {
                memberNamesMap.set(snap.id, name)
              }
            }
          }
        }
      } catch (err) {
        console.warn('[reporting/org] member name resolution fallback:', err)
      }
    }

    const recentActivity = recentCandidates.map((i) => {
      const assignedUid = i.assignedTo as string | undefined
      const resolvedName =
        i.memberName ||
        (assignedUid ? memberNamesMap.get(assignedUid) || managersMap[assignedUid]?.name : null) ||
        'Commercial'

      return {
        id: i.id,
        companyName: i.companyName || i.name || 'Prospect',
        managerUid: i.managerUid,
        managerName: managersMap[i.managerUid]?.name ?? 'Superviseur',
        memberName: resolvedName,
        updatedAt: i.updatedAt?.toDate?.()?.toISOString?.() ?? i.updatedAt ?? null
      }
    })

    const cycleContext = getCurrentCycleContext()
    const [selYear, selMonth] = activeMonthPeriod.split('-').map(Number)
    const selectedPeriodInfo =
      selYear && selMonth ? getMonthPeriodInfo(selYear, selMonth) : cycleContext.currentPeriod

    return NextResponse.json({
      orgCode,
      currency: orgCurrency,
      managers: topPerformers,
      globalCounts,
      globalLineCounts,
      conversionRate,
      totalConcludedAmount,
      totalPipelineValue,
      totalLostAmount,
      lossReasonsSummary,
      targets: {
        targetVolume: orgTargetVolume > 0 ? orgTargetVolume : null,
        targetValue: orgTargetValue > 0 ? orgTargetValue : null,
        volumeRealized: globalLineCounts.conclue,
        valueRealized: totalConcludedAmount,
        volumeAttainmentRate: orgVolumeAttainment,
        valueAttainmentRate: orgValueAttainment
      },
      monthlyCycle: {
        ...cycleContext,
        currentPeriod: selectedPeriodInfo
      },
      availableSegments,
      recentActivity,
      totalManagers: isCallerExecutive ? seniorManagerUids.length : teamManagerUids.length
    })
  } catch (err: any) {
    console.error('GET /api/reporting/org error:', err)
    return NextResponse.json({ error: err.message || 'Erreur serveur' }, { status: 500 })
  }
}
