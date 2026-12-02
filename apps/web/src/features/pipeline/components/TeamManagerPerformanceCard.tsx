'use client'

import { useMemo, useState } from 'react'
import { TrendingUp, X, Check, AlertTriangle, Trophy, Banknote } from 'lucide-react'
import { useTranslation } from '@/providers/I18nProvider'
import { formatCompactAmount } from '@/lib/formatters'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'
import type { OrgManagerStats, OrgPipelineItem } from '@/features/pipeline/hooks/useOrgPipeline'
import type { MemberTarget } from '@/features/pipeline/hooks/useTeamTargets'
import {
  getAvailableMonthPeriods,
  getOrgDateKey,
  getOrgMonthPeriod,
  formatShortMonthPeriod
} from '@/lib/monthly-cycle'
import { getPipelineAging } from '@/lib/pipelineAging'
import {
  calculateAttainmentRate,
  calculateRoRate,
  safeParseDate,
  parseDueDate
} from '@/lib/pipeline-metrics'
import { OverdueFollowUpsDrawer } from './OverdueFollowUpsDrawer'
import { useOrgReport } from '../hooks/useOrgReport'
import { useReportingData } from '@/features/reporting/hooks/useReportingData'

interface TeamManagerPerformanceCardProps {
  manager?: OrgManagerStats
  managers?: OrgManagerStats[]
  items: OrgPipelineItem[]
  onClear?: () => void
  /** Objectifs du manager (volume cible & valeur cible) */
  targets?: MemberTarget | null
  /** 'org' = Senior Manager (défaut) | 'team' = Team Manager */
  context?: 'org' | 'team'
  /** Effectif commercial actif réel de l'équipe (strictement issu de members) */
  membersCount?: number
  /** Nombre total de Superviseurs du segment (pour les vues consolidées) */
  supervisorsCount?: number
  /** Devise officielle de l'organisation */
  currency?: string
  /** Période mensuelle sélectionnée (ex: '2026-11', '2026-10') pour les bilans */
  selectedPeriod?: string
  /** Callback lors du changement de période historique */
  onSelectPeriod?: (period: string) => void
  /** Code pays pour la timezone officielle (ex: 'CM') */
  countryCode?: string
  /** Segment observé par le Responsable Exécutif — garantit que la carte Réalisations
   *  se réinitialise correctement lors d'un changement de segment dans la vue Executive */
  observedSegment?: string
  /** Indique si la vue courante est celle du Manager Exécutif (affiche le nombre de Coordinateurs en vue globale) */
  isExecutive?: boolean
  /** Nombre explicite de Coordinateurs (optionnel, calculé depuis managers sinon) */
  coordinatorsCount?: number
  /** Libellé de zone d'intérim sans titulaire (ex: "SOHO (Centre)") */
  interimZoneLabel?: string
}

