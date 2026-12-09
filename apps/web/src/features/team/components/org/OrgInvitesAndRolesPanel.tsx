'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { CardActionsMenu } from '@/components/ui/index'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from '@/providers/I18nProvider'
import { DEPLOYMENT_CONFIG } from '@/lib/deployment-config'
import { Briefcase, Check, ChevronDown, Crown, Link2, Settings2, Users2 } from 'lucide-react'
import { CoordinatorManageModal } from './CoordinatorManageModal'
import type { OrgCoordinatorItem, OrgData, OrgExecutiveItem } from './types'

interface OrgInvitesAndRolesPanelProps {
  orgData: OrgData | null
  isPrimarySeniorManager: boolean
  onOrgChange: (updater: (prev: OrgData | null) => OrgData | null) => void
  onRefreshOrg: () => Promise<void>
}

export function OrgInvitesAndRolesPanel({
  orgData,
  isPrimarySeniorManager,
  onOrgChange,
  onRefreshOrg
}: OrgInvitesAndRolesPanelProps) {
  const { user } = useCurrentUser()
  const { pushToast } = useToast()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  // États d'invitation
  const [generatingInvite, setGeneratingInvite] = useState<'tm' | 'sm' | 'executive' | null>(null)
  const [copiedTmInvite, setCopiedTmInvite] = useState(false)
  const [copiedSmInvite, setCopiedSmInvite] = useState(false)
  const [copiedExecutiveInvite, setCopiedExecutiveInvite] = useState(false)

  const [tmZoneInput, setTmZoneInput] = useState('')
  const [smSegmentInput, setSmSegmentInput] = useState('')
  const [smZoneInput, setSmZoneInput] = useState('')

  const [executiveCustomLabel, setExecutiveCustomLabel] = useState('')
  const [isExecutiveAllSegments, setIsExecutiveAllSegments] = useState(true)
  const [selectedExecutiveSegments, setSelectedExecutiveSegments] = useState<string[]>([])
  const [executiveSegmentsDropdownOpen, setExecutiveSegmentsDropdownOpen] = useState(false)
  const executiveSegmentsDropdownRef = useRef<HTMLDivElement>(null)

  // Modale gestion Coordinateur sélectionné (SM1 uniquement)
  const [managedCoordinator, setManagedCoordinator] = useState<OrgCoordinatorItem | null>(null)

  // Édition des segments d'un Exécutif existant (SM1)
  const [editingExecUid, setEditingExecUid] = useState<string | null>(null)
  const [editingExecAll, setEditingExecAll] = useState(true)
  const [editingExecSegments, setEditingExecSegments] = useState<string[]>([])
  const [savingExecSegments, setSavingExecSegments] = useState(false)
  const [revokingExecUid, setRevokingExecUid] = useState<string | null>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        executiveSegmentsDropdownRef.current &&
        !executiveSegmentsDropdownRef.current.contains(event.target as Node)
      ) {
        setExecutiveSegmentsDropdownOpen(false)
      }
    }
    if (executiveSegmentsDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [executiveSegmentsDropdownOpen])

  const existingOrgSegments = useMemo(() => {
    const set = new Set<string>()
    const cur = orgData?.segment || user?.segment
    if (cur?.trim()) {
      const base = cur.split('(')[0]?.trim().toUpperCase()
      if (base) set.add(base)
    }
    ;(orgData?.managers || []).forEach((m) => {
      if (m.isSenior && m.segment?.trim()) {
        const base = m.segment.split('(')[0]?.trim().toUpperCase()
        if (base) set.add(base)
      }
    })
    return Array.from(set)
  }, [orgData?.segment, orgData?.managers, user?.segment])

  const userZone = (user as { zone?: string | null } | null)?.zone
  const userSegment = user?.segment
  const userName = user?.name
  const userEmail = user?.email

  const coordinatorSegments = useMemo(() => {
    const grouped = new Map<string, { segment: string; names: string[]; isCurrent: boolean }>()

    const addEntry = (
      rawSeg: string | null | undefined,
      zone: string | null | undefined,
      name: string,
      isCurrent: boolean
    ) => {
      if (!rawSeg?.trim()) return
      const clean = rawSeg.trim()
      const base = clean.split('(')[0]?.trim().toUpperCase() || clean.toUpperCase()
      const zoneSuffix = zone?.trim() ? ` (${zone.trim()})` : ''
      const label = `${name}${zoneSuffix}`
      const existing = grouped.get(base)
      if (!existing) {
        grouped.set(base, { segment: base, names: [label], isCurrent })
      } else {
        if (!existing.names.includes(label)) existing.names.push(label)
        if (isCurrent) existing.isCurrent = true
      }
    }

    addEntry(
      orgData?.segment || userSegment,
      orgData?.zone || userZone,
      userName || userEmail || (isEn ? 'Me' : 'Moi-même'),
      true
    )

    ;(orgData?.managers || []).forEach((m) => {
      if (m.isCurrent || !m.isSenior) return
      addEntry(m.segment, m.zone, m.name || m.email, false)
    })

    ;(orgData?.availableSegments || []).forEach((seg) => {
      const clean = seg.trim().toUpperCase()
      if (clean && !grouped.has(clean)) {
        grouped.set(clean, { segment: clean, names: [], isCurrent: false })
      }
    })

    return Array.from(grouped.values()).map((g) => ({
      segment: g.segment,
      coordinatorName: g.names.join(', '),
      isCurrent: g.isCurrent
    }))
  }, [
    orgData?.segment,
    orgData?.zone,
    orgData?.managers,
    orgData?.availableSegments,
    userSegment,
    userZone,
    userName,
    userEmail,
    isEn
  ])

  const executiveSegmentsButtonLabel = useMemo(() => {
    if (isExecutiveAllSegments) {
      return isEn
        ? 'All segments (Global Oversight)'
        : 'Tous les segments (Supervision Globale)'
    }
    if (selectedExecutiveSegments.length === 0) {
      return isEn ? 'Select segments…' : 'Sélectionner les segments…'
    }
    if (selectedExecutiveSegments.length === 1) {
      return `Segment : ${selectedExecutiveSegments[0]}`
    }
    return `${selectedExecutiveSegments.length} ${isEn ? 'segments selected' : 'segments sélectionnés'}`
  }, [isExecutiveAllSegments, selectedExecutiveSegments, isEn])

  const currentDisplaySegment =
    orgData?.displaySegment ||
    (orgData?.zone
      ? `${orgData.segment} (${orgData.zone})`
      : orgData?.segment ||
        (user as any)?.displaySegment ||
        ((user as any)?.zone
          ? `${user?.segment} (${(user as any).zone})`
          : user?.segment || t('team.orgGovernance.segmentDefault')))

  const generateAndCopyTmInvite = async () => {
    if (!tmZoneInput.trim()) return
    setGeneratingInvite('tm')
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: 'team_manager',
          zone: tmZoneInput.trim() || undefined
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur génération lien')
      await navigator.clipboard.writeText(data.inviteUrl)
      setCopiedTmInvite(true)
      setTimeout(() => setCopiedTmInvite(false), 2500)
      pushToast({
        type: 'success',
        title: t('team.orgGovernance.tmInviteSuccessTitle'),
        description: t('team.orgGovernance.tmInviteSuccessDesc').replace(
          '{segment}',
          data.displaySegment || data.segment || t('team.orgGovernance.segmentDefault')
        )
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: t('team.orgGovernance.inviteErrorTitle'),
        description: err.message || t('team.orgGovernance.inviteErrorFallback')
      })
    } finally {
      setGeneratingInvite(null)
    }
  }

  const generateAndCopySmInvite = async () => {
    const chosenSegment = smSegmentInput.trim().toUpperCase()
    const chosenZone = smZoneInput.trim()
    if (!chosenSegment || !chosenZone) {
      pushToast({
        type: 'error',
        title: isEn ? 'Missing fields' : 'Champs obligatoires',
        description: isEn
          ? 'Both market segment and zone are required.'
          : "Le segment d'activité et la zone sont obligatoires."
      })
      return
    }
    setGeneratingInvite('sm')
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/invite-sm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ segment: chosenSegment, zone: chosenZone })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur génération lien Coordinateur')
      await navigator.clipboard.writeText(data.inviteUrl)
      setCopiedSmInvite(true)
      setTimeout(() => setCopiedSmInvite(false), 2500)
      pushToast({
        type: 'success',
        title: t('team.orgGovernance.smInviteSuccessTitle') || 'Lien Coordinateur copié !',
        description: `${isEn ? 'Coordinator invite link for' : "Lien d'invitation copié pour"} : ${chosenSegment} (${chosenZone})`
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: t('team.orgGovernance.inviteErrorTitle'),
        description: err.message || t('team.orgGovernance.inviteErrorFallback')
      })
    } finally {
      setGeneratingInvite(null)
    }
  }

  const generateAndCopyExecutiveInvite = async () => {
    if (!executiveCustomLabel.trim()) return
    setGeneratingInvite('executive')
    try {
      const token = await user?.getIdToken()
      const chosenSegments = isExecutiveAllSegments ? [] : selectedExecutiveSegments
      const chosenSegment = chosenSegments.length === 1 ? chosenSegments[0] : null
      const res = await fetch('/api/team/org/invite-executive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          customRoleLabel: executiveCustomLabel.trim() || null,
          segments: chosenSegments,
          segment: chosenSegment
        })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(
          data.error || (isEn ? 'Error generating Executive link' : 'Erreur génération lien Direction')
        )
      }
      await navigator.clipboard.writeText(data.inviteUrl)
      setCopiedExecutiveInvite(true)
      setTimeout(() => setCopiedExecutiveInvite(false), 2500)
      const labelDisplay =
        executiveCustomLabel.trim() || (isEn ? 'Executive Management' : 'Direction Générale')
      const scopeDisplay = isExecutiveAllSegments
        ? isEn
          ? ' (Global Supervision – All segments)'
          : ' (Supervision Globale – Tous les segments)'
        : chosenSegments.length === 1
          ? ` (Segment: ${chosenSegments[0]})`
          : ` (Segments: ${chosenSegments.join(', ')})`
      pushToast({
        type: 'success',
        title: isEn ? `${labelDisplay} link generated!` : `Lien ${labelDisplay} généré !`,
        description: isEn
          ? `The invite link for ${labelDisplay}${scopeDisplay} has been copied to clipboard.`
          : `Le lien d'invitation pour ${labelDisplay}${scopeDisplay} a été copié dans le presse-papier.`
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: t('team.orgGovernance.inviteErrorTitle'),
        description: err.message || t('team.orgGovernance.inviteErrorFallback')
      })
    } finally {
      setGeneratingInvite(null)
    }
  }

  const startEditingExecSegments = (exec: OrgExecutiveItem) => {
    const hasSpecific = Array.isArray(exec.segments) && exec.segments.length > 0
    setEditingExecUid(exec.uid)
    setEditingExecAll(!hasSpecific)
    setEditingExecSegments(hasSpecific ? exec.segments! : [])
  }

  const saveExecSegments = async (execUid: string) => {
    if (!user) return
    setSavingExecSegments(true)
    try {
      const token = await user.getIdToken()
      const payloadSegments = editingExecAll ? 'ALL' : editingExecSegments
      const res = await fetch('/api/team/executives/segments', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ executiveUid: execUid, segments: payloadSegments })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      onOrgChange((prev) =>
        prev
          ? {
              ...prev,
              executives: (prev.executives || []).map((ex) =>
                ex.uid === execUid
                  ? { ...ex, segments: data.segments, segment: data.segment }
                  : ex
              )
            }
          : prev
      )
      setEditingExecUid(null)
      pushToast({
        type: 'success',
        title: isEn ? 'Observed segments updated' : 'Segments d’observation mis à jour',
        description:
          editingExecAll || editingExecSegments.length === 0
            ? isEn
              ? 'Executive now has global oversight across all segments.'
              : 'L’Exécutif dispose désormais d’une supervision globale.'
            : `${isEn ? 'Active segments:' : 'Segments actifs :'} ${editingExecSegments.join(', ')}`
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Update failed' : 'Échec de la mise à jour',
        description: err?.message || 'Erreur inconnue'
      })
    } finally {
      setSavingExecSegments(false)
    }
  }

  const revokeExecutive = async (exec: OrgExecutiveItem) => {
    if (!user) return
    setRevokingExecUid(exec.uid)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/team/executives/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ executiveUid: exec.uid })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          data.message || data.error || (isEn ? 'Error revoking executive' : 'Erreur lors de la révocation')
        )
      }
      onOrgChange((prev) =>
        prev
          ? { ...prev, executives: (prev.executives || []).filter((ex) => ex.uid !== exec.uid) }
          : prev
      )
      await onRefreshOrg()
      pushToast({
        type: 'success',
        title: isEn ? 'Executive revoked' : 'Responsable Exécutif révoqué',
        description: isEn
          ? `${exec.name} has been detached from the organization and returned to the FREE plan.`
          : `${exec.name} a perdu ses droits d'organisation et est repassé au forfait FREE.`
      })
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: isEn ? 'Revocation failed' : 'Échec de la révocation',
        description: err?.message || 'Erreur inconnue'
      })
    } finally {
      setRevokingExecUid(null)
    }
  }

  const showExecutiveSection =
    isPrimarySeniorManager && (user?.plan === 'enterprise' || DEPLOYMENT_CONFIG.isEnterprise)

  return (
    <div className="flex flex-col gap-3.5">
      {/* 1. Liens d'invitation */}
      <div className={`grid grid-cols-1 ${isPrimarySeniorManager ? 'lg:grid-cols-2' : ''} gap-3.5`}>
        {/* Inviter un Superviseur */}
        <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-elevation-1">
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Users2 size={15} className="text-primary shrink-0" />
                <span className="font-bold text-[13.5px] text-foreground">
                  {t('team.orgGovernance.tmInviteTitle')}
                </span>
                <InfoTooltip
                  placement="top"
                  size={13}
                  content={t('team.orgGovernance.tmInviteTooltip')}
                />
              </div>
              <span className="text-[11px] font-bold text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded-md">
                {t('team.orgGovernance.tmSegmentBadge').replace('{segment}', currentDisplaySegment)}
              </span>
            </div>

            <div className="mt-3">
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                {isEn ? 'Specific zone / sub-zone *' : 'Sous-zone / Zone spécifique *'}
              </label>
              <input
                type="text"
                placeholder={
                  orgData?.zone
                    ? isEn
                      ? `e.g. ${orgData.zone} 1, ${orgData.zone} 2…`
                      : `ex: ${orgData.zone} 1, ${orgData.zone} 2…`
                    : isEn
                      ? 'e.g. Littoral 1, Littoral 2…'
                      : 'ex: Littoral 1, Littoral 2…'
                }
                value={tmZoneInput}
                onChange={(e) => setTmZoneInput(e.target.value)}
                maxLength={40}
                className="w-full h-9 rounded-lg border border-primary/40 bg-card px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {tmZoneInput.trim() && (orgData?.segment || user?.segment) && (
                <p className="mt-1.5 mb-0 text-[11px] text-primary font-medium">
                  {isEn ? 'Supervisor label:' : 'Libellé Superviseur :'}{' '}
                  <span className="font-bold">
                    {(orgData?.segment || user?.segment || '').split('(')[0]?.trim().toUpperCase()} (
                    {tmZoneInput.trim()})
                  </span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void generateAndCopyTmInvite()}
            disabled={generatingInvite === 'tm' || !tmZoneInput.trim()}
            className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 dark:bg-primary/20 px-3 py-2 text-[12.5px] font-bold text-primary transition-colors hover:bg-primary/20 dark:hover:bg-primary/30 cursor-pointer disabled:bg-secondary disabled:text-muted-foreground disabled:border-border disabled:cursor-not-allowed shadow-xs"
          >
            {copiedTmInvite ? (
              <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Link2 size={14} className="shrink-0" />
            )}
            {copiedTmInvite
              ? t('team.orgGovernance.tmLinkCopied')
              : generatingInvite === 'tm'
                ? t('team.orgGovernance.generating')
                : t('team.orgGovernance.copyTmLink')}
          </button>
        </div>

        {/* Inviter un Coordinateur (SM1 uniquement) */}
        {isPrimarySeniorManager && (
          <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-elevation-1">
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Crown size={15} className="text-primary shrink-0" />
                  <span className="font-bold text-[13.5px] text-foreground">
                    {t('team.orgGovernance.smInviteTitle')}
                  </span>
                  <InfoTooltip
                    placement="top"
                    size={13}
                    content={t('team.orgGovernance.smInviteTooltip')}
                  />
                </div>
                <span className="text-[11px] font-bold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
                  {t('team.orgGovernance.smNewSegmentBadge')}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                    {isEn ? 'Market segment *' : "Segment d'activité (Marché) *"}
                  </label>
                  <input
                    type="text"
                    list="existing-org-segments"
                    placeholder={isEn ? 'e.g. SOHO, SME, CORP…' : 'ex: SOHO, PME, GRANDS COMPTES…'}
                    value={smSegmentInput}
                    onChange={(e) => setSmSegmentInput(e.target.value)}
                    maxLength={40}
                    className="w-full h-9 rounded-lg border border-border bg-card px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary uppercase"
                  />
                  {existingOrgSegments.length > 0 && (
                    <datalist id="existing-org-segments">
                      {existingOrgSegments.map((seg) => (
                        <option key={seg} value={seg} />
                      ))}
                    </datalist>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                    {isEn ? 'Zone *' : 'Zone *'}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      isEn ? 'e.g. Littoral, Centre, Direct…' : 'ex: Littoral, Centre, Canal Direct…'
                    }
                    value={smZoneInput}
                    onChange={(e) => setSmZoneInput(e.target.value)}
                    maxLength={40}
                    className="w-full h-9 rounded-lg border border-border bg-card px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                </div>
              </div>

              {(smSegmentInput.trim() || smZoneInput.trim()) && (
                <p className="mt-1.5 mb-0 text-[11px] text-primary font-medium">
                  {isEn ? 'Coordinator label:' : 'Libellé Coordinateur :'}{' '}
                  <span className="font-bold">
                    {smSegmentInput.trim().toUpperCase() || 'N/D'} ({smZoneInput.trim() || 'N/D'})
                  </span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => void generateAndCopySmInvite()}
              disabled={generatingInvite === 'sm' || !smSegmentInput.trim() || !smZoneInput.trim()}
              className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-3 py-2 text-[12.5px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer disabled:bg-secondary disabled:text-muted-foreground disabled:border-border disabled:cursor-not-allowed shadow-xs"
            >
              {copiedSmInvite ? (
                <Check size={14} className="text-emerald-300" />
              ) : (
                <Link2 size={14} className="shrink-0" />
              )}
              {copiedSmInvite
                ? t('team.orgGovernance.smLinkCopied')
                : generatingInvite === 'sm'
                  ? t('team.orgGovernance.generating')
                  : t('team.orgGovernance.copySmLink')}
            </button>
          </div>
        )}
      </div>

      {/* 2. Inviter un Responsable Exécutif (Enterprise, SM1 uniquement) */}
      {showExecutiveSection && (
        <div className="rounded-xl border border-border bg-card p-4 shadow-elevation-1 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Briefcase size={15} className="text-primary shrink-0" />
              <span className="font-bold text-[13.5px] text-foreground">
                {isEn ? 'Invite an Executive Manager' : 'Inviter un Responsable Exécutif'}
              </span>
              <InfoTooltip
                placement="top"
                size={13}
                content={
                  isEn
                    ? 'Generates a secure access link for a senior executive (CEO, CFO, Chair, Auditor…). Grants read-only access to the consolidated dashboard and super-exports.'
                    : "Génère un lien d'accès sécurisé pour un responsable de haut niveau (DG, DAF, Président, Auditeur…). Donne accès au tableau de bord consolidé en lecture seule et aux super-exports."
                }
              />
            </div>
            <span className="text-[11px] font-bold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
              {isEn ? 'Enterprise Option · Read-Only' : 'Option Enterprise · Lecture Seule'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                {isEn ? 'Title / Role of invited person *' : 'Titre / Fonction de la personne *'}
              </label>
              <input
                type="text"
                placeholder={isEn ? 'e.g. CEO, Chair, CFO…' : 'ex: Directeur Général, DAF…'}
                value={executiveCustomLabel}
                onChange={(e) => setExecutiveCustomLabel(e.target.value)}
                maxLength={60}
                className="w-full h-9 rounded-lg border border-border bg-card px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <div className="relative" ref={executiveSegmentsDropdownRef}>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                {isEn ? 'Observed Segments' : 'Segments sous observation'}
              </label>
              <button
                type="button"
                onClick={() => setExecutiveSegmentsDropdownOpen((prev) => !prev)}
                className="w-full h-9 flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-[12.5px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary cursor-pointer text-left"
              >
                <span className="truncate font-medium">{executiveSegmentsButtonLabel}</span>
                <ChevronDown
                  size={14}
                  className={`text-muted-foreground shrink-0 transition-transform duration-150 ${
                    executiveSegmentsDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {executiveSegmentsDropdownOpen && (
                <div
                  className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-xl border border-border shadow-elevation-3 p-2.5 space-y-2 max-h-60 overflow-y-auto"
                  style={{ backgroundColor: 'var(--card)' }}
                >
                  <label className="flex items-center gap-2.5 cursor-pointer text-[12px] font-semibold text-foreground hover:text-primary transition-colors p-1.5 rounded-lg hover:bg-primary/10">
                    <input
                      type="checkbox"
                      checked={isExecutiveAllSegments}
                      onChange={(e) => {
                        setIsExecutiveAllSegments(e.target.checked)
                        if (e.target.checked) {
                          setSelectedExecutiveSegments([])
                        } else if (coordinatorSegments.length > 0 && coordinatorSegments[0]?.segment) {
                          setSelectedExecutiveSegments([coordinatorSegments[0].segment])
                        }
                      }}
                      className="rounded border-primary h-3.5 w-3.5 cursor-pointer"
                    />
                    <span>
                      {isEn
                        ? 'All organization segments (Global Oversight)'
                        : 'Tous les segments de l’organisation (Supervision Globale)'}
                    </span>
                  </label>

                  {coordinatorSegments.length > 0 && (
                    <div className="border-t border-border/60 pt-2 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 pb-1">
                        {isEn ? 'Or select specific segments:' : 'Ou segments spécifiques :'}
                      </span>
                      {coordinatorSegments.map((c) => {
                        const isChecked =
                          !isExecutiveAllSegments && selectedExecutiveSegments.includes(c.segment)
                        return (
                          <label
                            key={c.segment}
                            className="flex items-center gap-2.5 cursor-pointer text-[11.5px] text-foreground hover:text-primary transition-colors p-1.5 rounded-lg hover:bg-primary/10"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setIsExecutiveAllSegments(false)
                                  setSelectedExecutiveSegments((prev) => [...prev, c.segment])
                                } else {
                                  const next = selectedExecutiveSegments.filter(
                                    (s) => s !== c.segment
                                  )
                                  if (next.length === 0) setIsExecutiveAllSegments(true)
                                  setSelectedExecutiveSegments(next)
                                }
                              }}
                              className="rounded border-primary h-3.5 w-3.5 cursor-pointer"
                            />
                            <span className="truncate font-semibold">{c.segment}</span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void generateAndCopyExecutiveInvite()}
              disabled={
                generatingInvite === 'executive' ||
                !executiveCustomLabel.trim() ||
                (!isExecutiveAllSegments && selectedExecutiveSegments.length === 0)
              }
              className="h-9 inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-3.5 text-[12.5px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer disabled:bg-secondary disabled:text-muted-foreground disabled:border-border disabled:cursor-not-allowed shadow-xs"
            >
              {copiedExecutiveInvite ? (
                <Check size={14} className="text-emerald-300" />
              ) : (
                <Link2 size={14} className="shrink-0" />
              )}
              <span className="truncate">
                {copiedExecutiveInvite
                  ? isEn
                    ? `${executiveCustomLabel.trim() || 'Executive'} copied!`
                    : `Lien ${executiveCustomLabel.trim() || 'Exécutif'} copié !`
                  : generatingInvite === 'executive'
                    ? t('team.orgGovernance.generating')
                    : isEn
                      ? `Generate link`
                      : `Générer le lien`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Coordinateurs de l'organisation (liste compacte pleine largeur + modale dédiée) */}
      {isPrimarySeniorManager && (orgData?.coordinators || []).length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 shadow-elevation-1 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-foreground flex items-center gap-2">
              <Crown size={15} className="text-primary" />
              <span>
                {isEn
                  ? `Active Coordinators (${orgData?.coordinators?.length})`
                  : `Coordinateurs de l’organisation (${orgData?.coordinators?.length})`}
              </span>
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {(orgData?.coordinators || []).map((coord) => (
              <div
                key={coord.uid}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/20 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[12.5px] font-bold text-foreground">{coord.name}</span>
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full border border-primary/25 bg-primary/10 text-primary font-semibold">
                      {coord.displaySegment || coord.segment || 'N/D'}
                    </span>
                    {Array.isArray(coord.interimSegments) && coord.interimSegments.length > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold">
                        +{coord.interimSegments.length}{' '}
                        {isEn ? 'interim' : coord.interimSegments.length > 1 ? 'intérims' : 'intérim'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate">{coord.email}</div>
                </div>

                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() => setManagedCoordinator(coord)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11.5px] font-semibold text-foreground hover:bg-secondary cursor-pointer transition-colors"
                >
                  <Settings2 size={12} className="text-primary" />
                  <span>{isEn ? 'Manage' : 'Gérer'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Responsables Exécutifs actifs (liste compacte pleine largeur) */}
      {showExecutiveSection && orgData?.executives && orgData.executives.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 shadow-elevation-1 flex flex-col gap-2.5">
          <div className="text-[13.5px] font-bold text-foreground flex items-center gap-2">
            <Briefcase size={15} className="text-primary" />
            <span>
              {isEn
                ? `Active Executive Managers (${orgData.executives.length})`
                : `Responsables Exécutifs actifs (${orgData.executives.length})`}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {orgData.executives.map((exec) => {
              const isEditing = editingExecUid === exec.uid
              const currentLabel =
                exec.segments && exec.segments.length > 0
                  ? exec.segments.join(', ')
                  : isEn
                    ? 'All segments (Global)'
                    : 'Tous les segments (Global)'
              return (
                <div
                  key={exec.uid}
                  className="rounded-lg border border-border bg-secondary/20 px-3 py-2 text-[12px]"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground break-words">
                        {exec.name}
                        {exec.customRoleLabel && (
                          <span className="ml-1.5 text-[10.5px] font-bold text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded">
                            {exec.customRoleLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground break-all">
                        {exec.email} · <span className="font-medium text-foreground">{currentLabel}</span>
                      </div>
                    </div>
                    {!isEditing && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => startEditingExecSegments(exec)}
                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-secondary cursor-pointer shrink-0"
                        >
                          {isEn ? 'Edit segments' : 'Modifier les segments'}
                        </button>
                        {isPrimarySeniorManager && (
                          <CardActionsMenu
                            lang={lang}
                            itemName={exec.name}
                            isDeleting={revokingExecUid === exec.uid}
                            deleteLabel={isEn ? 'Revoke from org' : "Révoquer de l'organisation"}
                            confirmTitle={
                              isEn ? `Revoke ${exec.name}?` : `Révoquer ${exec.name} ?`
                            }
                            confirmDescription={
                              isEn
                                ? 'This executive will lose all organization rights immediately and return to a personal FREE account.'
                                : 'Ce responsable perdra immédiatement tous ses droits sur l’organisation et repassera en compte personnel FREE.'
                            }
                            onDelete={() => void revokeExecutive(exec)}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-2.5 pt-2.5 border-t border-border space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer text-[11.5px] font-semibold text-foreground">
                        <input
                          type="checkbox"
                          checked={editingExecAll}
                          onChange={(e) => {
                            setEditingExecAll(e.target.checked)
                            if (e.target.checked) {
                              setEditingExecSegments([])
                            } else if (
                              coordinatorSegments.length > 0 &&
                              coordinatorSegments[0]?.segment
                            ) {
                              setEditingExecSegments([coordinatorSegments[0].segment])
                            }
                          }}
                          className="rounded border-primary h-3.5 w-3.5 cursor-pointer"
                        />
                        <span>
                          {isEn
                            ? 'All organization segments (Global Oversight)'
                            : 'Tous les segments de l’organisation (Global)'}
                        </span>
                      </label>
                      {coordinatorSegments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {coordinatorSegments.map((c) => {
                            const checked = !editingExecAll && editingExecSegments.includes(c.segment)
                            return (
                              <label
                                key={c.segment}
                                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[11px] cursor-pointer hover:bg-primary/10"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setEditingExecAll(false)
                                      setEditingExecSegments((prev) => [...prev, c.segment])
                                    } else {
                                      const next = editingExecSegments.filter(
                                        (s) => s !== c.segment
                                      )
                                      if (next.length === 0) setEditingExecAll(true)
                                      setEditingExecSegments(next)
                                    }
                                  }}
                                  className="rounded border-primary h-3 w-3 cursor-pointer"
                                />
                                <span className="font-semibold">{c.segment}</span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => setEditingExecUid(null)}
                          disabled={savingExecSegments}
                          className="rounded-md px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          {isEn ? 'Cancel' : 'Annuler'}
                        </button>
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => void saveExecSegments(exec.uid)}
                          disabled={
                            savingExecSegments ||
                            (!editingExecAll && editingExecSegments.length === 0)
                          }
                          className="rounded-md bg-primary px-3 py-1 text-[11px] font-bold text-white hover:bg-primary/90 cursor-pointer disabled:opacity-50"
                        >
                          {savingExecSegments
                            ? isEn
                              ? 'Saving…'
                              : 'Enregistrement…'
                            : isEn
                              ? 'Save'
                              : 'Enregistrer'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Modale 100% opaque de gestion du Coordinateur */}
      <CoordinatorManageModal
        coordinator={managedCoordinator}
        orgData={orgData}
        onClose={() => setManagedCoordinator(null)}
        onOrgChange={onOrgChange}
        onRefreshOrg={onRefreshOrg}
      />
    </div>
  )
}
