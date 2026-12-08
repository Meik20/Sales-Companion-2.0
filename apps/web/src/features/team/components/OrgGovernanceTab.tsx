'use client'

import { useState, useEffect, useCallback } from 'react'
import { DataCard } from '@/components/ui/index'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTranslation } from '@/providers/I18nProvider'
import { OrgManagersSection } from './OrgManagersSection'
import { OrgIdentityBanner } from './org/OrgIdentityBanner'
import { OrgInvitesAndRolesPanel } from './org/OrgInvitesAndRolesPanel'
import { SeniorProspectTransferPanel } from './org/SeniorProspectTransferPanel'
import { ArrowRightLeft, RefreshCw, ShieldCheck, UserPlus, Users2 } from 'lucide-react'
import type { OrgData, OrgSubView, SeniorProspect } from './org/types'

export function OrgGovernanceTab() {
  const { user } = useCurrentUser()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  const [subView, setSubView] = useState<OrgSubView>('supervision')
  const [orgData, setOrgData] = useState<OrgData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [seniorProspects, setSeniorProspects] = useState<SeniorProspect[]>([])
  const [loadingProspects, setLoadingProspects] = useState(false)

  const isSeniorManager = user?.orgRole === 'senior_manager'
  const isExecutive = user?.orgRole === 'executive'
  const isPrimarySeniorManager =
    orgData?.isPrimarySeniorManager !== undefined
      ? Boolean(orgData.isPrimarySeniorManager)
      : isSeniorManager &&
        (user as any)?.isPrimarySeniorManager !== false &&
        !(user as any)?.invitedByUid
  const canEditGovernance = isPrimarySeniorManager && !isExecutive

  const fetchSeniorProspects = useCallback(async () => {
    if (!user || user.orgRole !== 'senior_manager') return
    setLoadingProspects(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/team/migrate-senior-members', {
        headers: { Authorization: `Bearer ${token}` }
      })
      const data = await res.json()
      if (data && Array.isArray(data.prospects)) {
        setSeniorProspects(data.prospects)
      }
    } catch {
      // Ignorer
    } finally {
      setLoadingProspects(false)
    }
  }, [user])

  const fetchOrg = useCallback(
    async (forceRefresh = false) => {
      if (!user) return
      if (forceRefresh) setRefreshing(true)
      try {
        const token = await user.getIdToken(true)
        if (!token) return
        const res = await fetch('/api/team/org', { headers: { Authorization: `Bearer ${token}` } })
        const data = await res.json()
        if (data && !data.error) {
          setOrgData(data)
          if (data._managersLoadError) {
            console.error(
              '[OrgGovernanceTab] Erreur charg. managers (vérifier index Firestore):',
              data._managersLoadError
            )
          }
        }
      } catch {
        // Ignorer
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [user]
  )

  useEffect(() => {
    void fetchOrg(true)
  }, [fetchOrg])

  useEffect(() => {
    if (isSeniorManager) {
      void fetchSeniorProspects()
    }
  }, [isSeniorManager, fetchSeniorProspects])

  // Filtrer les Superviseurs (exclure les Coordinateurs / Senior Managers)
  const teamManagers = (orgData?.managers || []).filter((m) => !m.isSenior)

  if (loading) {
    return (
      <div className="p-10 text-center text-[13.5px] text-muted-foreground">
        {t('team.orgGovernance.loadingOrg')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* ── Bandeau d'identité compact (Entreprise · Segment · Code ORG · NIU) ── */}
      <OrgIdentityBanner
        orgData={orgData}
        canEditGovernance={canEditGovernance}
        onOrgUpdated={(next) => setOrgData(next)}
      />

      {/* ── Sélecteur léger en 3 sous-vues ── */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-compact-btn="true"
          onClick={() => setSubView('supervision')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
            subView === 'supervision'
              ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <Users2 size={13} />
          <span>{isEn ? 'Supervision & Team' : 'Supervision & Équipe'}</span>
          {teamManagers.length > 0 && (
            <span
              className={`ml-0.5 rounded-full px-1.5 text-[10px] font-bold ${
                subView === 'supervision'
                  ? 'bg-white/20 text-white'
                  : 'bg-secondary text-muted-foreground'
              }`}
            >
              {teamManagers.length}
            </span>
          )}
        </button>

        <button
          type="button"
          data-compact-btn="true"
          onClick={() => setSubView('governance')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
            subView === 'governance'
              ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <ShieldCheck size={13} />
          <span>{isEn ? 'Invitations & Governance' : 'Invitations & Gouvernance'}</span>
        </button>

        {isSeniorManager && (
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setSubView('delegation')}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
              subView === 'delegation'
                ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
          >
            <ArrowRightLeft size={13} />
            <span>{isEn ? 'Prospect Delegation' : 'Délégation de prospects'}</span>
            {seniorProspects.length > 0 && (
              <span
                className={`ml-0.5 rounded-full px-1.5 text-[10px] font-bold ${
                  subView === 'delegation'
                    ? 'bg-white/20 text-white'
                    : 'bg-primary/15 text-primary'
                }`}
              >
                {seniorProspects.length}
              </span>
            )}
          </button>
        )}
      </div>

      {/* ── Contenu selon la sous-vue active ── */}
      {subView === 'supervision' ? (
        <DataCard
          title={t('team.orgGovernance.orgTeamCardTitle')}
          subtitle={t('team.orgGovernance.orgTeamCardSubtitle')}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => setSubView('governance')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[12px] font-semibold text-primary hover:bg-primary/20 cursor-pointer transition-colors"
              >
                <UserPlus size={12} />
                <span>{isEn ? 'Invite' : 'Inviter'}</span>
              </button>
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => void fetchOrg(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-transparent px-2.5 py-1 text-[12px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                <span>
                  {refreshing ? t('team.orgGovernance.refreshing') : t('team.orgGovernance.refresh')}
                </span>
              </button>
            </div>
          }
        >
          <OrgManagersSection
            managers={(orgData?.managers || []) as any}
            orgCode={orgData?.orgCode || ''}
            onRefresh={() => void fetchOrg(true)}
          />
        </DataCard>
      ) : subView === 'governance' ? (
        <OrgInvitesAndRolesPanel
          orgData={orgData}
          isPrimarySeniorManager={isPrimarySeniorManager}
          onOrgChange={setOrgData}
          onRefreshOrg={() => fetchOrg(true)}
        />
      ) : (
        isSeniorManager && (
          <SeniorProspectTransferPanel
            prospects={seniorProspects}
            loadingProspects={loadingProspects}
            teamManagers={teamManagers}
            onRefreshProspects={fetchSeniorProspects}
            onTransferred={() => {
              void fetchOrg()
              void fetchSeniorProspects()
            }}
          />
        )
      )}
    </div>
  )
}
