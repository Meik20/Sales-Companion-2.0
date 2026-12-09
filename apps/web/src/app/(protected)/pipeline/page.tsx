'use client'

import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/feedback/index'
import { PipelineSkeleton } from '@/features/pipeline/components/PipelineSkeleton'
import { DataCard } from '@/components/ui/index'
import { Button } from '@/components/ui/Button'
import { ProfileFilterDropdown } from '@/components/ui/ProfileFilterDropdown'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'
import { useManagerPipeline } from '@/features/pipeline/hooks/useManagerPipeline'
import { ManagerPipelineList } from '@/features/pipeline/components/ManagerPipelineList'
import { useUserPipeline } from '@/features/pipeline/hooks/useUserPipeline'
import { CreatePipelineItemForm } from '@/features/pipeline/components/CreatePipelineItemForm'
import { UserPipelineList } from '@/features/pipeline/components/UserPipelineList'
import { useUpdatePipelineItem } from '@/features/pipeline/hooks/useUpdatePipelineItem'
import { useTeamMembers } from '@/features/team/hooks/useTeamMembers'
import { useExportTeamPerformance } from '@/features/pipeline/hooks/useExportTeamPerformance'
import { useTeamTargets, useSaveTeamTarget } from '@/features/pipeline/hooks/useTeamTargets'
import { useOrgPipeline, type OrgManagerStats } from '@/features/pipeline/hooks/useOrgPipeline'
import { TeamManagerPerformanceCard } from '@/features/pipeline/components/TeamManagerPerformanceCard'
import { ExecutiveInterimPipelineSection } from '@/features/pipeline/components/ExecutiveInterimPipelineSection'
import { aggregateOrgSegmentTargets, calculatePipelineStats, evaluatePipelineAlerts } from '@/lib/pipeline-metrics'
import { formatCompactAmount } from '@/lib/formatters'
import { matchesOrgSegment, isDirectionSegmentName } from '@/lib/org-scope'
import { getOrgMonthPeriod } from '@/lib/monthly-cycle'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslation } from '@/providers/I18nProvider'
import { FileDown, Loader2, Target, TrendingUp, X, CheckCircle2, Layers, Banknote, AlertTriangle, Check } from 'lucide-react'

