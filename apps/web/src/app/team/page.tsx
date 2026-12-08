'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'
import { TeamMembersSection } from '@/features/team/components/TeamMembersSection'
import { SupportAgentsSection } from '@/features/team/components/SupportAgentsSection'
import { CreateAssignmentForm } from '@/features/team/components/CreateAssignmentForm'
import { AssignmentsTable } from '@/features/team/components/AssignmentsTable'
import { TeamAccessManager } from '@/features/team/components/TeamAccessManager'
import { CrossTeamSupportManager } from '@/features/crm/components/CrossTeamSupportManager'
import { ImportProspectsForm } from '@/features/imports/components/ImportProspectsForm'
import { routes } from '@/constants/routes'

import {
  ManagerProspectsList,
  type Prospect
} from '@/features/imports/components/ManagerProspectsList'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTeamMembers } from '@/features/team/hooks/useTeamMembers'
import { useTranslation } from '@/providers/I18nProvider'
import { OrgGovernanceTab } from '@/features/team/components/OrgGovernanceTab'
import {
  Users,
  ClipboardList,
  FolderOpen,
  UploadCloud,
  AlertTriangle,
  X,
  Building2,
  ShieldAlert,
  ArrowRight
} from 'lucide-react'

type Tab = 'org' | 'team' | 'imports'
type TeamSubView = 'members' | 'assignments'