export function TeamManagerPerformanceCard({
  manager,
  managers,
  items,
  onClear,
  targets,
  context = 'org',
  membersCount: _membersCount,
  supervisorsCount,
  currency: orgCurrency,
  selectedPeriod,
  onSelectPeriod,
  countryCode,
  observedSegment,
  isExecutive: _isExecutive = false,
  coordinatorsCount: _coordinatorsCount,
  interimZoneLabel
}: TeamManagerPerformanceCardProps) {
  const { t, lang } = useTranslation()
  const { currency: fallbackCurrency } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const todayStr = useMemo(() => getOrgDateKey(countryCode), [countryCode])
  const isGlobal = !manager
  const [showOverdueDrawer, setShowOverdueDrawer] = useState(false)

  // Résolution de la période active (avec timezone organisation) et liste des 6 derniers mois pour les bilans
  const currentMonthPeriod = useMemo(() => getOrgMonthPeriod(countryCode), [countryCode])
  const activePeriod = selectedPeriod || targets?.period || currentMonthPeriod
  const availablePeriods = useMemo(() => getAvailableMonthPeriods(6, countryCode), [countryCode])

  const orgReportOptions = useMemo(() => {
    if (!onSelectPeriod || context !== 'org') return undefined
    return observedSegment
      ? { period: activePeriod, segment: observedSegment }
      : activePeriod
  }, [onSelectPeriod, context, activePeriod, observedSegment])

  const { data: orgPeriodReport, isFetching: orgReportLoading } = useOrgReport(orgReportOptions)
  const { data: tmPeriodReport, isFetching: tmReportLoading } = useReportingData(
    onSelectPeriod && context === 'team' ? activePeriod : undefined
  )

  const selectedManagerReport = useMemo(() => {
    if (!manager?.uid || !orgPeriodReport?.managers) return null
    return orgPeriodReport.managers.find((m) => m.uid === manager.uid) ?? null
  }, [manager?.uid, orgPeriodReport?.managers])

  const periodTargets = !isGlobal
    ? (targets ?? (selectedManagerReport
      ? {
        targetVolume: selectedManagerReport.targetVolume ?? null,
        targetValue: selectedManagerReport.targetValue ?? null,
        period: activePeriod
      }
      : null))
    : onSelectPeriod
      ? (context === 'org'
        ? (orgPeriodReport?.targets ?? targets)
        : (tmPeriodReport?.targets ?? targets))
      : targets

  const periodBounds = useMemo(() => {
    let year: number
    let month: number
    if (activePeriod) {
      const parts = activePeriod.split('-').map(Number)
      year = parts[0]!
      month = parts[1]!
    } else {
      const now = new Date()
      year = now.getFullYear()
      month = now.getMonth() + 1
    }
    const start = new Date(year, month - 1, 1, 0, 0, 0, 0)
    const end = new Date(year, month, 0, 23, 59, 59, 999)
    return { start, end }
  }, [activePeriod])

  const stats = useMemo(() => {
    let prospectionCount = 0
    let negociationCount = 0
    let conclueCount = 0
    let concludedAmount = 0
    let activePipelineAmount = 0
    let overdueCount = 0
    let stagnantCount = 0
    let unassignedCount = 0
    const memberIds = new Set<string>()
    const now = new Date()

    for (const item of items) {
      const st = (item.status || '').toLowerCase().trim()
      if (['perdue', 'lost', 'perdu'].includes(st)) {
        continue
      }

      const isAssigned = isGlobal
        ? Boolean(item.assignedTo)
        : Boolean(item.assignedTo && item.assignedTo !== manager?.uid)

      if (isAssigned && item.assignedTo) {
        memberIds.add(item.assignedTo as string)
      } else {
        unassignedCount++
      }

      const amt = Number(item.amount) || 0

      if (['prospection', 'prospect', 'to_contact', 'contact', 'nouveau', 'lead'].includes(st)) {
        prospectionCount++
        activePipelineAmount += amt
        const aging = getPipelineAging(
          safeParseDate(item.createdAt),
          st,
          safeParseDate((item as Record<string, unknown>).assignedAt),
          safeParseDate(item.updatedAt),
          lang,
          countryCode,
          now
        )
        if (aging.level === 'warning' || aging.level === 'alert') {
          stagnantCount++
        }
      } else if (['negociation', 'negotiation', 'in_progress', 'en_cours'].includes(st)) {
        negociationCount++
        activePipelineAmount += amt
        const aging = getPipelineAging(
          safeParseDate(item.createdAt),
          st,
          safeParseDate((item as Record<string, unknown>).assignedAt),
          safeParseDate(item.updatedAt),
          lang,
          countryCode,
          now
        )
        if (aging.level === 'warning' || aging.level === 'alert') {
          stagnantCount++
        }
      } else if (['conclue', 'conclusion', 'won', 'closed', 'gagne', 'signe'].includes(st)) {
        const concludedDate = safeParseDate((item as Record<string, unknown>).concludedAt ?? item.updatedAt)
        const inPeriod =
          Boolean(concludedDate) &&
          concludedDate! >= periodBounds.start &&
          concludedDate! <= periodBounds.end
        if (inPeriod) {
          conclueCount++
          concludedAmount += amt
        }
      }

      const dueDate = parseDueDate(item as Record<string, unknown>, countryCode)
      if (dueDate && dueDate < todayStr && !['conclue', 'conclusion', 'won', 'closed'].includes(st)) {
        overdueCount++
      }
    }

    const teamManagersCount = supervisorsCount != null
      ? supervisorsCount
      : (managers ? managers.filter((m) => !m.isSenior && (m as any).orgRole !== 'executive').length : 0)

    return {
      totalCount: items.length,
      activeCount: prospectionCount + negociationCount,
      prospectionCount,
      negociationCount,
      conclueCount,
      concludedAmount,
      activePipelineAmount,
      overdueCount,
      stagnantCount,
      memberCount: memberIds.size,
      teamManagersCount,
      unassignedCount,
      conversionRate: items.length > 0 ? Math.round((conclueCount / items.length) * 100) : 0
    }
  }, [items, manager?.uid, isGlobal, managers, todayStr, periodBounds, supervisorsCount, lang, countryCode])

  const isHistoricalPeriod = activePeriod !== currentMonthPeriod

  const periodConclueCount: number | null = onSelectPeriod
    ? (context === 'org'
      ? (isGlobal
        ? (orgPeriodReport?.globalCounts?.conclue ?? (isHistoricalPeriod ? (orgReportLoading ? null : 0) : stats.conclueCount))
        : (selectedManagerReport?.stats?.conclue ?? (isHistoricalPeriod ? (orgReportLoading ? null : 0) : stats.conclueCount)))
      : (tmPeriodReport?.totalConclue ?? (isHistoricalPeriod ? (tmReportLoading ? null : 0) : stats.conclueCount)))
    : stats.conclueCount

  const periodConcludedAmount: number | null = onSelectPeriod
    ? (context === 'org'
      ? (isGlobal
        ? (orgPeriodReport?.totalConcludedAmount ?? (isHistoricalPeriod ? (orgReportLoading ? null : 0) : stats.concludedAmount))
        : (selectedManagerReport?.stats?.concludedAmount != null
          ? selectedManagerReport.stats.concludedAmount
          : (isHistoricalPeriod ? (orgReportLoading ? null : 0) : stats.concludedAmount)))
      : (tmPeriodReport?.totalRevenue ?? (isHistoricalPeriod ? (tmReportLoading ? null : 0) : stats.concludedAmount)))
    : stats.concludedAmount

  const periodConversionRate = onSelectPeriod
    ? (context === 'org'
      ? (isGlobal
        ? (orgPeriodReport?.conversionRate ?? stats.conversionRate)
        : stats.conversionRate)
      : (tmPeriodReport?.overallConversionRate ?? stats.conversionRate))
    : stats.conversionRate

  const tgtVol = periodTargets?.targetVolume ?? null
  const tgtVal = periodTargets?.targetValue ?? null
  const displayConclue = periodConclueCount ?? 0
  const displayAmount = periodConcludedAmount ?? 0
  const volPct = calculateAttainmentRate(displayConclue, tgtVol)
  const valPct = calculateAttainmentRate(displayAmount, tgtVal)
  const hasTargets = tgtVol != null || tgtVal != null
  const roRate = calculateRoRate(volPct, valPct, periodConversionRate)

  const roColor = hasTargets
    ? roRate >= 100
      ? 'var(--pipeline-concluded-color, #047857)'
      : roRate >= 70
        ? 'var(--pipeline-warning-color, #b45309)'
        : 'var(--pipeline-alert-color, #b91c1c)'
    : roRate >= 40
      ? 'var(--pipeline-concluded-color, #047857)'
      : roRate >= 20
        ? 'var(--pipeline-warning-color, #b45309)'
        : 'var(--pipeline-alert-color, #b91c1c)'

  const alertCount = stats.overdueCount + stats.stagnantCount

  return (
    <div style={{ marginBottom: 12 }}>
      {/* ── Barre de stats compacte sur une ligne (48 px, sans bordure imbriquée) ── */}
      <div
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-3.5 py-2"
        style={{ minHeight: 48 }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          {/* 1. Opportunités (Portefeuille actif) */}
          <div
            className="inline-flex items-center gap-1.5 text-[13px]"
            title={`${stats.prospectionCount} ${t('pipeline.inProspection')} · ${stats.negociationCount} ${t('pipeline.inNegotiation')}`}
          >
            <TrendingUp size={14} className="text-primary shrink-0" />
            <span className="text-muted-foreground font-medium">
              {lang === 'en' ? 'Opportunities' : 'Opportunités'}
            </span>
            <span className="font-bold text-foreground tabular-nums">{stats.activeCount}</span>
          </div>

          <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

          {/* 2. Valeur du pipeline */}
          <div
            className="inline-flex items-center gap-1.5 text-[13px]"
            title={`${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(stats.activePipelineAmount)} ${currency || ''}`}
          >
            <Banknote size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="text-muted-foreground font-medium">
              {lang === 'en' ? 'Value' : 'Valeur'}
            </span>
            <span className="font-bold text-foreground tabular-nums">
              {formatCompactAmount(stats.activePipelineAmount, lang)} {currency || ''}
            </span>
          </div>

          <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

          {/* 3. Retards (cliquable → OverdueFollowUpsDrawer) */}
          <button
            type="button"
            onClick={() => setShowOverdueDrawer(true)}
            className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer hover:opacity-80 transition-opacity bg-transparent border-0 p-0"
            title={
              alertCount > 0
                ? `${stats.overdueCount} ${t('pipeline.overdueAlert')} · ${stats.stagnantCount} ${lang === 'en' ? 'stagnant' : 'stagnant(s)'}`
                : (t('pipeline.upToDate') || 'À jour')
            }
          >
            {alertCount > 0 ? (
              <AlertTriangle size={14} className="text-red-500 shrink-0" />
            ) : (
              <Check size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="text-muted-foreground font-medium">
              {lang === 'en' ? 'Overdue' : 'Retards'}
            </span>
            <span
              className={`font-bold tabular-nums ${alertCount > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
                }`}
            >
              {alertCount}
            </span>
          </button>

          <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

          {/* 4. Taux R/O */}
          <div
            className="inline-flex items-center gap-1.5 text-[13px] cursor-help"
            title={
              lang === 'en'
                ? `R/O Rate: ${roRate}% (${displayConclue}${tgtVol ? `/${tgtVol}` : ''} deals · ${formatCompactAmount(displayAmount, lang)}${tgtVal ? `/${formatCompactAmount(tgtVal, lang)}` : ''} ${currency || ''})`
                : `Taux R/O : ${roRate}% (${displayConclue}${tgtVol ? `/${tgtVol}` : ''} conclues · ${formatCompactAmount(displayAmount, lang)}${tgtVal ? `/${formatCompactAmount(tgtVal, lang)}` : ''} ${currency || ''})`
            }
          >
            <Trophy size={14} style={{ color: roColor }} className="shrink-0" />
            <span className="text-muted-foreground font-medium">
              {lang === 'en' ? 'R/O Rate' : 'Taux R/O'}
            </span>
            <span className="font-bold tabular-nums" style={{ color: roColor }}>
              {roRate}%
            </span>
          </div>
        </div>

        {/* Contrôles contextuels compacts à droite (période, intérim, filtre actif) */}
        {(onSelectPeriod || interimZoneLabel || (!isGlobal && onClear)) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {interimZoneLabel && (
              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                {lang === 'en' ? 'Interim:' : 'Intérim :'} {interimZoneLabel}
              </span>
            )}
            {onSelectPeriod && availablePeriods.length > 0 && (
              <select
                value={activePeriod}
                onChange={(e) => onSelectPeriod(e.target.value)}
                aria-label={lang === 'en' ? 'Selected period' : 'Période sélectionnée'}
                className="h-7 rounded-lg border border-border bg-secondary/50 px-2 text-[11.5px] font-semibold text-foreground focus:border-primary focus:outline-none cursor-pointer"
              >
                {availablePeriods.map((p) => (
                  <option key={p.key} value={p.key}>
                    {formatShortMonthPeriod(p.key, lang)}
                  </option>
                ))}
              </select>
            )}
            {!isGlobal && onClear && (
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary/60 px-2.5 py-1 text-[11.5px] font-semibold text-foreground hover:bg-secondary cursor-pointer transition-colors"
                title={t('pipeline.viewAllOrg') || 'Voir toutes les équipes'}
              >
                <span className="max-w-[140px] truncate">{manager?.name || manager?.email}</span>
                <X size={12} className="shrink-0 text-muted-foreground" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Tiroir des relances et alertes détaillées ────────────────── */}
      <OverdueFollowUpsDrawer
        open={showOverdueDrawer}
        onClose={() => setShowOverdueDrawer(false)}
        items={items}
        currency={currency}
        countryCode={countryCode}
        context={context}
        managers={managers}
        managerName={manager?.name}
      />
    </div>
  )
}