export default function PipelinePage() {
  const { t, lang } = useTranslation()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useCurrentUser()
  const { currency: defaultCurrency, code: userCountryCode } = useProspectingCountryDetails()

  // ── Rôles org ───────────────────────────────────────────────────────────
  const isExecutive = user?.role === 'manager' && user?.orgRole === 'executive'
  const isSeniorManager = user?.role === 'manager' && user?.orgRole === 'senior_manager'
  const isTeamManager = user?.role === 'manager' && user?.orgRole !== 'senior_manager' && user?.orgRole !== 'executive'
  const isOrgSupervisor = isSeniorManager || isExecutive

  // Détermination du pays de l'organisation pour le fuseau horaire officiel
  const orgCountry = useMemo(() => {
    return user?.country || userCountryCode
  }, [user?.country, userCountryCode])

  // Période courante du mois ancrée sur la timezone locale de l'organisation (anti-décalage UTC)
  const currentMonthPeriod = useMemo(() => {
    return getOrgMonthPeriod(orgCountry)
  }, [orgCountry])

  // Sélecteur de période mensuelle (par défaut mois M en cours, modifiable pour bilans M-1, M-2...)
  const [selectedPeriod, setSelectedPeriod] = useState<string>(currentMonthPeriod)

  // Synchronisation si le fuseau ou le mois courant change
  useEffect(() => {
    if (!selectedPeriod) {
      setSelectedPeriod(currentMonthPeriod)
    }
  }, [currentMonthPeriod, selectedPeriod])

  const activePeriod = selectedPeriod || currentMonthPeriod

  // ── Org pipeline (Senior Manager & Executive) ─────────────────────────
  const [filterManagerUid, setFilterManagerUid] = useState<string | undefined>(undefined)
  const [executiveSelectedSegment, setExecutiveSelectedSegment] = useState<string | undefined>(undefined)
  const [coordinatorSelectedSegment, setCoordinatorSelectedSegment] = useState<string | undefined>(undefined)

  // Segments supervisés par le Responsable Exécutif (restreints ou tous)
  const executiveSegments = useMemo(() => {
    if (!isExecutive) return []
    if (Array.isArray(user?.segments) && user.segments.length > 0) {
      return user.segments
    }
    if (user?.segment && user.segment.toUpperCase() !== 'ALL') {
      return [user.segment]
    }
    return []
  }, [isExecutive, user?.segments, user?.segment])

  // Segments d'un Coordinateur (Segment Titulaire + Segments d'intérim avec zone qualifiée)
  const coordinatorSegmentsList = useMemo(() => {
    if (!isSeniorManager) return []
    const list: Array<{ segment: string; display: string; isInterim: boolean }> = []
    if (user?.segment) {
      const titularDisplay = user.displaySegment || (user.zone ? `${user.segment} (${user.zone})` : user.segment)
      list.push({ segment: titularDisplay, display: titularDisplay, isInterim: false })
    }
    if (Array.isArray(user?.interimSegments)) {
      user.interimSegments.forEach((item) => {
        const interimDisplay =
          item.displaySegment || (item.zone ? `${item.segment} (${item.zone})` : item.segment)
        if (interimDisplay && !list.some((l) => l.segment.toLowerCase() === interimDisplay.toLowerCase())) {
          list.push({
            segment: interimDisplay,
            display: interimDisplay,
            isInterim: true
          })
        }
      })
    }
    return list
  }, [isSeniorManager, user?.segment, user?.zone, user?.displaySegment, user?.interimSegments])

  const activeSegment = isExecutive
    ? (executiveSelectedSegment || executiveSegments[0])
    : isSeniorManager && coordinatorSegmentsList.length > 1
      ? (coordinatorSelectedSegment || coordinatorSegmentsList[0]?.segment)
      : undefined

  const orgPipelineQuery = useOrgPipeline({
    managerUid: filterManagerUid,
    period: activePeriod,
    segment: activeSegment
  })
  const selectedManager = filterManagerUid && orgPipelineQuery.data?.managers
    ? orgPipelineQuery.data.managers.find((m: OrgManagerStats) => m.uid === filterManagerUid)
    : undefined

  // Intérims autorisés pour l'Exécutif lorsqu'un Coordinateur est sélectionné (consultation concomitante sans mélange)
  const selectedManagerAuthorizedInterims = useMemo(() => {
    if (!isExecutive || !selectedManager?.isSenior || !Array.isArray(selectedManager.interimSegments)) {
      return []
    }
    const restrictedExecSegments = executiveSegments.filter((s) => !isDirectionSegmentName(s))
    const titularDisplay = selectedManager.displaySegment || selectedManager.segment || ''
    return selectedManager.interimSegments
      .map((it) => {
        const display = it.displaySegment || (it.zone && it.segment ? `${it.segment} (${it.zone})` : it.segment)
        return { segment: display, display }
      })
      .filter((it) => {
        if (!it.display) return false
        if (titularDisplay && it.display.toLowerCase() === titularDisplay.toLowerCase()) return false
        if (restrictedExecSegments.length === 0) return true
        return restrictedExecSegments.some((allowed) => matchesOrgSegment(it.display, allowed))
      })
  }, [isExecutive, selectedManager, executiveSegments])

  const managerPipelineQuery = useManagerPipeline()
  const userPipelineQuery = useUserPipeline()
  const updateMutation = useUpdatePipelineItem()
  const { data: members = [] } = useTeamMembers()
  const [showForm, setShowForm] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [exportFrom, setExportFrom] = useState('')
  const [exportTo, setExportTo] = useState('')
  const { exportPerformance, loading: exportLoading } = useExportTeamPerformance()

  // ── Objectifs (indépendants uniquement) ──────────────────────────────────
  const [showTargets, setShowTargets] = useState(false)
  const [tgtVolume, setTgtVolume] = useState('')
  const [tgtValue, setTgtValue] = useState('')
  const [tgtPeriod, setTgtPeriod] = useState('')
  const isIndependent = user?.role === 'independent'
  const isFree = (user?.plan ?? 'free') === 'free'
  const { data: myTargets } = useTeamTargets(isIndependent ? user?.uid : undefined, undefined, activePeriod)

  // Objectifs d'équipe (TM) ou d'organisation (SM) :
  // - Pour le Team Manager : retourne les objectifs des membres de son équipe sur la période active
  // - Pour le Senior Manager : retourne les objectifs de tous les managers de l'organisation sur la période active
  const { data: allTeamTargets } = useTeamTargets(undefined, undefined, activePeriod)

  // UIDs des commerciaux actuellement membres de l'équipe (exclut support_agent)
  const activeMemberIds = useMemo(() => {
    const s = new Set<string>()
    for (const m of members) {
      if ((m as any).role !== 'support_agent') {
        if (m.uid) s.add(m.uid)
        if (m.accessId) s.add(m.accessId)
      }
    }
    return s
  }, [members])

  // Synthèse consolidée pour le Team Manager (somme des objectifs des membres ACTUELS sur la période active)
  const tmTarget = useMemo(() => {
    if (!isTeamManager || !allTeamTargets?.length) return null

    // 1. Filtrer strictement sur les membres actuellement actifs dans l'équipe
    // 2. Filtrer strictement sur la période active sélectionnée
    const activeTargets = allTeamTargets.filter((t) => {
      const isCurrentMember = Boolean(t.memberId && activeMemberIds.has(t.memberId))
      const isCurrentPeriod = t.period === activePeriod
      return isCurrentMember && isCurrentPeriod
    })

    if (!activeTargets.length) return null

    const targetVolume = activeTargets.reduce(
      (sum, t) => (t.targetVolume != null ? sum + t.targetVolume : sum),
      0
    )
    const targetValue = activeTargets.reduce(
      (sum, t) => (t.targetValue != null ? sum + t.targetValue : sum),
      0
    )
    return {
      memberId: user?.uid || 'team',
      memberName: "Équipe",
      targetVolume: targetVolume > 0 ? targetVolume : null,
      targetValue: targetValue > 0 ? targetValue : null,
      period: activePeriod
    }
  }, [isTeamManager, allTeamTargets, user?.uid, activeMemberIds, activePeriod])

  // Synthèse consolidée pour la supervision (vue globale : somme des objectifs des Team Managers sur la période active)
  const smGlobalTarget = useMemo(() => {
    if (!isOrgSupervisor || !allTeamTargets?.length) return null
    const managersList = orgPipelineQuery.data?.managers ?? []
    // Si managersList n'est pas encore dispo, fallback sur l'exclusion directe du Senior Manager
    const effectiveManagers = managersList.length > 0
      ? managersList
      : (user?.orgRole === 'senior_manager'
        ? [{ uid: user.uid, isSenior: true, orgRole: 'senior_manager' }]
        : [])

    // Ne retenir strictement que les objectifs de la période active sélectionnée
    const monthTargets = allTeamTargets.filter(
      (t) => t.period === activePeriod
    )
    const aggregated = aggregateOrgSegmentTargets(effectiveManagers, monthTargets, activePeriod)
    if (!aggregated.targetVolume && !aggregated.targetValue) return null

    return {
      memberId: 'org',
      memberName: "Organisation",
      targetVolume: aggregated.targetVolume,
      targetValue: aggregated.targetValue,
      period: aggregated.period ?? activePeriod
    }
  }, [isOrgSupervisor, allTeamTargets, orgPipelineQuery.data?.managers, user?.uid, activePeriod])

  // Synthèse ciblée pour la supervision (lorsqu'un Team Manager précis est filtré sur la période active)
  const smFilteredTarget = useMemo(() => {
    if (!isOrgSupervisor || !filterManagerUid || !allTeamTargets?.length) return null
    const specificTargets = allTeamTargets.filter(
      (t) => t.managerUid === filterManagerUid && t.period === activePeriod
    )
    if (!specificTargets.length) return null
    const targetVolume = specificTargets.reduce(
      (sum, t) => (t.targetVolume != null ? sum + t.targetVolume : sum),
      0
    )
    const targetValue = specificTargets.reduce(
      (sum, t) => (t.targetValue != null ? sum + t.targetValue : sum),
      0
    )
    return {
      memberId: filterManagerUid,
      memberName: selectedManager?.name ?? (selectedManager?.isSenior ? (lang === 'en' ? 'Coordinator' : 'Coordinateur') : (lang === 'en' ? 'Supervisor' : 'Superviseur')),
      targetVolume: targetVolume > 0 ? targetVolume : null,
      targetValue: targetValue > 0 ? targetValue : null,
      period: activePeriod
    }
  }, [isOrgSupervisor, filterManagerUid, allTeamTargets, selectedManager?.name, activePeriod])

  const saveTarget = useSaveTeamTarget()
  const prevFreeRef = useRef<boolean>(isFree)

  // ── Fermeture immédiate et rafraîchissement si l'utilisateur repasse à FREE ──
  useEffect(() => {
    if (isFree) {
      setShowTargets(false)
      setShowExport(false)
    }

    // Détection du passage en direct de payant à FREE
    if (!prevFreeRef.current && isFree) {
      userPipelineQuery.refetch()
      router.refresh()
    }
    prevFreeRef.current = isFree
  }, [isFree, router, userPipelineQuery])

  // ── Écoute globale de rétrogradation en direct ───────────────────────────
  useEffect(() => {
    const handleDowngraded = () => {
      setShowTargets(false)
      setShowExport(false)
      userPipelineQuery.refetch()
      router.refresh()
    }

    window.addEventListener('sc:plan-downgraded', handleDowngraded)
    return () => window.removeEventListener('sc:plan-downgraded', handleDowngraded)
  }, [router, userPipelineQuery])

  // Pré-remplir avec les valeurs existantes quand elles arrivent
  useEffect(() => {
    if (!myTargets?.length) return
    const t0 = myTargets[0]!
    if (t0.targetVolume != null) setTgtVolume(String(t0.targetVolume))
    if (t0.targetValue != null) setTgtValue(String(t0.targetValue))
    if (t0.period) setTgtPeriod(t0.period)
  }, [myTargets])

  const stageParam = searchParams.get('stage')?.toLowerCase()
  const activeStage =
    stageParam === 'prospection' || stageParam === 'prospect'
      ? 'prospection'
      : stageParam === 'negociation' || stageParam === 'negotiation'
        ? 'negociation'
        : stageParam === 'conclue' || stageParam === 'conclusion'
          ? 'conclue'
          : null

  async function handleStatusChange(id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') {
    await updateMutation.mutateAsync({ id, data: { status } })
  }

  function handleStageClick(stageId: 'prospection' | 'negociation' | 'conclue') {
    if (activeStage === stageId) {
      router.push('/pipeline')
    } else {
      router.push(`/pipeline?stage=${stageId}`)
    }
  }

  const items = useMemo(() => userPipelineQuery.data ?? [], [userPipelineQuery.data])
  const userStats = useMemo(() => {
    const base = calculatePipelineStats(items as any[])
    const alerts = evaluatePipelineAlerts(items as any[], {
      countryCode: orgCountry,
      lang
    })
    return {
      ...base,
      alertCount: alerts.alertCount,
      overdueCount: alerts.overdueCount,
      stagnantCount: alerts.stagnantCount
    }
  }, [items, orgCountry, lang])
  const userCurrency = orgPipelineQuery.data?.currency || defaultCurrency

  const filteredItems = activeStage
    ? items.filter((i) => {
      if (activeStage === 'prospection')
        return ['prospection', 'prospect'].includes(i.status as string)
      if (activeStage === 'negociation')
        return ['negociation', 'negotiation'].includes(i.status as string)
      if (activeStage === 'conclue') return ['conclue', 'conclusion'].includes(i.status as string)
      return true
    })
    : items

  return (
    <AppShell>
      <PageHeader
        title={t('pipeline.title')}
        subtitle={t('pipeline.subtitle')}
        actions={
          user?.role === 'independent' ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (isFree) {
                    router.push('/upgrade?redirect=/pipeline')
                    return
                  }
                  setShowTargets((v) => !v)
                  setShowExport(false)
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Target size={14} />
                {showTargets && !isFree ? t('pipeline.cancel') : 'Objectifs'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (isFree) {
                    router.push('/upgrade?redirect=/pipeline')
                    return
                  }
                  setShowExport((v) => !v)
                  setShowTargets(false)
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <FileDown size={14} />
                {showExport && !isFree ? t('pipeline.cancel') : 'Exporter'}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
                {showForm ? t('pipeline.cancel') : t('pipeline.addProspect')}
              </Button>
            </div>
          ) : user?.role !== 'manager' ? (
            <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
              {showForm ? t('pipeline.cancel') : t('pipeline.addProspect')}
            </Button>
          ) : undefined
        }
      />

      {/* Barre de stats compacte sur une ligne (48 px, sans bordure imbriquée) */}
      {user?.role === 'member' || user?.role === 'independent' ? (
        <div
          className="rounded-xl border border-border bg-card px-3 py-2 sm:px-3.5 mb-2.5 sm:mb-3"
          style={{ minHeight: 48 }}
        >
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4 min-w-0">
            <div
              className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] min-w-0"
              title={`${userStats.prospectionCount} ${t('pipeline.inProspection')} · ${userStats.negociationCount} ${t('pipeline.inNegotiation')}`}
            >
              <TrendingUp size={13} className="text-primary shrink-0" />
              <span className="text-muted-foreground font-medium truncate">
                {lang === 'en' ? 'Opportunities' : 'Opportunités'}
              </span>
              <span className="font-bold text-foreground tabular-nums shrink-0">{userStats.activeCount}</span>
              {userStats.activeLinesCount > userStats.activeCount && (
                <span className="text-[11px] font-semibold text-primary bg-primary/10 border border-primary/20 rounded px-1.5 py-0.5 tabular-nums shrink-0">
                  {userStats.activeLinesCount} {lang === 'en' ? 'lines' : 'lignes'}
                </span>
              )}
            </div>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

            <div
              className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] min-w-0"
              title={`${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(userStats.activePipelineAmount)} ${userCurrency}`}
            >
              <Banknote size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-muted-foreground font-medium truncate">
                {lang === 'en' ? 'Value' : 'Valeur'}
              </span>
              <span className="font-bold text-foreground tabular-nums shrink-0">
                {formatCompactAmount(userStats.activePipelineAmount, lang)} {userCurrency}
              </span>
            </div>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

            <button
              type="button"
              data-compact-btn="true"
              onClick={() => handleStageClick('conclue')}
              className={`inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] min-w-0 cursor-pointer bg-transparent border-0 p-0 text-left transition-opacity hover:opacity-80 ${
                activeStage === 'conclue' ? 'underline underline-offset-4' : ''
              }`}
              title={
                lang === 'en'
                  ? `Filter closed deals (${userStats.conclueCount})`
                  : `Filtrer les lignes conclues (${userStats.conclueCount})`
              }
            >
              <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-muted-foreground font-medium truncate">
                {lang === 'en' ? 'Closed' : 'Conclues'}
              </span>
              <span className="font-bold text-foreground tabular-nums shrink-0">{userStats.conclueCount}</span>
              {userStats.concludedLines > userStats.conclueCount && (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-1.5 py-0.5 tabular-nums shrink-0">
                  {userStats.concludedLines} {lang === 'en' ? 'lines' : 'lignes'}
                </span>
              )}
            </button>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

            <div
              className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] min-w-0"
              title={`${lang === 'en' ? 'Realized revenue' : 'CA réalisé'} : ${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(userStats.concludedAmount)} ${userCurrency}`}
            >
              <Banknote size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-muted-foreground font-medium truncate">
                {lang === 'en' ? 'Revenue' : 'CA réalisé'}
              </span>
              <span
                className="font-bold tabular-nums shrink-0"
                style={{ color: 'var(--pipeline-concluded-color, #047857)' }}
              >
                {formatCompactAmount(userStats.concludedAmount, lang)} {userCurrency}
              </span>
            </div>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-border" />

            <div
              className="inline-flex items-center gap-1.5 text-[12px] sm:text-[13px] min-w-0"
              title={
                userStats.alertCount > 0
                  ? `${userStats.overdueCount} ${t('pipeline.overdueAlert')} · ${userStats.stagnantCount} ${lang === 'en' ? 'stagnant' : 'stagnant(s)'}`
                  : (t('pipeline.upToDate') || 'À jour')
              }
            >
              {userStats.alertCount > 0 ? (
                <AlertTriangle size={13} className="text-red-500 shrink-0" />
              ) : (
                <Check size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span className="text-muted-foreground font-medium truncate">
                {lang === 'en' ? 'Alerts' : 'Alertes'}
              </span>
              <span
                className={`font-bold tabular-nums shrink-0 ${
                  userStats.alertCount > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {userStats.alertCount}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════
           Vue SUPERVISION (Senior Manager & Direction) – Pipeline consolidé de l'organisation
      ═══════════════════════════════════════════════════════════════ */}
      {isOrgSupervisor ? (
        <>

          {/* ── Commutateur de Segment exclusif pour le Responsable Exécutif ───────────────── */}
          {isExecutive && executiveSegments.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
              <div className="flex items-center gap-2 shrink-0">
                <Layers size={14} className="text-blue-500 shrink-0" />
                <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  {lang === 'en' ? 'Observed Segment :' : 'Segment sous observation :'}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {executiveSegments.map((seg: string) => {
                  const isSelected = (executiveSelectedSegment || executiveSegments[0]) === seg
                  return (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => {
                        setExecutiveSelectedSegment(seg)
                        setFilterManagerUid(undefined)
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${isSelected
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-card text-foreground hover:bg-secondary border border-border'
                        }`}
                    >
                      {seg}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Commutateur étanche de Segment pour le Coordinateur (Titulaire vs Intérim) ── */}
          {isSeniorManager && coordinatorSegmentsList.length > 1 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3 p-3 rounded-xl bg-primary/5 border border-primary/20">
              <div className="flex items-center gap-2 shrink-0">
                <Layers size={14} className="text-primary shrink-0" />
                <span className="text-[11px] font-bold text-primary uppercase tracking-wider">
                  {lang === 'en' ? 'Active Segment :' : 'Segment actif :'}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {coordinatorSegmentsList.map((item) => {
                  const isSelected = (coordinatorSelectedSegment || coordinatorSegmentsList[0]?.segment) === item.segment
                  return (
                    <button
                      key={item.segment}
                      type="button"
                      onClick={() => {
                        setCoordinatorSelectedSegment(item.segment)
                        setFilterManagerUid(undefined)
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${isSelected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'bg-card text-foreground hover:bg-secondary border border-border'
                        }`}
                    >
                      <span>{item.display}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${isSelected
                        ? 'bg-white/20 text-white'
                        : item.isInterim
                          ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                          : 'bg-primary/10 text-primary border border-primary/20'
                        }`}>
                        {item.isInterim ? (lang === 'en' ? 'Interim' : 'Intérim') : (lang === 'en' ? 'Titular' : 'Titulaire')}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Filtre par Senior Manager ou Team Manager */}
          {orgPipelineQuery.data?.managers &&
            orgPipelineQuery.data.managers.length > 0 && (
              <div className="pipeline-tm-filter-sticky flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-4">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--muted-foreground)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    {isExecutive
                      ? (lang === 'en' ? 'Filter by Coordinator :' : 'Filtrer par Coordinateur :')
                      : (t('pipeline.filterByTeamManager') || 'Filtrer par Superviseur :')}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setFilterManagerUid(undefined)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 20,
                      border: !filterManagerUid
                        ? '1px solid var(--primary)'
                        : '1px solid var(--border)',
                      background: !filterManagerUid
                        ? 'var(--primary)'
                        : 'var(--secondary)',
                      color: !filterManagerUid
                        ? '#ffffff'
                        : 'var(--foreground)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      transition: 'all 150ms ease'
                    }}
                  >
                    <span>{t('pipeline.all') || 'Tous'}</span>
                  </button>
                  {(() => {
                    const filteredManagers = orgPipelineQuery.data.managers.filter((m: OrgManagerStats) => {
                      if (m.uid === user?.uid) return false
                      if ((m as any).orgRole === 'executive') return false
                      return isExecutive ? m.isSenior : !m.isSenior
                    })
                    if (filteredManagers.length === 0) return null
                    return (
                      <ProfileFilterDropdown
                        value={filterManagerUid}
                        onChange={(id) => setFilterManagerUid(id)}
                        placeholder={
                          isExecutive
                            ? (lang === 'en' ? 'Select a Coordinator…' : 'Choisir un Coordinateur…')
                            : (lang === 'en' ? 'Select a Supervisor…' : 'Choisir un Superviseur…')
                        }
                        searchPlaceholder={lang === 'en' ? 'Search by name or segment…' : 'Rechercher par nom ou segment…'}
                        emptyLabel={lang === 'en' ? 'No match found' : 'Aucun résultat'}
                        options={filteredManagers.map((mgr: OrgManagerStats) => {
                          const restrictedExecSegments = executiveSegments.filter((s) => !isDirectionSegmentName(s))
                          const mgrInterims =
                            isExecutive && Array.isArray(mgr.interimSegments)
                              ? mgr.interimSegments
                                  .map((it) => it.displaySegment || (it.zone && it.segment ? `${it.segment} (${it.zone})` : it.segment))
                                  .filter((disp) => {
                                    if (!disp) return false
                                    if (restrictedExecSegments.length === 0) return true
                                    return restrictedExecSegments.some((allowed) => matchesOrgSegment(disp, allowed))
                                  })
                              : []
                          return {
                            id: mgr.uid,
                            label: mgr.name || mgr.email || (isExecutive ? (lang === 'en' ? 'Coordinator' : 'Coordinateur') : (lang === 'en' ? 'Supervisor' : 'Superviseur')),
                            badge: mgr.displaySegment || mgr.segment || null,
                            meta: mgrInterims.length > 0
                              ? (lang === 'en' ? `+ Interim: ${mgrInterims.join(', ')}` : `+ Intérim : ${mgrInterims.join(', ')}`)
                              : null
                          }
                        })}
                      />
                    )
                  })()}

                </div>
              </div>
            )}

          {/* Liste consolidée org */}
          <DataCard
            title={
              selectedManager
                ? undefined
                : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      {isExecutive
                        ? (lang === 'en'
                          ? `Consolidated Pipeline – Segment : ${activeSegment || 'All'}`
                          : `Pipeline Consolidé – Segment : ${activeSegment || 'Tous'}`)
                        : (t('pipeline.orgPipeline') || (lang === 'en' ? 'Teams Pipeline' : 'Pipeline des Équipes'))}
                    </span>
                  </div>
                )
            }
            subtitle={
              selectedManager
                ? undefined
                : isExecutive
                  ? (lang === 'en' ? 'All opportunities in the segment' : 'Toutes les opportunités du segment')
                  : (t('pipeline.orgPipelineSubtitle') || (lang === 'en' ? 'All opportunities across your teams' : 'Toutes les opportunités de vos équipes'))
            }
          >
            {orgPipelineQuery.isLoading ? <PipelineSkeleton columns={3} /> : null}
            {!orgPipelineQuery.isLoading && (
              <TeamManagerPerformanceCard
                manager={selectedManager}
                managers={orgPipelineQuery.data?.managers}
                items={
                  ((selectedManager
                    ? (selectedManager.isSenior
                      ? orgPipelineQuery.data?.items?.filter((i) => {
                        const smUid = selectedManager.uid
                        const mgr = (orgPipelineQuery.data?.managers || []).find((m) => m.uid === (i as any).managerUid)
                        return (i as any).managerUid === smUid || (i as any).seniorManagerUid === smUid || (mgr && (mgr as any).seniorManagerUid === smUid)
                      })
                      : orgPipelineQuery.data?.items?.filter((i) => (i as any).managerUid === selectedManager.uid))
                    : orgPipelineQuery.data?.items?.filter(
                      (i) =>
                        (i as any).managerOrgRole !== 'senior_manager' &&
                        (i as any).managerOrgRole !== 'executive' &&
                        (i as any).managerUid !== user?.uid
                    )) ?? []) as Parameters<typeof TeamManagerPerformanceCard>[0]['items']
                }
                onClear={() => setFilterManagerUid(undefined)}
                targets={selectedManager ? smFilteredTarget : smGlobalTarget}
                membersCount={
                  selectedManager
                    ? (selectedManager.stats?.salespeopleCount ?? 0)
                    : (orgPipelineQuery.data?.totalSalespeopleCount ?? 0)
                }
                supervisorsCount={
                  selectedManager
                    ? (selectedManager.isSenior
                        ? (selectedManager.stats?.supervisorsCount ?? 0)
                        : 0)
                    : orgPipelineQuery.data?.totalSupervisorsCount
                }
                isExecutive={isExecutive}
                interimZoneLabel={
                  isSeniorManager
                    ? coordinatorSegmentsList.find((s) => s.segment === activeSegment && s.isInterim)?.display
                    : undefined
                }
                currency={orgPipelineQuery.data?.currency || defaultCurrency}
                selectedPeriod={activePeriod}
                onSelectPeriod={setSelectedPeriod}
                countryCode={orgCountry}
                observedSegment={activeSegment}
              />
            )}
            {!orgPipelineQuery.isLoading && !orgPipelineQuery.data?.items?.length ? (
              <EmptyState
                illustration="/illustrations/empty-states/empty-pipeline.png"
                title={t('pipeline.noProspect')}
                description={
                  selectedManager
                    ? (lang === 'en'
                      ? "This Supervisor doesn't have any registered opportunities yet."
                      : "Ce Superviseur n'a pas encore d'opportunités enregistrées.")
                    : (lang === 'en'
                      ? "Your Supervisors don't have any registered opportunities yet."
                      : "Vos Superviseurs n'ont pas encore d'opportunités enregistrées.")
                }
              />
            ) : null}
            {orgPipelineQuery.data?.items?.length ? (
              <ManagerPipelineList
                items={
                  orgPipelineQuery.data.items as Parameters<typeof ManagerPipelineList>[0]['items']
                }
                members={members}
                managerUid={user?.uid}
                showTargets={false}
                isOrgView
                managers={orgPipelineQuery.data?.managers}
                observedSegment={activeSegment}
                currency={orgPipelineQuery.data?.currency || defaultCurrency}
                countryCode={orgCountry}
              />
            ) : null}
          </DataCard>

          {/* ── Pipelines d'intérim concomitants (vue Executive uniquement, strictement isolés du titulaire) ── */}
          {isExecutive &&
            selectedManager?.isSenior &&
            selectedManagerAuthorizedInterims.map((interim) => (
              <ExecutiveInterimPipelineSection
                key={interim.display}
                coordinator={selectedManager}
                interimDisplay={interim.display}
                period={activePeriod}
                orgCountry={orgCountry}
                members={members}
                userUid={user?.uid}
              />
            ))}
        </>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════
           Vue TEAM MANAGER – Pipeline de son équipe uniquement
      ═══════════════════════════════════════════════════════════════ */}
      {isTeamManager ? (
        <DataCard title={t('pipeline.teamView')} subtitle={t('pipeline.teamSubtitle')}>
          {managerPipelineQuery.isLoading ? <PipelineSkeleton columns={3} /> : null}
          {!managerPipelineQuery.isLoading && (
            <TeamManagerPerformanceCard
              manager={undefined}
              managers={undefined}
              items={
                (managerPipelineQuery.data ?? []) as Parameters<typeof TeamManagerPerformanceCard>[0]['items']
              }
              targets={tmTarget}
              context="team"
              membersCount={members.filter((m) => (m as any).role !== 'support_agent').length}
              currency={orgPipelineQuery.data?.currency || defaultCurrency}
              selectedPeriod={activePeriod}
              onSelectPeriod={setSelectedPeriod}
              countryCode={orgCountry}
            />
          )}
          {!managerPipelineQuery.isLoading && !managerPipelineQuery.data?.length ? (
            <EmptyState
              illustration="/illustrations/empty-states/empty-pipeline.png"
              title={t('pipeline.noProspect')}
              description={t('pipeline.teamNoProspect')}
            />
          ) : null}
          {managerPipelineQuery.data?.length ? (
            <ManagerPipelineList
              items={managerPipelineQuery.data as any[]}
              members={members}
              managerUid={user?.uid}
              enableArchive
              currency={orgPipelineQuery.data?.currency || defaultCurrency}
              countryCode={orgCountry}
            />
          ) : null}
        </DataCard>
      ) : null}

      {/* Vue member/independent */}
      {user?.role === 'member' || user?.role === 'independent' ? (
        <>
          {/* ── Panneau Objectifs (indépendants uniquement) ──────────────── */}
          {isIndependent && !isFree && showTargets && (
            <DataCard
              title="Mes objectifs"
              subtitle="Définis ton objectif de volume (nombre d'opportunités conclues) et de valeur (CA en FCFA) pour la période choisie."
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                  {/* Volume */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}
                    >
                      Volume (opportunités conclues)
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="ex : 10"
                      value={tgtVolume}
                      onChange={(e) => setTgtVolume(e.target.value)}
                      style={{
                        height: 36,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--background)',
                        color: 'var(--foreground)',
                        fontSize: 13,
                        outline: 'none'
                      }}
                    />
                  </div>
                  {/* Valeur */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}
                    >
                      Valeur cible (FCFA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="ex : 500000"
                      value={tgtValue}
                      onChange={(e) => setTgtValue(e.target.value)}
                      style={{
                        height: 36,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--background)',
                        color: 'var(--foreground)',
                        fontSize: 13,
                        outline: 'none'
                      }}
                    />
                  </div>
                  {/* Période */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}
                    >
                      Période
                    </label>
                    <input
                      type="text"
                      placeholder="ex : 2026-Q1, 2026-01"
                      value={tgtPeriod}
                      onChange={(e) => setTgtPeriod(e.target.value)}
                      style={{
                        height: 36,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--background)',
                        color: 'var(--foreground)',
                        fontSize: 13,
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTgtVolume('')
                      setTgtValue('')
                      setTgtPeriod('')
                    }}
                    style={{ fontSize: 12 }}
                  >
                    Réinitialiser
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={saveTarget.isPending}
                    onClick={() => {
                      if (!user?.uid) return
                      saveTarget.mutate({
                        memberId: user.uid,
                        memberName: user.name ?? user.email ?? '',
                        targetVolume: tgtVolume ? Number(tgtVolume) : null,
                        targetValue: tgtValue ? Number(tgtValue) : null,
                        period: tgtPeriod || null
                      })
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                  >
                    {saveTarget.isPending ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Target size={13} />
                    )}
                    {saveTarget.isPending ? 'Enregistrement...' : 'Enregistrer les objectifs'}
                  </Button>
                </div>
              </div>
            </DataCard>
          )}
          {/* ── Panneau d'export (indépendants uniquement) ──────────────── */}
          {user?.role === 'independent' && !isFree && showExport && (
            <DataCard
              title="Exporter mon pipeline"
              subtitle="Télécharge un fichier Excel (.xlsx) avec ta synthèse et le détail de tes opportunités."
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}
                    >
                      Du
                    </label>
                    <input
                      type="date"
                      value={exportFrom}
                      onChange={(e) => setExportFrom(e.target.value)}
                      style={{
                        height: 36,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--background)',
                        color: 'var(--foreground)',
                        fontSize: 13,
                        outline: 'none'
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--muted-foreground)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}
                    >
                      Au
                    </label>
                    <input
                      type="date"
                      value={exportTo}
                      onChange={(e) => setExportTo(e.target.value)}
                      style={{
                        height: 36,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--background)',
                        color: 'var(--foreground)',
                        fontSize: 13,
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setExportFrom('')
                      setExportTo('')
                    }}
                    style={{ fontSize: 12 }}
                  >
                    Réinitialiser
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      void exportPerformance({
                        from: exportFrom || undefined,
                        to: exportTo || undefined
                      })
                    }
                    disabled={exportLoading}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                  >
                    {exportLoading ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <FileDown size={13} />
                    )}
                    {exportLoading ? 'Génération...' : 'Télécharger le rapport'}
                  </Button>
                </div>
              </div>
            </DataCard>
          )}

          {showForm ? (
            <DataCard
              title={t('pipeline.addProspectTitle')}
              subtitle={t('pipeline.addProspectSubtitle')}
            >
              <CreatePipelineItemForm onSuccess={() => setShowForm(false)} />
            </DataCard>
          ) : null}

          <DataCard
            title={t('pipeline.myPipeline')}
            subtitle={
              activeStage
                ? `${t('search.filterByStage')} ${activeStage === 'prospection'
                  ? t('pipeline.prospection')
                  : activeStage === 'negociation'
                    ? t('pipeline.negotiation')
                    : t('pipeline.closed')
                } (${filteredItems.length})`
                : undefined
            }
            actions={
              activeStage ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push('/pipeline')}
                  style={{ fontSize: 12, height: 30, padding: '0 10px' }}
                >
                  <X size={12} className="inline mr-1 shrink-0" />
                  <span>{t('search.clearStageFilter')}</span>
                </Button>
              ) : undefined
            }
          >
            {userPipelineQuery.isLoading ? <PipelineSkeleton columns={4} /> : null}
            {!userPipelineQuery.isLoading && items.length === 0 ? (
              <EmptyState
                illustration="/illustrations/empty-states/empty-pipeline.png"
                title={t('pipeline.emptyPipeline')}
                description={t('pipeline.emptyPipelineDesc')}
                action={{
                  label: t('pipeline.addProspectTitle') || 'Ajouter une opportunité',
                  onClick: () => setShowForm(true),
                  variant: 'primary'
                }}
              />
            ) : null}
            {!userPipelineQuery.isLoading && items.length > 0 && filteredItems.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px' }}>
                <p style={{ color: 'var(--muted-foreground)', marginBottom: 12, fontSize: 14 }}>
                  {t('search.noProspectInStage')}
                </p>
                <Button variant="outline" size="sm" onClick={() => router.push('/pipeline')}>
                  {t('search.showAllProspects')}
                </Button>
              </div>
            ) : null}
            {filteredItems.length > 0 ? (
              <UserPipelineList
                items={filteredItems as any[]}
                onStatusChange={handleStatusChange}
                activeStage={activeStage}
                currency={userCurrency}
                countryCode={orgCountry}
              />
            ) : null}
          </DataCard>
        </>
      ) : null}
    </AppShell>
  )
}