export default function TeamPage() {
  const [activeTab, setActiveTab] = useState<Tab>('team')
  const [teamSubView, setTeamSubView] = useState<TeamSubView>('members')
  const [importRefresh, setImportRefresh] = useState(0)
  const [selectedProspects, setSelectedProspects] = useState<Prospect[]>([])
  const assignFormRef = useRef<HTMLDivElement>(null)

  const router = useRouter()
  const { user } = useCurrentUser()
  const { data: members = [] } = useTeamMembers()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  const isSeniorManager = user?.orgRole === 'senior_manager'
  const isManager = user?.role === 'manager'
  const isSupportAgent = user?.role === 'support_agent'
  const canImport = isManager || isSupportAgent
  const isFreePlan = user && (user.plan === 'free' || !user.plan)

  const [teamManagers, setTeamManagers] = useState<
    Array<{ uid: string; name: string; email: string }>
  >([])

  useEffect(() => {
    if (!isSeniorManager || !user) return
    user
      .getIdToken()
      .then((token) =>
        fetch('/api/team/org', { headers: { Authorization: `Bearer ${token}` } })
      )
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.managers)) {
          const tms = data.managers
            .filter((m: any) => !m.isSenior && m.uid !== user.uid)
            .map((m: any) => ({
              uid: m.uid,
              name: m.name || m.email,
              email: m.email
            }))
          setTeamManagers(tms)
        }
      })
      .catch(() => {})
  }, [isSeniorManager, user])

  useEffect(() => {
    // Si l'URL contient un paramètre tab (ex: /team?tab=imports), l'activer en priorité
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search)
      const tabParam = urlParams.get('tab') as Tab | null
      if (tabParam && ['org', 'team', 'imports'].includes(tabParam)) {
        setActiveTab(tabParam)
        return
      }
    }

    if (isSeniorManager) {
      setActiveTab('org')
    } else if (isManager) {
      setActiveTab('team')
    }
  }, [isSeniorManager, isManager])

  // Pour un support_agent, l'import se fait sous son propre UID
  // (les prospects importés sont affichés directement dans Mes Clients CRM)
  const importManagerId = isManager ? user?.uid : user?.uid

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = isSeniorManager
    ? [
        {
          id: 'org',
          label: t('team.tabOrg'),
          icon: <Building2 size={15} strokeWidth={2} />
        },
        ...(canImport
          ? [
              {
                id: 'imports' as Tab,
                label: t('team.tabImports'),
                icon: <ClipboardList size={15} strokeWidth={2} />
              }
            ]
          : [])
      ]
    : [
        { id: 'team', label: t('team.tabTeam'), icon: <Users size={15} strokeWidth={2} /> },
        ...(canImport
          ? [
              {
                id: 'imports' as Tab,
                label: t('team.tabImports'),
                icon: <ClipboardList size={15} strokeWidth={2} />
              }
            ]
          : [])
      ]

  function handleAssignSelection(prospects: Prospect[]) {
    setSelectedProspects(prospects)
    setActiveTab('team')
    setTeamSubView('assignments')
    setTimeout(() => {
      assignFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 150)
  }

  function handleAssigned() {
    setSelectedProspects([])
    setImportRefresh((n) => n + 1)
  }

  // ── Protection Plan FREE : Gestion de l'Organisation (SM) ──────────────────
  if (isSeniorManager && isFreePlan) {
    return (
      <AppShell>
        <PageHeader title={t('team.orgTitle')} subtitle={t('team.orgSubtitle')} />
        <div
          style={{
            maxWidth: 580,
            margin: '32px auto',
            background: 'var(--card, #131c2e)',
            borderRadius: 20,
            padding: '40px 32px',
            border: '1px solid var(--border, rgba(255,255,255,0.1))',
            textAlign: 'center',
            boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(245, 158, 11, 0.12)',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
              border: '1px solid rgba(245, 158, 11, 0.25)'
            }}
          >
            <ShieldAlert size={32} />
          </div>
          <h2
            style={{
              fontSize: 20,
              fontWeight: 800,
              margin: '0 0 12px',
              color: 'var(--foreground, #f1f5f9)'
            }}
          >
            Gouvernance d'organisation verrouillée
          </h2>
          <p
            style={{
              fontSize: 14,
              color: 'var(--muted-foreground, #94a3b8)',
              lineHeight: 1.6,
              marginBottom: 28
            }}
          >
            Votre organisation est actuellement sur le plan Gratuit. Les fonctionnalités de
            gouvernance, de transfert d'opportunités et d'invitation de Superviseurs sont réservées
            aux forfaits Pro et Enterprise.
          </p>
          <button
            onClick={() => router.push('/upgrade?redirect=/team')}
            style={{
              padding: '12px 28px',
              borderRadius: 10,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            Mettre à niveau mon organisation
            <ArrowRight size={16} />
          </button>
        </div>
      </AppShell>
    )
  }

  // ── Protection Plan FREE : Gestion d'équipe (TM) ───────────────────────────
  if (isManager && !isSeniorManager && isFreePlan) {
    return (
      <AppShell>
        <PageHeader title={t('team.title')} subtitle={t('team.subtitle')} />
        <div
          style={{
            maxWidth: 580,
            margin: '32px auto',
            background: 'var(--card, #131c2e)',
            borderRadius: 20,
            padding: '40px 32px',
            border: '1px solid var(--border, rgba(255,255,255,0.1))',
            textAlign: 'center',
            boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(245, 158, 11, 0.12)',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
              border: '1px solid rgba(245, 158, 11, 0.25)'
            }}
          >
            <ShieldAlert size={32} />
          </div>
          <h2
            style={{
              fontSize: 20,
              fontWeight: 800,
              margin: '0 0 12px',
              color: 'var(--foreground, #f1f5f9)'
            }}
          >
            Gestion d'équipe restreinte – Plan Gratuit
          </h2>
          <p
            style={{
              fontSize: 14,
              color: 'var(--muted-foreground, #94a3b8)',
              lineHeight: 1.6,
              marginBottom: 28
            }}
          >
            Le plan actuel de votre organisation ne vous permet pas de créer de nouveaux accès pour
            les commerciaux ni d'assigner des opportunités. Veuillez vous rapprocher du Senior
            Manager de votre entreprise pour demander la mise à niveau du compte.
          </p>
          <button
            onClick={() => router.push(routes.pipeline)}
            style={{
              padding: '12px 28px',
              borderRadius: 10,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            Retourner au pipeline
            <ArrowRight size={16} />
          </button>
        </div>
      </AppShell>
    )
  }

  // ── Vue dédiée pour l'agent support : FICHIER CLIENTS uniquement ──────
  if (isSupportAgent) {
    return (
      <AppShell>
        <PageHeader
          title={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <FolderOpen size={24} style={{ color: '#3b82f6' }} />
              {t('team.supportTitle')}
            </span>
          }
          subtitle={t('team.supportSubtitle')}
        />

        {/* Bloc import */}
        <div
          style={{
            background: 'var(--secondary, #1e2a3b)',
            borderRadius: 14,
            border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
            padding: 24
          }}
        >
          <div style={{ marginBottom: 20 }}>
            <h2
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: 'var(--foreground, #f1f5f9)',
                margin: '0 0 6px',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <UploadCloud size={18} strokeWidth={2} style={{ color: '#3b82f6' }} />
              {t('team.supportImportTitle')}
            </h2>
            <p
              style={{
                fontSize: 13,
                color: 'var(--muted-foreground, #94a3b8)',
                margin: 0,
                lineHeight: 1.6
              }}
            >
              {t('team.supportImportSubtitlePrefix')}{' '}
              <strong style={{ color: 'var(--foreground, #f1f5f9)' }}>
                {t('sidebar.crmClients')}
              </strong>
              .
            </p>
          </div>

          {importManagerId ? (
            <ImportProspectsForm
              managerId={importManagerId}
              onImported={() => setImportRefresh((n) => n + 1)}
            />
          ) : (
            <div
              style={{
                textAlign: 'center',
                padding: 32,
                color: 'var(--muted-foreground, #94a3b8)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8
              }}
            >
              <AlertTriangle size={16} strokeWidth={2} style={{ color: '#eab308' }} />
              {t('team.accountNotConfigured')}
            </div>
          )}
        </div>

        {/* Aperçu des clients importés */}
        {importManagerId && (
          <div
            style={{
              marginTop: 20,
              background: 'var(--secondary, #1e2a3b)',
              borderRadius: 14,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
              padding: 24
            }}
          >
            <h2
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--foreground, #f1f5f9)',
                margin: '0 0 4px',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <ClipboardList size={17} strokeWidth={2} style={{ color: '#3b82f6' }} />
              {t('team.supportImportedTitle')}
            </h2>
            <p
              style={{
                fontSize: 12.5,
                color: 'var(--muted-foreground, #94a3b8)',
                margin: '0 0 16px'
              }}
            >
              {t('team.supportImportedSubtitlePrefix')}{' '}
              <strong style={{ color: 'var(--foreground, #f1f5f9)' }}>
                {t('sidebar.crmClients')}
              </strong>
              .
            </p>
            <ManagerProspectsList
              managerId={importManagerId}
              members={[]}
              refreshTrigger={importRefresh}
              hideAssign={true}
            />
          </div>
        )}
      </AppShell>
    )
  }

  // ── Vue manager : onglets Mon équipe / Mes prospects importés ─────────
  return (
    <AppShell>
      <PageHeader
        title={isSeniorManager ? t('team.orgTitle') : t('team.title')}
        subtitle={
          isSeniorManager
            ? t('team.orgSubtitle')
            : t('team.subtitle')
        }
      />

      {/* Onglets */}
      {canImport && (
        <div
          style={{
            display: 'flex',
            gap: 4,
            marginBottom: 20,
            borderBottom: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`
          }}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                position: 'relative',
                padding: '10px 20px',
                border: 'none',
                background: 'transparent',
                borderBottom:
                  activeTab === tab.id ? `2px solid ${'#2563eb'}` : '2px solid transparent',
                color: activeTab === tab.id ? '#3b82f6' : 'var(--muted-foreground, #94a3b8)',
                fontWeight: activeTab === tab.id ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'all 150ms ease',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {tab.icon} {tab.label}
              {tab.id === 'imports' && selectedProspects.length > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    background: '#2563eb',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    lineHeight: '16px',
                    padding: '0 4px',
                    textAlign: 'center'
                  }}
                >
                  {selectedProspects.length}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Contenu */}
      {activeTab === 'org' ? (
        <OrgGovernanceTab />
      ) : activeTab === 'team' ? (
        <div className="flex flex-col gap-3.5">
          {/* Sélecteur léger : Accès & Équipe vs Assignations */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => setTeamSubView('members')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                teamSubView === 'members'
                  ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              <Users size={13} />
              <span>{isEn ? 'Access & Team' : 'Accès & Équipe'}</span>
            </button>
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => setTeamSubView('assignments')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                teamSubView === 'assignments'
                  ? 'border-[#2F5BEA] bg-[#2F5BEA] text-white'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardList size={13} />
              <span>{isEn ? 'Prospect Assignments' : 'Assignations de prospects'}</span>
              {selectedProspects.length > 0 && (
                <span className="ml-0.5 rounded-full bg-white/20 px-1.5 text-[10px] font-bold">
                  {selectedProspects.length}
                </span>
              )}
            </button>
          </div>

          {teamSubView === 'members' ? (
            <div className="flex flex-col gap-3.5">
              <TeamAccessManager />
              <TeamMembersSection />
              <SupportAgentsSection />
              {isManager && <CrossTeamSupportManager />}
            </div>
          ) : (
            <div className="flex flex-col gap-3.5" ref={assignFormRef}>
              {selectedProspects.length > 0 && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'rgba(37,99,235,0.08)',
                    border: '1px solid rgba(37,99,235,0.2)',
                    fontSize: 12.5,
                    color: 'var(--muted-foreground, #94a3b8)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12
                  }}
                >
                  <span>
                    <span style={{ color: '#3b82f6', fontWeight: 700 }}>
                      {selectedProspects.length}
                    </span>{' '}
                    {t('team.prospectsSelected')}
                  </span>
                  <button
                    onClick={() => setSelectedProspects([])}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--muted-foreground, #94a3b8)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 2
                    }}
                    title={t('team.clearSelection')}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
              <CreateAssignmentForm
                selectedProspects={selectedProspects}
                onAssigned={handleAssigned}
              />
              <AssignmentsTable />
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div
            style={{
              background: 'var(--secondary, #1e2a3b)',
              borderRadius: 14,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
              padding: 20
            }}
          >
            <div style={{ marginBottom: 16 }}>
              <h2
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: 'var(--foreground, #f1f5f9)',
                  margin: '0 0 4px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                <UploadCloud size={17} strokeWidth={2} style={{ color: '#3b82f6' }} />
                {t('team.importTitle')}
              </h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted-foreground, #94a3b8)', margin: 0 }}>
                {t('team.importDesc')}
              </p>
            </div>
            {importManagerId && (
              <ImportProspectsForm
                managerId={importManagerId}
                onImported={() => setImportRefresh((n) => n + 1)}
              />
            )}
          </div>

          <div
            style={{
              background: 'var(--secondary, #1e2a3b)',
              borderRadius: 14,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
              padding: 20
            }}
          >
            <div
              style={{
                marginBottom: 16,
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12
              }}
            >
              <div>
                <h2
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: 'var(--foreground, #f1f5f9)',
                    margin: '0 0 4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  <ClipboardList size={17} strokeWidth={2} style={{ color: '#3b82f6' }} />
                  {t('team.myProspects')}
                </h2>
                <p style={{ fontSize: 12.5, color: 'var(--muted-foreground, #94a3b8)', margin: 0 }}>
                  {isSeniorManager ? t('team.smImportsSubtitle') : t('team.myProspectsDesc')}
                </p>
              </div>
              {!isSeniorManager && selectedProspects.length > 0 && (
                <button
                  onClick={() => {
                    setActiveTab('team')
                    setTeamSubView('assignments')
                    setTimeout(
                      () => assignFormRef.current?.scrollIntoView({ behavior: 'smooth' }),
                      150
                    )
                  }}
                  style={{
                    flexShrink: 0,
                    height: 34,
                    padding: '0 14px',
                    background: '#2563eb',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {t('team.goToForm')}
                </button>
              )}
            </div>
            {user?.uid && (
              <ManagerProspectsList
                managerId={user.uid}
                members={members.map((m) => ({
                  uid: m.uid,
                  name: m.name,
                  email: m.email,
                  active: m.active
                }))}
                isSeniorManager={isSeniorManager}
                teamManagers={teamManagers}
                refreshTrigger={importRefresh}
                onAssignSelection={isSeniorManager ? undefined : handleAssignSelection}
              />
            )}
          </div>
        </div>
      )}
    </AppShell>
  )
}
