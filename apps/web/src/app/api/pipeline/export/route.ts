export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { hasActivePaidManagerAccess } from '@/lib/manager-access'
import { getOrgMonthPeriod } from '@/lib/monthly-cycle'
import { getItemLineCount } from '@/lib/pipeline-metrics'
import {
  resolveCallerSegmentAccess,
  resolveScopedOrgManagers,
  type OrgManagerScopeRecord
} from '@/lib/org-scope'
import { COUNTRY_CURRENCIES, type CountryCode } from '@sales-companion/shared'

async function getAdmin() {
  const { adminDb, adminAuth } = await import('@/lib/firebase-admin')
  return { adminDb, adminAuth }
}

/**
 * GET /api/pipeline/export
 *
 * Génère un fichier Excel (.xlsx) multi-onglets avec :
 *  - Onglet 1 : Synthèse par membre (Volume, Valeur, Objectifs, Taux de réalisation, Objectif Global)
 *  - Onglet 2 : Détail des prospects
 *
 * Query params:
 *  - memberId?: string   — filtre sur un membre précis
 *  - from?:    string    — ISO date début  (ex. "2026-01-01")
 *  - to?:      string    — ISO date fin    (ex. "2026-05-31")
 */
export async function GET(request: NextRequest) {
  try {
    const { adminDb, adminAuth } = await getAdmin()

    const token = request.headers.get('authorization')?.split(' ')[1]
    if (!token) return NextResponse.json({ message: 'Non authentifié' }, { status: 401 })

    let callerUid: string
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      callerUid = decoded.uid
    } catch {
      return NextResponse.json({ message: 'Token invalide' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const memberId = searchParams.get('memberId') || null
    const managerId = searchParams.get('managerId') || null
    const requestedSegment = searchParams.get('segment') || null
    const fromDate = searchParams.get('from') ? new Date(searchParams.get('from')!) : null
    const toDate = searchParams.get('to') ? new Date(searchParams.get('to')! + 'T23:59:59Z') : null

    // ── Detect caller role ──────────────────────────────────────────────────
    const callerDoc = await adminDb.collection('users').doc(callerUid).get()
    const callerData = callerDoc.data()
    const callerRole: string = callerData?.role ?? ''
    if (callerRole === 'manager' && !hasActivePaidManagerAccess(callerData)) {
      return NextResponse.json(
        { message: 'Un abonnement Manager actif et vérifié est requis.' },
        { status: 403 }
      )
    }

    // ══════════════════════════════════════════════════════════════════════
    // MODE INDÉPENDANT — export du pipeline personnel uniquement
    // ══════════════════════════════════════════════════════════════════════
    if (callerRole === 'independent') {
      const MONTHS_FR_IND = [
        'Jan',
        'Fév',
        'Mar',
        'Avr',
        'Mai',
        'Juin',
        'Juil',
        'Août',
        'Sep',
        'Oct',
        'Nov',
        'Déc'
      ]

      // Fetch du pipeline personnel et des clients archivés
      const [ownSnap, ownClientsSnap] = await Promise.all([
        adminDb.collection('pipeline').where('userId', '==', callerUid).get(),
        adminDb.collection('clients').where('assignedTo', '==', callerUid).get()
      ])

      type IndItem = {
        id: string
        companyName?: string
        status?: string
        companyCity?: string
        companySector?: string
        companyPhone?: string
        companyEmail?: string
        note?: string
        notes?: string
        nextFollowUp?: string
        amount?: number
        createdAt?: string | null
      }

      const seenInd = new Set<string>()
      let ownItems: IndItem[] = []

      ownSnap.docs.forEach((doc) => {
        seenInd.add(doc.id)
        const d = doc.data()
        ownItems.push({
          id: doc.id,
          companyName: d.companyName,
          status: d.status,
          companyCity: d.companyCity,
          companySector: d.companySector,
          companyPhone: d.companyPhone,
          companyEmail: d.companyEmail,
          note: d.note,
          notes: d.notes,
          nextFollowUp: d.nextFollowUp,
          amount: typeof d.amount === 'number' ? d.amount : undefined,
          createdAt: d.createdAt?.toDate?.()?.toISOString() ?? null
        })
      })

      ownClientsSnap.docs.forEach((doc) => {
        const d = doc.data()
        const origId = d.pipelineItemId || doc.id.replace(/^client_/, '')
        if (!seenInd.has(origId)) {
          seenInd.add(origId)
          ownItems.push({
            id: origId,
            companyName: d.companyName,
            status: 'conclue',
            companyCity: d.companyCity,
            companySector: d.companySector,
            companyPhone: d.companyPhone,
            companyEmail: d.companyEmail,
            note: d.note || d.notes,
            notes: d.notes,
            amount: typeof d.amount === 'number' ? d.amount : undefined,
            createdAt: d.concludedAt?.toDate?.()?.toISOString() ?? d.createdAt?.toDate?.()?.toISOString() ?? null
          })
        }
      })

      // Filtres date
      if (fromDate)
        ownItems = ownItems.filter((i) => i.createdAt && new Date(i.createdAt) >= fromDate)
      if (toDate) ownItems = ownItems.filter((i) => i.createdAt && new Date(i.createdAt) <= toDate)

      const normalizeStatusInd = (s?: string) => {
        if (!s) return ''
        if (['prospection', 'prospect'].includes(s)) return 'Prospection'
        if (['negociation', 'negotiation'].includes(s)) return 'Négociation'
        if (['conclue', 'conclusion'].includes(s)) return 'Conclue'
        return s
      }

      // Période lisible format court (ex. "1 - 26 Nov 2026")
      const now = new Date()
      let periodLabel = `${MONTHS_FR_IND[now.getMonth()]} ${now.getFullYear()}`
      if (fromDate && toDate) {
        const fDay = String(fromDate.getDate())
        const tDay = String(toDate.getDate())
        const fMonth = MONTHS_FR_IND[fromDate.getMonth()]
        const tMonth = MONTHS_FR_IND[toDate.getMonth()]
        const fYear = fromDate.getFullYear()
        const tYear = toDate.getFullYear()

        if (fromDate.toDateString() === toDate.toDateString()) {
          periodLabel = `${fDay} ${fMonth} ${fYear}`
        } else if (
          fromDate.getDate() === 1 &&
          toDate.getDate() === new Date(fYear, fromDate.getMonth() + 1, 0).getDate() &&
          fromDate.getMonth() === toDate.getMonth() &&
          fYear === tYear
        ) {
          periodLabel = `${fMonth} ${fYear}`
        } else if (fYear === tYear && fromDate.getMonth() === toDate.getMonth()) {
          periodLabel = `${fDay} - ${tDay} ${tMonth} ${fYear}`
        } else if (fYear === tYear) {
          periodLabel = `${fDay} ${fMonth} - ${tDay} ${tMonth} ${fYear}`
        } else {
          periodLabel = `${fDay} ${fMonth} ${fYear} - ${tDay} ${tMonth} ${tYear}`
        }
      } else if (fromDate) {
        periodLabel = `${String(fromDate.getDate())} ${MONTHS_FR_IND[fromDate.getMonth()]} ${fromDate.getFullYear()}`
      } else if (toDate) {
        periodLabel = `${String(toDate.getDate())} ${MONTHS_FR_IND[toDate.getMonth()]} ${toDate.getFullYear()}`
      }

      // Statistiques globales
      const total = ownItems.length
      const prospection = ownItems.filter(
        (i) => normalizeStatusInd(i.status) === 'Prospection'
      ).length
      const negociation = ownItems.filter(
        (i) => normalizeStatusInd(i.status) === 'Négociation'
      ).length
      const conclue = ownItems.filter((i) => normalizeStatusInd(i.status) === 'Conclue').length
      const revenue = ownItems
        .filter((i) => normalizeStatusInd(i.status) === 'Conclue')
        .reduce((s, i) => s + (i.amount ?? 0), 0)
      const convRate = total > 0 ? Math.round((conclue / total) * 100) : 0

      const ExcelJSInd = (await import('exceljs')).default
      const wbInd = new ExcelJSInd.Workbook()
      wbInd.creator = 'Sales Companion'
      wbInd.created = new Date()

      const COLOR_HDR = '1A3A5C'
      const COLOR_SUB = '1E4976'
      const COLOR_EVEN = 'F0F4FA'
      const COLOR_PROS = 'DBEAFE'
      const COLOR_NEG = 'FEF9C3'
      const COLOR_CON = 'DCFCE7'

      // ── ONGLET 1 : SYNTHÈSE ──────────────────────────────────────────────
      const sumSh = wbInd.addWorksheet('Synthèse', { pageSetup: { fitToPage: true } })

      const titleRowInd = sumSh.addRow(['RAPPORT PIPELINE INDÉPENDANT'])
      titleRowInd.font = { name: 'Calibri', bold: true, size: 16, color: { argb: 'FFFFFFFF' } }
      titleRowInd.alignment = { vertical: 'middle', horizontal: 'center' }
      sumSh.mergeCells('A1:F1')
      titleRowInd.height = 36
      titleRowInd.getCell(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: `FF${COLOR_HDR}` }
      }

      const metaRowInd = sumSh.addRow([`Période : ${periodLabel}`, '', '', '', '', ''])
      metaRowInd.font = { name: 'Calibri', italic: true, size: 11, color: { argb: 'FF64748B' } }
      metaRowInd.alignment = { horizontal: 'center' }
      sumSh.mergeCells('A2:F2')
      metaRowInd.height = 20

      sumSh.addRow([])

      const hdrRow = sumSh.addRow([
        'Total',
        'Prospection',
        'Négociation',
        'Conclue',
        'Taux conversion',
        "Chiffre d'affaires"
      ])
      hdrRow.height = 28
      hdrRow.eachCell((cell) => {
        cell.font = { name: 'Calibri', bold: true, size: 11, color: { argb: 'FFFFFFFF' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${COLOR_SUB}` } }
        cell.alignment = { vertical: 'middle', horizontal: 'center' }
        cell.border = { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } }
      })

      const dataRow = sumSh.addRow([
        total,
        prospection,
        negociation,
        conclue,
        `${convRate} %`,
        revenue
      ])
      dataRow.height = 24
      dataRow.eachCell((cell, ci) => {
        cell.font = { name: 'Calibri', bold: true, size: 12 }
        cell.alignment = { vertical: 'middle', horizontal: 'center' }
        if (ci === 6) cell.numFmt = '#,##0'
      })

      sumSh.columns = [
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 12 },
        { width: 16 },
        { width: 20 }
      ]

      // ── ONGLET 2 : DÉTAIL ───────────────────────────────────────────────
      const detSh = wbInd.addWorksheet('Détail des prospects', {
        pageSetup: { fitToPage: true, orientation: 'landscape' }
      })

      const titleRowDet = detSh.addRow(['DÉTAIL DES PROSPECTS'])
      titleRowDet.font = { name: 'Calibri', bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
      titleRowDet.alignment = { vertical: 'middle', horizontal: 'center' }
      detSh.mergeCells('A1:J1')
      titleRowDet.height = 30
      titleRowDet.getCell(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: `FF${COLOR_HDR}` }
      }

      const colHeaders = [
        'Entreprise',
        'Statut',
        'Montant (XAF)',
        'Ville',
        'Secteur',
        'Téléphone',
        'Email',
        'Note',
        'Prochain suivi',
        "Date d'ajout"
      ]
      const hdrDetRow = detSh.addRow(colHeaders)
      hdrDetRow.height = 26
      hdrDetRow.eachCell((cell) => {
        cell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${COLOR_SUB}` } }
        cell.alignment = { vertical: 'middle', horizontal: 'center' }
        cell.border = { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } }
      })

      ownItems.forEach((item, idx) => {
        const ns = normalizeStatusInd(item.status)
        const rowData = [
          item.companyName ?? '',
          ns,
          item.amount ?? '',
          item.companyCity ?? '',
          item.companySector ?? '',
          item.companyPhone ?? '',
          item.companyEmail ?? '',
          item.notes ?? item.note ?? '',
          item.nextFollowUp ?? '',
          item.createdAt ? new Date(item.createdAt).toLocaleDateString('fr-FR') : ''
        ]
        const r = detSh.addRow(rowData)
        r.height = 20

        const bgColor =
          ns === 'Prospection'
            ? COLOR_PROS
            : ns === 'Négociation'
              ? COLOR_NEG
              : ns === 'Conclue'
                ? COLOR_CON
                : idx % 2 === 0
                  ? COLOR_EVEN
                  : 'FFFFFF'
        r.eachCell((cell, ci) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${bgColor}` } }
          cell.alignment = {
            vertical: 'middle',
            horizontal: ci === 3 ? 'right' : 'left',
            wrapText: ci === 8
          }
          cell.font = { name: 'Calibri', size: 10 }
          if (ci === 3 && typeof cell.value === 'number') cell.numFmt = '#,##0'
        })
      })

      detSh.columns = [
        { width: 26 },
        { width: 14 },
        { width: 16 },
        { width: 18 },
        { width: 18 },
        { width: 15 },
        { width: 24 },
        { width: 30 },
        { width: 16 },
        { width: 14 }
      ]
      detSh.views = [{ state: 'frozen', ySplit: 2, xSplit: 1 }]

      const bufInd = await wbInd.xlsx.writeBuffer()
      const todayInd = new Date().toISOString().slice(0, 10)
      const fnameInd = `pipeline_independant_${todayInd}.xlsx`

      return new NextResponse(Buffer.from(bufInd), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fnameInd}"`,
          'X-Content-Type-Options': 'nosniff'
        }
      })
    }
    // ══════════════════════════════════════════════════════════════════════
    // FIN MODE INDÉPENDANT — suite : logique manager
    // ══════════════════════════════════════════════════════════════════════

    const callerOrgRole: string = callerData?.orgRole ?? 'team_manager'
    const isSeniorManager = callerOrgRole === 'senior_manager'
    const isExecutive = callerOrgRole === 'executive'
    const isOrgView = isSeniorManager || isExecutive

    // ── Résolution du/des managerUid(s) actif(s) ──────────────────────────
    // • Team Manager   → uniquement son propre UID
    // • Senior Manager → uniquement ses Superviseurs (ou segment d'intérim autorisé)
    // • Executive      → Superviseurs du segment observé (ou toute l'organisation si Direction/ALL)
    const callerDisplaySegment =
      callerData?.displaySegment ||
      (callerData?.zone && callerData?.segment
        ? `${callerData.segment} (${callerData.zone})`
        : callerData?.segment) ||
      null

    let orgManagerUids: string[] = isOrgView ? [] : [callerUid]
    let exportScopeLabel = callerDisplaySegment ? callerDisplaySegment.toUpperCase() : 'ÉQUIPE' // libellé titre rapport
    let exportLevel: 'coordinators' | 'supervisors' | 'members' = isOrgView ? 'supervisors' : 'members'
    const tmMap = new Map<string, { uid: string; name: string; email: string; seniorManagerUid?: string | null }>()
    let scopedSeniorManagers: OrgManagerScopeRecord[] = []

    if (isOrgView) {
      const access = resolveCallerSegmentAccess({
        callerOrgRole,
        callerSegment: callerDisplaySegment,
        callerSegments: Array.isArray(callerData?.segments) ? callerData.segments : null,
        callerInterimSegments: Array.isArray(callerData?.interimSegments)
          ? callerData.interimSegments
          : null,
        requestedSegment
      })

      if (!access.ok) {
        return NextResponse.json({ message: access.error }, { status: access.status })
      }

      const orgCode: string = callerData?.orgCode ?? ''
      if (orgCode) {
        const orgManagersSnap = await adminDb
          .collection('users')
          .where('orgCode', '==', orgCode)
          .where('role', '==', 'manager')
          .get()

        const allOrgManagers: OrgManagerScopeRecord[] = orgManagersSnap.docs.map((d) => {
          const mData = d.data()
          const mDisplay =
            mData.displaySegment ||
            (mData.zone && mData.segment ? `${mData.segment} (${mData.zone})` : mData.segment) ||
            null
          return {
            uid: d.id,
            name: mData.name || mData.displayName || mData.email || 'Superviseur',
            email: mData.email || '',
            orgRole: mData.orgRole || 'team_manager',
            segment: mData.segment || null,
            displaySegment: mDisplay,
            seniorManagerUid: mData.seniorManagerUid || null
          }
        })

        const scoped = resolveScopedOrgManagers({
          allOrgManagers,
          callerUid,
          callerOrgRole,
          targetSegment: access.targetSegment,
          isDirectionScope: access.isDirectionScope,
          isObservingInterim: access.isObservingInterim,
          filterManagerId: managerId
        })

        scoped.teamManagers.forEach((tm) => {
          tmMap.set(tm.uid, {
            uid: tm.uid,
            name: tm.name,
            email: tm.email,
            seniorManagerUid: tm.seniorManagerUid || null
          })
        })

        scopedSeniorManagers = scoped.seniorManagers
        orgManagerUids = scoped.effectiveTeamManagerUids

        if (scoped.selectedFilterManager) {
          exportScopeLabel = scoped.selectedFilterManager.name.toUpperCase()
          exportLevel =
            scoped.selectedFilterManager.orgRole === 'senior_manager' ? 'supervisors' : 'members'
        } else if (isExecutive) {
          exportScopeLabel = access.isDirectionScope
            ? 'TOUS LES SEGMENTS'
            : (access.targetSegment || 'SEGMENT').toUpperCase()
          exportLevel = 'coordinators'
        } else {
          exportScopeLabel =
            access.isObservingInterim && access.targetSegment
              ? `${access.targetSegment.toUpperCase()} (INTÉRIM)`
              : (callerDisplaySegment || 'ÉQUIPES').toUpperCase()
          exportLevel = 'supervisors'
        }
      }
    }

    // Pour la logique qui suit, on conserve `managerUid` comme référence principale
    // (chemin Team Manager inchangé). Pour le Senior Manager on l'étend via orgManagerUids.
    const managerUid = callerUid

    // Un Access ID valide contient toujours '@' (ex: jdupont@monentreprise)
    const isValidAccessId = (v?: string | null) => !!(v && v.includes('@'))

    // ── Fetch team members (tous les membres des managers de scope) ─────────
    const membersMap = new Map<string, { name: string; accessId: string }>()

    // Firestore `in` accepte max 30 valeurs → on chunk
    const chunkArray = <T>(arr: T[], size: number): T[][] =>
      Array.from({ length: Math.ceil(arr.length / size) }, (_, i) =>
        arr.slice(i * size, i * size + size)
      )

    const memberUidChunks = chunkArray(orgManagerUids, 30)
    const supportAgentUids = new Set<string>()

    for (const chunk of memberUidChunks) {
      const membersSnap = await adminDb.collection('users').where('managerUid', 'in', chunk).get()
      membersSnap.docs.forEach((doc) => {
        const d = doc.data()
        // 🚨 IMPORTANT : Les agents de support ('support_agent') et les managers ne sont pas des commerciaux de terrain.
        // Ils ne doivent PAS figurer dans le rapport de performance des commerciaux.
        if (d.role === 'support_agent') {
          supportAgentUids.add(doc.id)
          return
        }
        if (d.role === 'manager' || d.role === 'admin' || d.role === 'senior_manager') {
          return
        }

        if (!membersMap.has(doc.id)) {
          membersMap.set(doc.id, {
            name: d.name || d.email || 'Commercial',
            accessId: isValidAccessId(d.accessId) ? d.accessId : ''
          })
        }
      })
    }

    // Fallback accessId depuis team_accesses
    try {
      for (const chunk of memberUidChunks) {
        const accessesSnap = await adminDb
          .collection('team_accesses')
          .where('managerUid', 'in', chunk)
          .get()
        accessesSnap.docs.forEach((doc) => {
          const ad = doc.data()
          if (ad.role === 'support_agent') {
            if (ad.firebaseUid) supportAgentUids.add(ad.firebaseUid)
            return
          }
          const validAccessId = isValidAccessId(ad.accessId)
            ? ad.accessId
            : isValidAccessId(doc.id)
              ? doc.id
              : null
          if (!validAccessId) return
          const fUid: string = ad.firebaseUid ?? ''
          if (fUid && membersMap.has(fUid) && !membersMap.get(fUid)!.accessId) {
            membersMap.get(fUid)!.accessId = validAccessId
          }
        })
      }
    } catch {
      /* ignore */
    }

    // ── Formatage de la période brute en libellé court (ex: "1 - 26 Nov 2026") ──
    const MONTHS_FR = [
      'Jan',
      'Fév',
      'Mar',
      'Avr',
      'Mai',
      'Juin',
      'Juil',
      'Août',
      'Sep',
      'Oct',
      'Nov',
      'Déc'
    ]
    function formatPeriod(raw: string | null, from: Date | null, to: Date | null): string {
      // 1. Priorité absolue : si des dates de début et/ou de fin ont été explicitement choisies
      if (from && to) {
        const fDay = String(from.getDate())
        const tDay = String(to.getDate())
        const fMonth = MONTHS_FR[from.getMonth()]
        const tMonth = MONTHS_FR[to.getMonth()]
        const fYear = from.getFullYear()
        const tYear = to.getFullYear()

        // Jour unique (ex. "26 Nov 2026")
        if (from.toDateString() === to.toDateString()) {
          return `${fDay} ${fMonth} ${fYear}`
        }

        // Mois civil entier complet (1er au dernier jour du mois)
        const lastDayOfMonth = new Date(fYear, from.getMonth() + 1, 0).getDate()
        if (
          from.getDate() === 1 &&
          to.getDate() === lastDayOfMonth &&
          from.getMonth() === to.getMonth() &&
          fYear === tYear
        ) {
          return `${fMonth} ${fYear}`
        }

        // Plage au sein du même mois (ex. "1 - 26 Nov 2026")
        if (fYear === tYear && from.getMonth() === to.getMonth()) {
          return `${fDay} - ${tDay} ${tMonth} ${fYear}`
        }

        // Plage sur des mois différents de la même année (ex. "1 Oct - 26 Nov 2026")
        if (fYear === tYear) {
          return `${fDay} ${fMonth} - ${tDay} ${tMonth} ${fYear}`
        }

        // Années différentes
        return `${fDay} ${fMonth} ${fYear} - ${tDay} ${tMonth} ${tYear}`
      }

      if (from) {
        const fDay = String(from.getDate())
        const fMonth = MONTHS_FR[from.getMonth()]
        return `${fDay} ${fMonth} ${from.getFullYear()}`
      }

      if (to) {
        const tDay = String(to.getDate())
        const tMonth = MONTHS_FR[to.getMonth()]
        return `${tDay} ${tMonth} ${to.getFullYear()}`
      }

      // 2. Si aucune borne journalière n'est fournie, formater la période mensuelle raw
      if (raw) {
        // "2026-10" → "Octobre 2026"
        const monthMatch = raw.match(/^(\d{4})-(\d{2})$/)
        if (monthMatch) {
          const [, year, month] = monthMatch
          const m = parseInt(month!, 10)
          return `${MONTHS_FR[m - 1] ?? month} ${year}`
        }
        // "2026-Q1" → "T1 2026"
        const quarterMatch = raw.match(/^(\d{4})-Q(\d)$/i)
        if (quarterMatch) {
          const [, year, q] = quarterMatch
          return `T${q} ${year}`
        }
        // "2026-S1" → "S1 2026"
        const semMatch = raw.match(/^(\d{4})-S(\d)$/i)
        if (semMatch) {
          const [, year, s] = semMatch
          return `Semestre ${s} ${year}`
        }
        // Retourner tel quel si format inconnu
        return raw
      }

      // 3. Fallback : utiliser le mois courant
      const now = new Date()
      return `${MONTHS_FR[now.getMonth()]} ${now.getFullYear()}`
    }

    // ── Fetch objectifs par membre (tous les managers du scope) ───────────
    type MemberTarget = {
      targetVolume: number | null
      targetValue: number | null
      period: string | null
    }
    // Dériver la période de référence depuis la plage de dates sélectionnée par l'utilisateur.
    // Si from ou to est fourni, on extrait la période YYYY-MM correspondante (ex. "2026-10").
    // Sinon, on retombe sur le mois courant (comportement par défaut sans filtre).
    const rawFrom = searchParams.get('from')
    const rawTo = searchParams.get('to')
    const referencePeriod = rawFrom
      ? rawFrom.slice(0, 7)
      : rawTo
        ? rawTo.slice(0, 7)
        : getOrgMonthPeriod(callerData?.country || null)

    const targetsMap = new Map<string, MemberTarget>()
    for (const chunk of chunkArray(orgManagerUids, 30)) {
      const targetsSnap = await adminDb
        .collection('teamTargets')
        .where('managerUid', 'in', chunk)
        .get()
      targetsSnap.docs.forEach((doc) => {
        const d = doc.data()
        // Règle stricte d'intégrité : seuls les objectifs attribués à la période demandée sont pris en compte
        if (d.period !== referencePeriod) return
        const key = d.memberId as string
        if (!targetsMap.has(key)) {
          targetsMap.set(key, {
            targetVolume: typeof d.targetVolume === 'number' && d.targetVolume > 0 ? d.targetVolume : null,
            targetValue: typeof d.targetValue === 'number' && d.targetValue > 0 ? d.targetValue : null,
            period: d.period ?? null
          })
        }
      })
    }

    // ── Fetch pipeline items (tous les managers du scope) ──────────────────
    const seen = new Set<string>()
    type RawItem = {
      id: string
      companyName?: string
      status?: string
      assignedTo?: string
      memberName?: string
      memberAccessId?: string
      managerUid?: string
      companyCity?: string
      companySector?: string
      companyPhone?: string
      companyEmail?: string
      note?: string
      notes?: string
      nextFollowUp?: string
      amount?: number
      lineCount?: number
      createdAt?: string | null
      updatedAt?: string | null
      concludedAt?: string | null
    }
    const allItems: RawItem[] = []

    const pushItems = (snap: FirebaseFirestore.QuerySnapshot) => {
      snap.docs.forEach((doc) => {
        if (!seen.has(doc.id)) {
          seen.add(doc.id)
          const d = doc.data()
          allItems.push({
            id: doc.id,
            companyName: d.companyName,
            status: d.status,
            assignedTo: d.assignedTo,
            memberName: d.memberName,
            memberAccessId: d.memberAccessId,
            managerUid: d.managerUid,
            companyCity: d.companyCity,
            companySector: d.companySector,
            companyPhone: d.companyPhone,
            companyEmail: d.companyEmail,
            note: d.note,
            notes: d.notes,
            nextFollowUp: d.nextFollowUp,
            amount: typeof d.amount === 'number' ? d.amount : undefined,
            lineCount: getItemLineCount(d),
            createdAt: d.createdAt?.toDate?.()?.toISOString() ?? null,
            updatedAt: d.updatedAt?.toDate?.()?.toISOString() ?? null,
            concludedAt:
              d.concludedAt?.toDate?.()?.toISOString?.() ??
              (d.concludedAt ? new Date(d.concludedAt).toISOString() : null)
          })
        }
      })
    }

    // Pipeline des membres d'équipe (pipeline actif + clients archivés)
    for (const chunk of chunkArray(orgManagerUids, 30)) {
      const [teamSnap, clientsSnap] = await Promise.all([
        adminDb.collection('pipeline').where('managerUid', 'in', chunk).get(),
        adminDb.collection('clients').where('managerUid', 'in', chunk).get()
      ])
      pushItems(teamSnap)
      clientsSnap.docs.forEach((doc) => {
        const d = doc.data()
        const origId = d.pipelineItemId || doc.id.replace(/^client_/, '')
        if (!seen.has(origId)) {
          seen.add(origId)
          allItems.push({
            id: origId,
            companyName: d.companyName,
            status: 'conclue',
            assignedTo: d.assignedTo,
            memberName: d.assignedName || d.memberName,
            memberAccessId: d.memberAccessId,
            managerUid: d.managerUid,
            companyCity: d.companyCity,
            companySector: d.companySector,
            companyPhone: d.companyPhone,
            companyEmail: d.companyEmail,
            note: d.notes || d.note,
            notes: d.notes,
            amount: typeof d.amount === 'number' ? d.amount : Number(d.amount) || undefined,
            lineCount: getItemLineCount(d),
            createdAt: d.createdAt?.toDate?.()?.toISOString() ?? null,
            updatedAt: d.updatedAt?.toDate?.()?.toISOString() ?? null,
            concludedAt:
              d.concludedAt?.toDate?.()?.toISOString?.() ??
              (d.concludedAt ? new Date(d.concludedAt).toISOString() : null)
          })
        }
      })
    }

    // Pipeline personnel du Team Manager uniquement (pipeline actif + clients)
    if (!isOrgView) {
      const [ownSnap, ownClientsSnap] = await Promise.all([
        adminDb.collection('pipeline').where('userId', '==', managerUid).get(),
        adminDb.collection('clients').where('managerUid', '==', managerUid).get()
      ])
      pushItems(ownSnap)
      ownClientsSnap.docs.forEach((doc) => {
        const d = doc.data()
        const origId = d.pipelineItemId || doc.id.replace(/^client_/, '')
        if (!seen.has(origId)) {
          seen.add(origId)
          allItems.push({
            id: origId,
            companyName: d.companyName,
            status: 'conclue',
            assignedTo: d.assignedTo,
            memberName: d.assignedName || d.memberName,
            memberAccessId: d.memberAccessId,
            managerUid: d.managerUid,
            companyCity: d.companyCity,
            companySector: d.companySector,
            companyPhone: d.companyPhone,
            companyEmail: d.companyEmail,
            note: d.notes || d.note,
            notes: d.notes,
            amount: typeof d.amount === 'number' ? d.amount : Number(d.amount) || undefined,
            lineCount: getItemLineCount(d),
            createdAt: d.createdAt?.toDate?.()?.toISOString() ?? null,
            updatedAt: d.updatedAt?.toDate?.()?.toISOString() ?? null,
            concludedAt:
              d.concludedAt?.toDate?.()?.toISOString?.() ??
              (d.concludedAt ? new Date(d.concludedAt).toISOString() : null)
          })
        }
      })
    }

    // ── Filters ──────────────────────────────────────────────────────────────
    let filtered = allItems

    if (!isOrgView) {
      // Pour le Team Manager : n'exporter que les opportunités assignées aux commerciaux
      filtered = filtered.filter((i) => {
        if (!i.assignedTo) return false
        if (
          i.assignedTo === managerUid ||
          orgManagerUids.includes(i.assignedTo) ||
          supportAgentUids.has(i.assignedTo) ||
          i.assignedTo === '__manager__'
        ) {
          return false
        }
        return true
      })
      if (memberId) filtered = filtered.filter((i) => i.assignedTo === memberId)
    } else if (exportLevel === 'members') {
      // Coordinateur ou Exécutif filtrant un Superviseur précis -> descendre au niveau Commerciaux
      filtered = filtered.filter((i) => {
        if (!i.managerUid || !orgManagerUids.includes(i.managerUid)) return false
        if (!i.assignedTo || i.assignedTo === '__manager__') return false
        if (orgManagerUids.includes(i.assignedTo) || supportAgentUids.has(i.assignedTo)) return false
        return true
      })
      if (memberId) filtered = filtered.filter((i) => i.assignedTo === memberId)
    } else {
      // Pour le Senior Manager / Exécutif : exporter les opportunités rattachées aux Team Managers du scope
      filtered = filtered.filter((i) => {
        if (!i.managerUid || !orgManagerUids.includes(i.managerUid)) return false
        if (i.assignedTo && supportAgentUids.has(i.assignedTo)) return false
        return true
      })
    }

    if (fromDate) {
      filtered = filtered.filter((i) => {
        const itemDate =
          i.status === 'conclue' && i.concludedAt ? i.concludedAt : i.createdAt || i.updatedAt
        if (!itemDate) return false
        return new Date(itemDate) >= fromDate
      })
    }

    if (toDate) {
      filtered = filtered.filter((i) => {
        const itemDate =
          i.status === 'conclue' && i.concludedAt ? i.concludedAt : i.createdAt || i.updatedAt
        if (!itemDate) return false
        return new Date(itemDate) <= toDate
      })
    }

    // ── Normalize status labels ───────────────────────────────────────────────
    const normalizeStatus = (s?: string) => {
      if (!s) return ''
      if (['prospection', 'prospect'].includes(s)) return 'Prospection'
      if (['negociation', 'negotiation'].includes(s)) return 'Négociation'
      if (['conclue', 'conclusion'].includes(s)) return 'Conclue'
      return s
    }

    // ── Build summary: Team Managers (for SM) or Sales Reps (for TM) ─────────
    type MemberStat = {
      uid: string
      memberName: string
      total: number
      prospection: number
      negociation: number
      conclue: number
      concludedLines: number
      conversionRate: number
      revenue: number
      targetVolume: number | null
      targetValue: number | null
      period: string | null
    }

    const byMember: Record<string, MemberStat> = {}

    if (isOrgView && exportLevel !== 'members') {
      // Récupérer les objectifs consolidés de chaque Team Manager
      const tmTargetsMap = new Map<
        string,
        { targetVolume: number | null; targetValue: number | null; period: string | null }
      >()
      for (const chunk of chunkArray(orgManagerUids, 30)) {
        const targetsSnap = await adminDb
          .collection('teamTargets')
          .where('managerUid', 'in', chunk)
          .get()
        targetsSnap.docs.forEach((doc) => {
          const d = doc.data()
          // Règle stricte : ignorer tout objectif n'appartenant pas à la période demandée
          if (d.period !== referencePeriod) return
          const tmUid = d.managerUid as string
          if (!tmTargetsMap.has(tmUid)) {
            tmTargetsMap.set(tmUid, {
              targetVolume: 0,
              targetValue: 0,
              period: d.period ?? null
            })
          }
          const cur = tmTargetsMap.get(tmUid)!
          if (typeof d.targetVolume === 'number' && d.targetVolume > 0) {
            cur.targetVolume = (cur.targetVolume ?? 0) + d.targetVolume
          }
          if (typeof d.targetValue === 'number' && d.targetValue > 0) {
            cur.targetValue = (cur.targetValue ?? 0) + d.targetValue
          }
          if (d.period && !cur.period) cur.period = d.period
        })
      }

      if (exportLevel === 'coordinators') {
        // Niveau Manager Exécutif : une ligne par Coordinateur (consolidant ses Superviseurs)
        scopedSeniorManagers.forEach((sm) => {
          const label = sm.displaySegment ? `${sm.name} (${sm.displaySegment})` : sm.name
          byMember[sm.uid] = {
            uid: sm.uid,
            memberName: label,
            total: 0,
            prospection: 0,
            negociation: 0,
            conclue: 0,
            concludedLines: 0,
            conversionRate: 0,
            revenue: 0,
            targetVolume: null,
            targetValue: null,
            period: formatPeriod(referencePeriod, fromDate, toDate)
          }
        })

        // Agréger les objectifs des Superviseurs sous leur Coordinateur respectif
        orgManagerUids.forEach((tmUid) => {
          const smUid = tmMap.get(tmUid)?.seniorManagerUid
          const tgt = tmTargetsMap.get(tmUid)
          if (smUid && byMember[smUid] && tgt) {
            if (tgt.targetVolume && tgt.targetVolume > 0) {
              byMember[smUid].targetVolume = (byMember[smUid].targetVolume ?? 0) + tgt.targetVolume
            }
            if (tgt.targetValue && tgt.targetValue > 0) {
              byMember[smUid].targetValue = (byMember[smUid].targetValue ?? 0) + tgt.targetValue
            }
          }
        })

        // Agréger les opportunités des Superviseurs sous leur Coordinateur respectif
        for (const item of filtered) {
          const tmUid = item.managerUid
          const smUid = tmUid ? tmMap.get(tmUid)?.seniorManagerUid : null
          if (!smUid || !byMember[smUid]) continue

          const stat = byMember[smUid]
          stat.total++
          const itemAmount = item.amount ?? 0
          const ns = normalizeStatus(item.status)
          if (ns === 'Prospection') stat.prospection++
          else if (ns === 'Négociation') stat.negociation++
          else if (ns === 'Conclue') {
            stat.conclue++
            stat.concludedLines += getItemLineCount(item)
            stat.revenue += itemAmount
          }
        }
      } else {
        // Niveau Coordinateur : initialiser chaque Superviseur dans la synthèse
        orgManagerUids.forEach((tmUid) => {
          const tm = tmMap.get(tmUid)
          const tgt = tmTargetsMap.get(tmUid)
          byMember[tmUid] = {
            uid: tmUid,
            memberName: tm?.name || 'Superviseur',
            total: 0,
            prospection: 0,
            negociation: 0,
            conclue: 0,
            concludedLines: 0,
            conversionRate: 0,
            revenue: 0,
            targetVolume: tgt?.targetVolume && tgt.targetVolume > 0 ? tgt.targetVolume : null,
            targetValue: tgt?.targetValue && tgt.targetValue > 0 ? tgt.targetValue : null,
            // La colonne "Période" reflète uniformément la période du rapport pour l'ensemble des TM
            period: formatPeriod(referencePeriod, fromDate, toDate)
          }
        })

        // Agréger les opportunités de pipeline par Superviseur
        for (const item of filtered) {
          const tmUid = item.managerUid
          if (!tmUid || !byMember[tmUid]) continue

          const stat = byMember[tmUid]
          stat.total++
          const itemAmount = item.amount ?? 0
          const ns = normalizeStatus(item.status)
          if (ns === 'Prospection') stat.prospection++
          else if (ns === 'Négociation') stat.negociation++
          else if (ns === 'Conclue') {
            stat.conclue++
            stat.concludedLines += getItemLineCount(item)
            stat.revenue += itemAmount
          }
        }
      }
    } else {
      // Pré-remplir avec les membres opérationnels connus de l'équipe
      if (memberId) {
        const m = membersMap.get(memberId)
        if (
          m &&
          memberId !== managerUid &&
          !orgManagerUids.includes(memberId) &&
          !supportAgentUids.has(memberId)
        ) {
          const tgt = targetsMap.get(memberId)
          byMember[memberId] = {
            uid: memberId,
            memberName: m.name,
            total: 0,
            prospection: 0,
            negociation: 0,
            conclue: 0,
            concludedLines: 0,
            conversionRate: 0,
            revenue: 0,
            targetVolume: tgt?.targetVolume ?? null,
            targetValue: tgt?.targetValue ?? null,
            period: formatPeriod(referencePeriod, fromDate, toDate)
          }
        }
      } else {
        membersMap.forEach((m, uid) => {
          if (uid === managerUid || orgManagerUids.includes(uid) || supportAgentUids.has(uid)) return
          const tgt = targetsMap.get(uid)
          byMember[uid] = {
            uid,
            memberName: m.name,
            total: 0,
            prospection: 0,
            negociation: 0,
            conclue: 0,
            concludedLines: 0,
            conversionRate: 0,
            revenue: 0,
            targetVolume: tgt?.targetVolume ?? null,
            targetValue: tgt?.targetValue ?? null,
            period: formatPeriod(referencePeriod, fromDate, toDate)
          }
        })
      }

      for (const item of filtered) {
        const uid = item.assignedTo!

        // Ignorer si ce n'est pas un membre commercial
        if (supportAgentUids.has(uid) || orgManagerUids.includes(uid) || uid === managerUid) {
          continue
        }

        let name = item.memberName
        if (!name) {
          const m = membersMap.get(uid)
          name = m?.name || 'Commercial'
        }

        if (!byMember[uid]) {
          const tgt = targetsMap.get(uid)
          byMember[uid] = {
            uid,
            memberName: name ?? '',
            total: 0,
            prospection: 0,
            negociation: 0,
            conclue: 0,
            concludedLines: 0,
            conversionRate: 0,
            revenue: 0,
            targetVolume: tgt?.targetVolume ?? null,
            targetValue: tgt?.targetValue ?? null,
            period: formatPeriod(referencePeriod, fromDate, toDate)
          }
        }

        const stat = byMember[uid]
        stat.total++

        const itemAmount = item.amount ?? 0
        const ns = normalizeStatus(item.status)
        if (ns === 'Prospection') stat.prospection++
        else if (ns === 'Négociation') stat.negociation++
        else if (ns === 'Conclue') {
          stat.conclue++
          stat.concludedLines += getItemLineCount(item)
          stat.revenue += itemAmount
        }
      }
    }

    // Compute conversion rate (conclue / total)
    for (const stat of Object.values(byMember)) {
      stat.conversionRate = stat.total > 0 ? Math.round((stat.conclue / stat.total) * 100) : 0
    }

    // ── Objectif Global du pipeline consolidé ─────────────────────────────────
    let globalTargetVolume: number | null = null
    let globalTargetValue: number | null = null
    if (isOrgView) {
      Object.values(byMember).forEach((s) => {
        if (s.targetVolume != null) globalTargetVolume = (globalTargetVolume ?? 0) + s.targetVolume
        if (s.targetValue != null) globalTargetValue = (globalTargetValue ?? 0) + s.targetValue
      })
    } else {
      if (memberId) {
        const t = targetsMap.get(memberId)
        if (t) {
          globalTargetVolume = t.targetVolume
          globalTargetValue = t.targetValue
        }
      } else {
        targetsMap.forEach((t, mid) => {
          if (mid === managerUid || orgManagerUids.includes(mid) || supportAgentUids.has(mid)) return
          if (t.targetVolume != null) globalTargetVolume = (globalTargetVolume ?? 0) + t.targetVolume
          if (t.targetValue != null) globalTargetValue = (globalTargetValue ?? 0) + t.targetValue
        })
      }
    }

    const totalRealizedVolume = Object.values(byMember).reduce((acc, s) => acc + s.concludedLines, 0)
    const totalRealizedValue = Object.values(byMember).reduce((acc, s) => acc + s.revenue, 0)

    // ── Excel generation ──────────────────────────────────────────────────────
    // Dynamic import to avoid issues in edge/serverless
    const ExcelJS = (await import('exceljs')).default

    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'Sales Companion'
    workbook.created = new Date()

    // ╔══════════════════════════════════════════════════════════════════════╗
    // ║  ONGLET 1 — SYNTHÈSE PAR MEMBRE                                      ║
    // ╚══════════════════════════════════════════════════════════════════════╝
    const summarySheet = workbook.addWorksheet('Synthèse par membre', {
      pageSetup: { fitToPage: true, orientation: 'landscape' }
    })

    // ── Palette Executive Corporate ──────────────────────────────────────────
    const exportCurrency =
      COUNTRY_CURRENCIES[((callerData?.country as string) || 'CM').toUpperCase() as CountryCode] || 'XAF'
    const COLOR_HEADER_BG = '0F172A' // slate-900
    const COLOR_HEADER_FG = 'FFFFFF'
    const COLOR_SUBHEADER = '2F5BEA' // Sales Companion primary
    const COLOR_GLOBAL_BG = '1E293B' // slate-800
    const COLOR_GLOBAL_FG = 'FFFFFF'
    const COLOR_ALT_ROW = 'F8FAFC' // slate-50
    const COLOR_GREEN = '16A34A'
    const COLOR_ORANGE = 'D97706'
    const COLOR_RED = 'DC2626'

    const headerFont = { name: 'Calibri', bold: true, size: 10.5, color: { argb: COLOR_HEADER_FG } }
    const cellFont = { name: 'Calibri', size: 10, color: { argb: '0F172A' } }
    const globalFont = { name: 'Calibri', bold: true, size: 10.5, color: { argb: COLOR_GLOBAL_FG } }

    // Titre du rapport (14 colonnes : A1:N1)
    summarySheet.mergeCells('A1:N1')
    const titleCell = summarySheet.getCell('A1')
    titleCell.value = isOrgView
      ? `RAPPORT DE PERFORMANCE — ${exportScopeLabel}`
      : `RAPPORT DE PERFORMANCE — PIPELINE ${exportScopeLabel}`
    titleCell.font = { name: 'Calibri', bold: true, size: 14, color: { argb: COLOR_HEADER_FG } }
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } }
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
    summarySheet.getRow(1).height = 34

    // Sous-titre avec date et devise (A2:N2)
    summarySheet.mergeCells('A2:N2')
    const subTitleCell = summarySheet.getCell('A2')
    const today = new Date()
    const periodSubtitle = formatPeriod(referencePeriod, fromDate, toDate)
    subTitleCell.value = `Édité le ${today.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}  |  Période : ${periodSubtitle}  |  Devise : ${exportCurrency}`
    subTitleCell.font = { name: 'Calibri', italic: true, size: 10, color: { argb: 'CBD5E1' } }
    subTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E293B' } }
    subTitleCell.alignment = { horizontal: 'center', vertical: 'middle' }
    summarySheet.getRow(2).height = 22

    // Ligne vide
    summarySheet.getRow(3).height = 8

    // Colonnes header (ligne 4) — séparation stricte Opportunités vs Lignes
    const summaryHeaders = [
      exportLevel === 'coordinators'
        ? 'Coordinateur'
        : exportLevel === 'supervisors'
          ? 'Superviseur'
          : 'Commercial',
      'Période',
      'Total Opp.',
      'Prospection',
      'Négociation',
      'Opp. Conclues',
      'Lignes Conclues',
      'Taux Conv.',
      `CA Réalisé (${exportCurrency})`,
      'Obj. Lignes',
      '% Réal. Lignes',
      `Obj. Valeur (${exportCurrency})`,
      '% Réal. Valeur',
      'Taux R/O'
    ]

    const headerRow = summarySheet.getRow(4)
    summaryHeaders.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1)
      cell.value = h
      cell.font = headerFont
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } }
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      cell.border = {
        bottom: { style: 'medium', color: { argb: COLOR_SUBHEADER } }
      }
    })
    headerRow.height = 40

    // Données par membre
    const statsArray = Object.values(byMember).sort((a, b) => b.total - a.total || a.memberName.localeCompare(b.memberName))
    statsArray.forEach((stat, rowIdx) => {
      const row = summarySheet.getRow(5 + rowIdx)
      const isAlt = rowIdx % 2 === 1
      const bgColor = isAlt ? COLOR_ALT_ROW : 'FFFFFF'

      const pctVolume =
        stat.targetVolume != null && stat.targetVolume > 0
          ? Math.round((stat.concludedLines / stat.targetVolume) * 100)
          : null

      const pctValue =
        stat.targetValue != null && stat.targetValue > 0
          ? Math.round((stat.revenue / stat.targetValue) * 100)
          : null

      // R/O = (% Réal. Volume + % Réal. Valeur) / 2
      const roValue: number | null = (() => {
        if (pctVolume != null && pctValue != null) return (pctVolume + pctValue) / 2 / 100
        if (pctVolume != null) return pctVolume / 100
        if (pctValue != null) return pctValue / 100
        return null
      })()

      const cells: (string | number | null)[] = [
        stat.memberName,
        stat.period || formatPeriod(null, fromDate, toDate),
        stat.total,
        stat.prospection,
        stat.negociation,
        stat.conclue,
        stat.concludedLines,
        stat.conversionRate / 100, // formatté en % par Excel
        stat.revenue,
        stat.targetVolume,
        pctVolume != null ? pctVolume / 100 : null,
        stat.targetValue,
        pctValue != null ? pctValue / 100 : null,
        roValue
      ]

      cells.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1)
        cell.value = val as number | string | null
        cell.font = cellFont
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } }
        cell.alignment = {
          vertical: 'middle',
          horizontal: colIdx === 0 ? 'left' : colIdx === 8 || colIdx === 11 ? 'right' : 'center'
        }
        cell.border = { bottom: { style: 'thin', color: { argb: 'E2E8F0' } } }

        // Formatage numérique
        if (colIdx === 7) cell.numFmt = '0%' // Taux conversion
        if (colIdx === 8) cell.numFmt = '#,##0' // CA Réalisé
        if (colIdx === 9 && typeof val === 'number') cell.numFmt = '#,##0' // Obj. Lignes
        if (colIdx === 10) cell.numFmt = '0%' // % Lignes
        if (colIdx === 11 && typeof val === 'number') cell.numFmt = '#,##0' // Obj. Valeur
        if (colIdx === 12) cell.numFmt = '0%' // % Valeur
        if (colIdx === 13) cell.numFmt = '0%' // R/O

        // Colorisation conditionnelle : cols 10, 12 et 13 (% Lignes, % Valeur, R/O)
        if ((colIdx === 10 || colIdx === 12 || colIdx === 13) && val != null) {
          const pct = (val as number) * 100
          cell.font = {
            ...cellFont,
            bold: colIdx === 13,
            size: colIdx === 13 ? 11 : 10,
            color: {
              argb: pct >= 100 ? COLOR_GREEN : pct >= 75 ? COLOR_ORANGE : COLOR_RED
            }
          }
        }

        // Col R/O — fond légèrement différencié
        if (colIdx === 13) {
          if (val == null) {
            cell.value = 'N/D'
            cell.font = { name: 'Calibri', italic: true, size: 10, color: { argb: '94A3B8' } }
          }
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isAlt ? 'EFF6FF' : 'F8FAFC' }
          }
        }
      })

      row.height = 22
    })

    // ── Ligne TOTAL ──────────────────────────────────────────────────────────
    const totalRowIdx = 5 + statsArray.length
    const totalRow = summarySheet.getRow(totalRowIdx)
    const totalConclue = statsArray.reduce((a, s) => a + s.conclue, 0)
    const totalRevenue = statsArray.reduce((a, s) => a + s.revenue, 0)
    const totalProspects = statsArray.reduce((a, s) => a + s.total, 0)
    const globalPctVolume =
      globalTargetVolume != null && globalTargetVolume > 0
        ? totalRealizedVolume / globalTargetVolume
        : null
    const globalPctValue =
      globalTargetValue != null && globalTargetValue > 0
        ? totalRealizedValue / globalTargetValue
        : null

    // R/O global = (globalPctVolume + globalPctValue) / 2
    const globalRO: number | null = (() => {
      if (globalPctVolume != null && globalPctValue != null)
        return (globalPctVolume + globalPctValue) / 2
      if (globalPctVolume != null) return globalPctVolume
      if (globalPctValue != null) return globalPctValue
      return null
    })()

    const totalLabel = isOrgView
      ? (managerId ? `TOTAL ${exportScopeLabel}` : `TOTAL ${exportScopeLabel}`)
      : (memberId ? 'TOTAL' : `TOTAL ${exportScopeLabel}`)

    const totalCells: (string | number | null)[] = [
      totalLabel,
      '',
      totalProspects,
      statsArray.reduce((a, s) => a + s.prospection, 0),
      statsArray.reduce((a, s) => a + s.negociation, 0),
      totalConclue,
      totalRealizedVolume,
      totalProspects > 0 ? totalConclue / totalProspects : null,
      totalRevenue,
      globalTargetVolume,
      globalPctVolume,
      globalTargetValue,
      globalPctValue,
      globalRO
    ]

    totalCells.forEach((val, colIdx) => {
      const cell = totalRow.getCell(colIdx + 1)
      cell.value = val as number | string | null
      cell.font = globalFont
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_GLOBAL_BG } }
      cell.alignment = { vertical: 'middle', horizontal: colIdx === 0 ? 'left' : colIdx === 8 || colIdx === 11 ? 'right' : 'center' }
      if (colIdx === 7) cell.numFmt = '0%'
      if (colIdx === 8) cell.numFmt = '#,##0'
      if (colIdx === 9 && typeof val === 'number') cell.numFmt = '#,##0'
      if (colIdx === 10) cell.numFmt = '0%'
      if (colIdx === 11 && typeof val === 'number') cell.numFmt = '#,##0'
      if (colIdx === 12) cell.numFmt = '0%'
      if (colIdx === 13) {
        cell.numFmt = '0%'
        if (val == null) {
          cell.value = 'N/D'
          cell.font = { name: 'Calibri', italic: true, size: 10.5, color: { argb: '94A3B8' } }
        }
      }
    })
    totalRow.height = 26

    // ── Largeurs colonnes (14 colonnes) ──────────────────────────────────────
    summarySheet.columns = [
      { width: 24 }, // Membre
      { width: 16 }, // Période
      { width: 12 }, // Total opp
      { width: 13 }, // Prospection
      { width: 13 }, // Négociation
      { width: 14 }, // Opp. conclues
      { width: 15 }, // Lignes conclues
      { width: 13 }, // Taux conversion
      { width: 19 }, // CA Réalisé
      { width: 13 }, // Obj. Lignes
      { width: 15 }, // % Réal. Lignes
      { width: 19 }, // Obj. Valeur
      { width: 15 }, // % Réal. Val
      { width: 14 } // Taux R/O
    ]
    summarySheet.autoFilter = 'A4:N4'

    // Freeze headers
    summarySheet.views = [{ state: 'frozen', ySplit: 4, xSplit: 1 }]

    // ╔══════════════════════════════════════════════════════════════════════╗
    // ║  ONGLET 2 — DÉTAIL DES OPPORTUNITÉS                                  ║
    // ╚══════════════════════════════════════════════════════════════════════╝
    const detailSheet = workbook.addWorksheet('Détail des opportunités', {
      pageSetup: { fitToPage: true, orientation: 'landscape' }
    })

    const detailHeaders = isOrgView
      ? [
          'Entreprise',
          'Statut',
          `Montant (${exportCurrency})`,
          'Nb Lignes',
          'Superviseur',
          'Commercial',
          'Ville',
          'Secteur',
          'Téléphone',
          'Email',
          'Note',
          'Prochain suivi',
          "Date d'ajout"
        ]
      : [
          'Entreprise',
          'Statut',
          `Montant (${exportCurrency})`,
          'Nb Lignes',
          'Commercial',
          'Ville',
          'Secteur',
          'Téléphone',
          'Email',
          'Note',
          'Prochain suivi',
          "Date d'ajout"
        ]

    // Titre
    detailSheet.mergeCells(isOrgView ? 'A1:M1' : 'A1:L1')
    const detailTitleCell = detailSheet.getCell('A1')
    detailTitleCell.value = 'DÉTAIL DES OPPORTUNITÉS'
    detailTitleCell.font = {
      name: 'Calibri',
      bold: true,
      size: 13,
      color: { argb: COLOR_HEADER_FG }
    }
    detailTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } }
    detailTitleCell.alignment = { horizontal: 'center', vertical: 'middle' }
    detailSheet.getRow(1).height = 30

    // Headers ligne 2
    const detailHeaderRow = detailSheet.getRow(2)
    detailHeaders.forEach((h, i) => {
      const cell = detailHeaderRow.getCell(i + 1)
      cell.value = h
      cell.font = headerFont
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SUBHEADER } }
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      cell.border = {
        bottom: { style: 'medium', color: { argb: COLOR_HEADER_BG } }
      }
    })
    detailHeaderRow.height = 28

    // Rows
    filtered.forEach((item, rowIdx) => {
      const tm = item.managerUid ? tmMap.get(item.managerUid) : null
      const tmName = tm?.name || 'Superviseur'

      const uid = item.assignedTo
      let name = item.memberName
      if (!name && uid) {
        const m = membersMap.get(uid)
        name = m?.name || 'Commercial'
      }
      if (!name || uid === '__manager__') {
        name = isOrgView ? 'Non assigné' : 'Commercial'
      }

      const row = detailSheet.getRow(3 + rowIdx)
      const isAlt = rowIdx % 2 === 1
      const bgColor = isAlt ? COLOR_ALT_ROW : 'FFFFFF'

      const statusNorm = normalizeStatus(item.status)
      const statusColor =
        statusNorm === 'Conclue' ? 'DCFCE7' : statusNorm === 'Négociation' ? 'FEF3C7' : 'EFF6FF'

      const itemLineCount = getItemLineCount(item)

      const rowData = isOrgView
        ? [
            item.companyName ?? '',
            statusNorm,
            item.amount ?? '',
            itemLineCount,
            tmName,
            name,
            item.companyCity ?? '',
            item.companySector ?? '',
            item.companyPhone ?? '',
            item.companyEmail ?? '',
            item.notes ?? item.note ?? '',
            item.nextFollowUp ?? '',
            item.createdAt ? new Date(item.createdAt).toLocaleDateString('fr-FR') : ''
          ]
        : [
            item.companyName ?? '',
            statusNorm,
            item.amount ?? '',
            itemLineCount,
            name ?? '',
            item.companyCity ?? '',
            item.companySector ?? '',
            item.companyPhone ?? '',
            item.companyEmail ?? '',
            item.notes ?? item.note ?? '',
            item.nextFollowUp ?? '',
            item.createdAt ? new Date(item.createdAt).toLocaleDateString('fr-FR') : ''
          ]

      rowData.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1)
        cell.value = val as string | number
        cell.font = cellFont
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: colIdx === 1 ? statusColor : bgColor }
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: colIdx === 2 ? 'right' : colIdx === 3 ? 'center' : 'left',
          wrapText: colIdx === (isOrgView ? 10 : 9) // notes
        }
        if (colIdx === 2 && typeof val === 'number') cell.numFmt = '#,##0'
        if (colIdx === 3 && typeof val === 'number') cell.numFmt = '#,##0'
      })

      row.height = 20
    })

    detailSheet.columns = isOrgView
      ? [
          { width: 24 }, // Entreprise
          { width: 14 }, // Statut
          { width: 16 }, // Montant
          { width: 11 }, // Nb Lignes
          { width: 22 }, // Superviseur
          { width: 22 }, // Commercial
          { width: 16 }, // Ville
          { width: 18 }, // Secteur
          { width: 16 }, // Téléphone
          { width: 24 }, // Email
          { width: 30 }, // Note
          { width: 14 }, // Prochain suivi
          { width: 14 } // Date ajout
        ]
      : [
          { width: 24 }, // Entreprise
          { width: 14 }, // Statut
          { width: 16 }, // Montant
          { width: 11 }, // Nb Lignes
          { width: 22 }, // Commercial
          { width: 16 }, // Ville
          { width: 18 }, // Secteur
          { width: 16 }, // Téléphone
          { width: 24 }, // Email
          { width: 30 }, // Note
          { width: 14 }, // Prochain suivi
          { width: 14 } // Date ajout
        ]

    detailSheet.autoFilter = isOrgView ? 'A2:M2' : 'A2:L2'
    detailSheet.views = [{ state: 'frozen', ySplit: 2, xSplit: 1 }]

    // ── Sérialiser en Buffer ───────────────────────────────────────────────
    const buffer = await workbook.xlsx.writeBuffer()
    const today2 = new Date().toISOString().slice(0, 10)
    const filename = `pipeline_performances_${today2}.xlsx`

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff'
      }
    })
  } catch (error) {
    console.error('[pipeline/export GET]', error)
    return NextResponse.json({ message: 'Erreur serveur' }, { status: 500 })
  }
}
