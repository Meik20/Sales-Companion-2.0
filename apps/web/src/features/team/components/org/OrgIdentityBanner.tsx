'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from '@/providers/I18nProvider'
import { getRoleDisplayLabel } from '@/lib/role-labels'
import { Building2, Check, Copy, Crown, FileText, Pencil, ShieldAlert, ShieldCheck, Tag } from 'lucide-react'
import type { OrgData } from './types'

interface OrgIdentityBannerProps {
  orgData: OrgData | null
  canEditGovernance: boolean
  onOrgUpdated: (next: OrgData) => void
}

export function OrgIdentityBanner({
  orgData,
  canEditGovernance,
  onOrgUpdated
}: OrgIdentityBannerProps) {
  const { user } = useCurrentUser()
  const { pushToast } = useToast()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  // Copie Code ORG
  const [copiedCode, setCopiedCode] = useState(false)

  // Édition rapide du Segment
  const [editingSegment, setEditingSegment] = useState(false)
  const [segmentInput, setSegmentInput] = useState('')
  const [segmentSaving, setSegmentSaving] = useState(false)

  // Édition compacte du NIU Fiscal
  const [editingNiu, setEditingNiu] = useState(false)
  const [niuInput, setNiuInput] = useState('')
  const [niuLoading, setNiuLoading] = useState(false)
  const [niuError, setNiuError] = useState<string | null>(null)

  const currentDisplaySegment =
    orgData?.displaySegment ||
    (orgData?.zone
      ? `${orgData.segment} (${orgData.zone})`
      : (user as any)?.displaySegment ||
        ((user as any)?.zone
          ? `${user?.segment} (${(user as any).zone})`
          : user?.segment || t('team.orgGovernance.segmentDefault')))

  const currentNiu = orgData?.niu || user?.niu || ''
  const isVerified = Boolean(orgData?.isVerified || user?.niu)

  const copyOrgCode = async () => {
    const code = orgData?.orgCode || user?.orgCode
    if (!code) return
    await navigator.clipboard.writeText(code)
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 2000)
    pushToast({ type: 'success', title: t('team.orgGovernance.orgCodeCopiedToast') })
  }

  const handleUpdateSegment = async () => {
    if (!segmentInput.trim()) return
    setSegmentSaving(true)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org/segment/rename', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ newSegment: segmentInput.trim() })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || 'Erreur lors de la mise à jour')

      if (orgData) {
        onOrgUpdated({ ...orgData, segment: data.segment ?? segmentInput.trim() })
      }
      setEditingSegment(false)

      const usersUpdated = data.updatedCount?.users ?? 0
      const pipelineUpdated = data.updatedCount?.pipeline ?? 0
      const detail =
        usersUpdated > 0 || pipelineUpdated > 0
          ? ` (${usersUpdated} utilisateur${usersUpdated > 1 ? 's' : ''}, ${pipelineUpdated} fiche${pipelineUpdated > 1 ? 's' : ''} mis à jour)`
          : ''

      pushToast({
        type: 'success',
        title: t('team.orgGovernance.segmentUpdateSuccess'),
        description: detail || undefined
      })
    } catch (err: any) {
      pushToast({ type: 'error', title: err.message || t('team.orgGovernance.niuUpdateError') })
    } finally {
      setSegmentSaving(false)
    }
  }

  const handleUpdateNiu = async (e: React.FormEvent) => {
    e.preventDefault()
    setNiuLoading(true)
    setNiuError(null)
    try {
      const token = await user?.getIdToken()
      const res = await fetch('/api/team/org', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ niu: niuInput.trim() })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur lors de la mise à jour')
      onOrgUpdated(data)
      setEditingNiu(false)
      pushToast({ type: 'success', title: t('team.orgGovernance.niuSuccessToast') })
    } catch (err: any) {
      setNiuError(err.message)
    } finally {
      setNiuLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3.5 shadow-elevation-1 flex flex-col gap-2.5">
      {/* Ligne principale : Identité · Segment · Code ORG */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Identité Entreprise + Badges */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
              <Building2 size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="m-0 text-[15px] font-bold text-foreground truncate">
                  {orgData?.companyName ||
                    user?.companyName ||
                    user?.company ||
                    t('team.orgGovernance.defaultOrgName')}
                </h3>
                <InfoTooltip content={t('team.orgGovernance.cardTooltip')} size={13} placement="right" />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10.5px] font-bold text-primary">
                  <Crown size={10} />
                  {getRoleDisplayLabel({
                    role: user?.role || 'manager',
                    orgRole: user?.orgRole || 'senior_manager',
                    lang,
                    customRoleLabel: user?.customRoleLabel
                  })}
                </span>
                {isVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 dark:border-emerald-500/30 bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck size={11} />
                    {t('team.orgGovernance.verifiedBadge')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 dark:border-amber-500/30 bg-amber-100 dark:bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-bold text-amber-900 dark:text-amber-300">
                    <ShieldAlert size={11} />
                    {t('team.orgGovernance.standardBadge')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Segment actuel + Code ORG + NIU compact */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Pilule Segment */}
          <div className="flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5">
            <Tag size={12} className="text-primary shrink-0" />
            <span className="text-[11px] font-medium text-muted-foreground hidden sm:inline">
              {isEn ? 'Segment:' : 'Segment :'}
            </span>
            <span className="text-[12px] font-bold text-foreground">{currentDisplaySegment}</span>
            {canEditGovernance && (
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => {
                  setSegmentInput(orgData?.segment || user?.segment || '')
                  setEditingSegment((prev) => !prev)
                  setEditingNiu(false)
                }}
                className="ml-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                title={t('team.orgGovernance.editSegment')}
              >
                <Pencil size={11} />
                <span className="hidden md:inline">{t('team.orgGovernance.editSegment')}</span>
              </button>
            )}
            <InfoTooltip placement="top" content={t('team.orgGovernance.segmentTooltip')} size={12} />
          </div>

          {/* Pilule Code ORG */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-muted-foreground">ORG</span>
            <code className="font-mono text-[12.5px] font-extrabold text-primary">
              {orgData?.orgCode || user?.orgCode || '…'}
            </code>
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => void copyOrgCode()}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer transition-colors"
            >
              {copiedCode ? <Check size={11} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={11} />}
              <span>{copiedCode ? t('team.orgGovernance.codeCopied') : t('team.orgGovernance.copyCode')}</span>
            </button>
            <InfoTooltip placement="top" content={t('team.orgGovernance.orgCodeTooltip')} size={12} />
          </div>

          {/* Pilule NIU Fiscal */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5">
            <FileText size={12} className="text-muted-foreground shrink-0" />
            <span className="text-[11px] font-semibold text-muted-foreground">NIU:</span>
            <span className="text-[11.5px] font-semibold text-foreground">
              {currentNiu || (isEn ? 'Not set' : 'Non défini')}
            </span>
            {canEditGovernance && (
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => {
                  setNiuInput(currentNiu)
                  setNiuError(null)
                  setEditingNiu((prev) => !prev)
                  setEditingSegment(false)
                }}
                className="ml-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                title={t('team.orgGovernance.niuTitle')}
              >
                <Pencil size={11} />
              </button>
            )}
            <InfoTooltip placement="left" content={t('team.orgGovernance.niuTooltip')} size={12} />
          </div>
        </div>
      </div>

      {/* Édition inline Segment (dépliée uniquement au clic) */}
      {editingSegment && canEditGovernance && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <span className="text-[11.5px] font-semibold text-muted-foreground">
            {t('team.orgGovernance.segmentLabel')} :
          </span>
          <input
            type="text"
            value={segmentInput}
            onChange={(e) => setSegmentInput(e.target.value)}
            placeholder={t('team.orgGovernance.segmentPlaceholder')}
            className="h-8 w-56 rounded-lg border border-border bg-card px-2.5 text-[12.5px] text-foreground focus:border-primary focus:outline-none"
          />
          <Button
            type="button"
            size="sm"
            variant="primary"
            loading={segmentSaving}
            onClick={() => void handleUpdateSegment()}
          >
            {t('team.orgGovernance.saveSegment')}
          </Button>
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setEditingSegment(false)}
            className="text-[11.5px] text-muted-foreground hover:text-foreground cursor-pointer px-2"
          >
            {t('team.orgGovernance.cancelSegment')}
          </button>
        </div>
      )}

      {/* Édition inline NIU Fiscal (dépliée uniquement au clic) */}
      {editingNiu && canEditGovernance && (
        <form onSubmit={handleUpdateNiu} className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <span className="text-[11.5px] font-semibold text-muted-foreground">
            {t('team.orgGovernance.niuTitle')} :
          </span>
          <input
            type="text"
            placeholder="Ex: M051212345678A"
            value={niuInput}
            onChange={(e) => setNiuInput(e.target.value.toUpperCase())}
            className="h-8 w-56 rounded-lg border border-border bg-card px-2.5 text-[12.5px] text-foreground focus:border-primary focus:outline-none uppercase"
          />
          <Button type="submit" size="sm" variant="primary" loading={niuLoading}>
            {t('team.orgGovernance.niuSave')}
          </Button>
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setEditingNiu(false)}
            className="text-[11.5px] text-muted-foreground hover:text-foreground cursor-pointer px-2"
          >
            {isEn ? 'Cancel' : 'Annuler'}
          </button>
          {niuError && (
            <span className="text-[11.5px] text-red-600 dark:text-red-400 font-semibold">{niuError}</span>
          )}
        </form>
      )}
    </div>
  )
}
