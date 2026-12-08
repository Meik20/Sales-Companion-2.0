'use client'

import { useState } from 'react'
import { DataCard, ConfirmDialog } from '@/components/ui/index'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/feedback'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from '@/providers/I18nProvider'
import {
  ArrowRightLeft,
  Briefcase,
  Building2,
  CheckSquare,
  Clock,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Square
} from 'lucide-react'
import type { OrgManagerItem, SeniorProspect } from './types'

interface SeniorProspectTransferPanelProps {
  prospects: SeniorProspect[]
  loadingProspects: boolean
  teamManagers: OrgManagerItem[]
  onRefreshProspects: () => Promise<void>
  onTransferred: () => void
}

export function SeniorProspectTransferPanel({
  prospects,
  loadingProspects,
  teamManagers,
  onRefreshProspects,
  onTransferred
}: SeniorProspectTransferPanelProps) {
  const { user } = useCurrentUser()
  const { pushToast } = useToast()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  const [selectedProspectIds, setSelectedProspectIds] = useState<string[]>([])
  const [prospectSearch, setProspectSearch] = useState('')
  const [prospectStatusFilter, setProspectStatusFilter] = useState<
    'all' | 'prospection' | 'negociation' | 'conclue'
  >('all')
  const [selectedTargetUid, setSelectedTargetUid] = useState('')
  const [migrating, setMigrating] = useState(false)
  const [migrationResult, setMigrationResult] = useState<string | null>(null)
  const [migrationError, setMigrationError] = useState<string | null>(null)
  const [pendingTransferConfirm, setPendingTransferConfirm] = useState<{
    count: number
    targetName: string
    confirmMsg: string
  } | null>(null)

  const [deadlineOption, setDeadlineOption] = useState<'none' | '24h' | '48h' | '7d' | 'custom'>('48h')
  const [customDeadlineDate, setCustomDeadlineDate] = useState('')

  const getCalculatedDeadlineIso = (): string | null => {
    const now = new Date()
    if (deadlineOption === '24h') return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
    if (deadlineOption === '48h') return new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString()
    if (deadlineOption === '7d') return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
    if (deadlineOption === 'custom' && customDeadlineDate) {
      return new Date(customDeadlineDate).toISOString()
    }
    return null
  }

  const filteredProspects = prospects.filter((p) => {
    const q = prospectSearch.toLowerCase().trim()
    const matchesSearch =
      !q ||
      p.companyName.toLowerCase().includes(q) ||
      (p.companyCity && p.companyCity.toLowerCase().includes(q)) ||
      (p.companySector && p.companySector.toLowerCase().includes(q))
    const matchesStatus = prospectStatusFilter === 'all' || p.status === prospectStatusFilter
    return matchesSearch && matchesStatus
  })

  const allFilteredSelected =
    filteredProspects.length > 0 &&
    filteredProspects.every((p) => selectedProspectIds.includes(p.id))

  const toggleSelectProspect = (id: string) => {
    setSelectedProspectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredIds = new Set(filteredProspects.map((p) => p.id))
      setSelectedProspectIds((prev) => prev.filter((id) => !filteredIds.has(id)))
    } else {
      const next = new Set(selectedProspectIds)
      filteredProspects.forEach((p) => next.add(p.id))
      setSelectedProspectIds(Array.from(next))
    }
  }

  const handleTransfer = () => {
    if (!selectedTargetUid) {
      pushToast({
        type: 'warning',
        title: t('team.orgGovernance.noManagerWarningTitle'),
        description: t('team.orgGovernance.noManagerWarningDesc')
      })
      return
    }
    const count = selectedProspectIds.length
    if (count === 0) {
      pushToast({
        type: 'warning',
        title: t('team.orgGovernance.noProspectWarningTitle'),
        description: t('team.orgGovernance.noProspectWarningDesc')
      })
      return
    }

    const targetMgr = teamManagers.find((m) => m.uid === selectedTargetUid)
    const targetName = targetMgr?.name || targetMgr?.email || (isEn ? 'Supervisor' : 'Superviseur')
    const confirmMsg = t('team.orgGovernance.transferConfirm')
      .replace('{count}', String(count))
      .replace('{plural}', count > 1 ? 's' : '')
      .replace('{name}', targetName)
    setPendingTransferConfirm({ count, targetName, confirmMsg })
  }

  async function executeTransfer() {
    const count = selectedProspectIds.length
    setMigrating(true)
    setMigrationError(null)
    setMigrationResult(null)
    try {
      const token = await user?.getIdToken()
      const deadlineIso = getCalculatedDeadlineIso()
      const res = await fetch('/api/team/migrate-senior-members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          targetManagerUid: selectedTargetUid,
          prospectIds: selectedProspectIds,
          deadline: deadlineIso
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur lors du transfert')

      const { migratedCount, targetManager } = data
      const summary = t('team.orgGovernance.transferSuccessDesc')
        .replace('{count}', String(migratedCount.pipeline))
        .replace('{name}', targetManager.name)
      setMigrationResult(summary)
      setSelectedProspectIds([])
      pushToast({
        type: 'success',
        title: t('team.orgGovernance.transferSuccessTitle'),
        description: t('team.orgGovernance.transferSuccessDesc')
          .replace('{count}', String(count))
          .replace('{name}', targetManager.name)
      })
      onTransferred()
    } catch (err: any) {
      setMigrationError(err.message)
    } finally {
      setMigrating(false)
    }
  }

  return (
    <>
      <DataCard
        title={t('team.orgGovernance.transferCardTitle')}
        subtitle={
          <>
            <strong className="block mb-1">{t('team.orgGovernance.transferTooltipTitle')}</strong>
            {t('team.orgGovernance.transferTooltipDesc')}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {/* Outils de filtre & recherche */}
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h5 className="m-0 text-[13.5px] font-bold text-foreground flex items-center gap-2">
                  <Briefcase size={15} className="text-primary" />
                  {t('team.orgGovernance.seniorProspectsTitle').replace(
                    '{count}',
                    String(prospects.length)
                  )}
                </h5>
                {selectedProspectIds.length > 0 && (
                  <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                    {t('team.orgGovernance.selectedCount')
                      .replace('{count}', String(selectedProspectIds.length))
                      .replace('{plural}', selectedProspectIds.length > 1 ? 's' : '')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() => void onRefreshProspects()}
                  disabled={loadingProspects}
                  title={t('team.orgGovernance.refreshBtn')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[12px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
                >
                  <RefreshCw size={12} className={loadingProspects ? 'animate-spin' : ''} />
                  {t('team.orgGovernance.refreshBtn')}
                </button>

                {filteredProspects.length > 0 && (
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-semibold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                  >
                    {allFilteredSelected ? <Square size={13} /> : <CheckSquare size={13} />}
                    {allFilteredSelected
                      ? t('team.orgGovernance.deselectAllBtn')
                      : t('team.orgGovernance.selectAllBtn')}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="text"
                  placeholder={t('team.orgGovernance.filterPlaceholder')}
                  value={prospectSearch}
                  onChange={(e) => setProspectSearch(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5 text-[12px]">
                {(['all', 'prospection', 'negociation', 'conclue'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    data-compact-btn="true"
                    onClick={() => setProspectStatusFilter(st)}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      prospectStatusFilter === st
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {st === 'all'
                      ? t('team.orgGovernance.statusAll')
                      : st === 'prospection'
                        ? t('team.orgGovernance.statusProspection')
                        : st === 'negociation'
                          ? t('team.orgGovernance.statusNegociation')
                          : t('team.orgGovernance.statusConclue')}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto rounded-lg border border-border bg-card">
              {loadingProspects ? (
                <div className="p-8 text-center text-[13px] text-muted-foreground">
                  {t('team.orgGovernance.loadingProspects')}
                </div>
              ) : filteredProspects.length === 0 ? (
                <div className="py-6">
                  <EmptyState
                    illustration="/illustrations/empty-states/empty-prospects.png"
                    illustrationSize="sm"
                    title={
                      prospects.length === 0
                        ? t('team.orgGovernance.noProspectsTitle')
                        : t('team.orgGovernance.noResultsTitle')
                    }
                    description={
                      prospects.length === 0
                        ? t('team.orgGovernance.noProspectsDesc')
                        : t('team.orgGovernance.noResultsDesc')
                    }
                  />
                </div>
              ) : (
                <table className="w-full text-left text-[12.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 pl-3 pr-2 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAll}
                          className="cursor-pointer accent-primary"
                          aria-label={t('team.orgGovernance.selectAllAriaLabel')}
                        />
                      </th>
                      <th className="py-2 px-3">{t('team.orgGovernance.colCompany')}</th>
                      <th className="py-2 px-3">{t('team.orgGovernance.colCityAndSector')}</th>
                      <th className="py-2 px-3">{t('team.orgGovernance.colPipelineStatus')}</th>
                      <th className="py-2 pr-3 text-right">{t('team.orgGovernance.colAddedDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProspects.map((p) => {
                      const isSelected = selectedProspectIds.includes(p.id)
                      return (
                        <tr
                          key={p.id}
                          onClick={() => toggleSelectProspect(p.id)}
                          className={`cursor-pointer border-b border-border/50 transition-colors hover:bg-secondary/40 ${
                            isSelected ? 'bg-primary/10' : ''
                          }`}
                        >
                          <td
                            className="py-2.5 pl-3 pr-2 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectProspect(p.id)}
                              className="cursor-pointer accent-primary"
                              aria-label={t('team.orgGovernance.selectProspectAriaLabel').replace(
                                '{name}',
                                p.companyName
                              )}
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-foreground flex items-center gap-1.5">
                              <Building2 size={13} className="text-primary/70 shrink-0" />
                              {p.companyName}
                            </div>
                            {p.companyPhone && (
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                <Phone size={10} />
                                {p.companyPhone}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-col gap-0.5">
                              {p.companyCity && (
                                <span className="text-[11.5px] text-foreground/90 flex items-center gap-1">
                                  <MapPin size={11} className="text-muted-foreground" />
                                  {p.companyCity}
                                </span>
                              )}
                              {p.companySector && (
                                <span className="text-[11px] text-muted-foreground">
                                  {p.companySector}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                p.status === 'conclue'
                                  ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30'
                                  : p.status === 'negociation'
                                    ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                                    : 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-500/30'
                              }`}
                            >
                              {p.status === 'conclue'
                                ? t('team.orgGovernance.statusConclue')
                                : p.status === 'negociation'
                                  ? t('team.orgGovernance.statusNegociation')
                                  : t('team.orgGovernance.statusProspection')}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-[11.5px] text-muted-foreground">
                            {p.createdAt
                              ? new Date(p.createdAt).toLocaleDateString(isEn ? 'en-US' : 'fr-FR')
                              : 'N/D'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Barre de sélection du Superviseur et d'action de Transfert */}
          {teamManagers.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label className="text-[13px] font-bold text-foreground">
                    {t('team.orgGovernance.receiverLabel')}
                  </label>
                  <InfoTooltip
                    content={t('team.orgGovernance.receiverDesc')}
                    size={13}
                    placement="right"
                  />
                </div>
                {selectedProspectIds.length > 0 && (
                  <div className="text-[12px] font-bold text-primary">
                    {isEn
                      ? `${selectedProspectIds.length} prospect${selectedProspectIds.length > 1 ? 's' : ''} selected`
                      : `${selectedProspectIds.length} prospect${selectedProspectIds.length > 1 ? 's' : ''} sélectionné${selectedProspectIds.length > 1 ? 's' : ''}`}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-border/40">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-foreground">
                  <Clock size={13} className="text-primary" />
                  <span>
                    {isEn
                      ? 'Response deadline granted to Supervisor:'
                      : "Délai d'intervention accordé au Superviseur :"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: '24h', label: isEn ? '24 hours' : '24 heures' },
                    {
                      id: '48h',
                      label: isEn ? '48 hours (Recommended)' : '48 heures (Recommandé)'
                    },
                    { id: '7d', label: isEn ? '7 days' : '7 jours' },
                    { id: 'custom', label: isEn ? 'Custom' : 'Personnalisé' },
                    { id: 'none', label: isEn ? 'No deadline' : 'Sans échéance' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-compact-btn="true"
                      onClick={() => setDeadlineOption(opt.id as any)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                        deadlineOption === opt.id
                          ? 'bg-primary text-white shadow-sm'
                          : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-secondary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {deadlineOption === 'custom' && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="datetime-local"
                      value={customDeadlineDate}
                      onChange={(e) => setCustomDeadlineDate(e.target.value)}
                      min={new Date().toISOString().slice(0, 16)}
                      className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11.5px] text-foreground focus:border-primary focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <select
                  value={selectedTargetUid}
                  onChange={(e) => setSelectedTargetUid(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-card px-3 text-[12.5px] text-foreground focus:border-primary focus:outline-none min-w-[260px]"
                >
                  <option value="">{t('team.orgGovernance.selectManagerPlaceholder')}</option>
                  {teamManagers.map((mgr) => (
                    <option key={mgr.uid} value={mgr.uid}>
                      {mgr.name} ({mgr.email})
                    </option>
                  ))}
                </select>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={migrating}
                  disabled={selectedProspectIds.length === 0 || !selectedTargetUid || migrating}
                  onClick={handleTransfer}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
                >
                  <ArrowRightLeft size={14} />
                  {selectedProspectIds.length > 0
                    ? t('team.orgGovernance.transferBtnCount')
                        .replace('{count}', String(selectedProspectIds.length))
                        .replace('{plural}', selectedProspectIds.length > 1 ? 's' : '')
                    : t('team.orgGovernance.transferBtn')}
                </Button>
              </div>

              {migrationResult && (
                <div className="rounded-lg border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-2.5 text-[12.5px] text-emerald-800 dark:text-emerald-300 font-semibold">
                  {migrationResult}
                </div>
              )}
              {migrationError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[12.5px] text-red-400 font-medium">
                  {migrationError}
                </div>
              )}
            </div>
          ) : (
            <div className="text-[12.5px] text-muted-foreground italic">
              {t('team.orgGovernance.noTeamManagerYet')}
            </div>
          )}
        </div>
      </DataCard>

      <ConfirmDialog
        isOpen={pendingTransferConfirm !== null}
        variant="warning"
        title={pendingTransferConfirm?.confirmMsg ?? ''}
        description={
          isEn
            ? `${pendingTransferConfirm?.count ?? 0} prospect${(pendingTransferConfirm?.count ?? 0) > 1 ? 's will be transferred' : ' will be transferred'} to ${pendingTransferConfirm?.targetName ?? ''}.`
            : `${pendingTransferConfirm?.count ?? 0} prospect${(pendingTransferConfirm?.count ?? 0) > 1 ? 's seront transférés' : ' sera transféré'} à ${pendingTransferConfirm?.targetName ?? ''}.`
        }
        confirmText={t('team.orgGovernance.transferBtn') || (isEn ? 'Transfer' : 'Transférer')}
        isLoading={migrating}
        onConfirm={async () => {
          setPendingTransferConfirm(null)
          await executeTransfer()
        }}
        onCancel={() => setPendingTransferConfirm(null)}
      />
    </>
  )
}
