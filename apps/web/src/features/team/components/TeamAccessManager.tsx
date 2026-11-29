import { useState, useRef } from 'react'
import { DataCard, Badge, ConfirmDialog } from '@/components/ui/index'
import { EmptyState, LoadingState } from '@/components/feedback/index'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
import { db } from '@/lib/firebase'
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { useTeamMembers } from '@/features/team/hooks/useTeamMembers'
import { useSupportAgents } from '@/features/team/hooks/useSupportAgents'
import { useTranslation } from '@/providers/I18nProvider'
import {
  Trash2,
  Copy,
  Ban,
  ChevronDown,
  UserPlus,
  RefreshCw,
  CheckCircle2,
  Shield,
  Fingerprint,
  Clock,
  XCircle,
  ArrowRight,
  UserCheck,
  Mail
} from 'lucide-react'

function normalizeText(text: string) {
  return (text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function buildAccessId(firstname: string, lastname: string, company: string) {
  const first = normalizeText(firstname)
  const last = normalizeText(lastname)
  const comp = normalizeText(company)
  if (!first && !last && !comp) return '@entreprise'
  return `${first}${last}@${comp}`
}

export function TeamAccessManager() {
  const { user } = useCurrentUser()
  const { pushToast } = useToast()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  // Réutilise les listeners de useTeamMembers et useSupportAgents — évite un 3ème onSnapshot redondant
  const { data: members = [], isLoading: loadingMembers } = useTeamMembers()
  const { data: agents = [], isLoading: loadingAgents } = useSupportAgents()
  const loadingAccesses = loadingMembers || loadingAgents

  // Fusionner les membres et agents de support
  const allTeam = [
    ...members.map((m) => ({ ...m, role: 'member' as const })),
    ...agents.map((a) => ({ ...a, role: 'support_agent' as const }))
  ]

  // Convertit les membres (format TeamMember) en format accesses pour la compatibilité de l'UI
  const accesses = allTeam.map((m) => ({
    id: m.docId || m.accessId || m.uid,
    uid: m.uid,
    accessId: m.accessId,
    firstname: m.name?.split(' ')[0] ?? '',
    lastname: m.name?.split(' ').slice(1).join(' ') ?? '',
    email: m.email,
    role: m.role,
    status: m.active ? 'active' : 'pending',
    activated: m.active,
    managerUid: m.managerUid,
    createdAt: null,
    magicCode: m.magicCode
  }))

  const [formData, setFormData] = useState({
    firstname: '',
    lastname: '',
    company: '',
    email: '',
    role: 'member'
  })
  const [permissions, setPermissions] = useState({
    canExport: false,
    canDelete: false,
    canAssign: false
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [revokeId, setRevokeId] = useState<string | null>(null)
  const [isRevoking, setIsRevoking] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const defaultCompanyLabel = isEn ? 'Company' : 'Entreprise'
  const previewId = buildAccessId(
    formData.firstname,
    formData.lastname,
    formData.company || user?.companyName || defaultCompanyLabel
  )

  const currentPlan = user?.plan || 'free'
  const maxMembers = currentPlan === 'enterprise' ? 10 : currentPlan === 'pro' ? 3 : 0
  // Les agents support (support_agent) sont EXCLUS du quota de membres commerciaux
  const activeOrPendingCount = accesses.filter(
    (acc) => (acc.status === 'pending' || acc.status === 'active') && acc.role !== 'support_agent'
  ).length

  const handleCreateAccess = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    if (activeOrPendingCount >= maxMembers) {
      pushToast({
        type: 'error',
        title: isEn
          ? `Limit reached: The ${currentPlan.toUpperCase()} plan only allows ${maxMembers} sales reps.`
          : `Limite atteinte: Le plan ${currentPlan.toUpperCase()} ne permet que ${maxMembers} commerciaux.`
      })
      return
    }

    setIsSubmitting(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/team/accesses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          firstname: formData.firstname,
          lastname: formData.lastname,
          company: formData.company || user.companyName || defaultCompanyLabel,
          email: formData.email,
          role: formData.role,
          permissions
        })
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(
          data.message || data.error || (isEn ? 'Error during creation' : 'Erreur lors de la création')
        )
      }

      if (data.emailStatus === 'simulated') {
        pushToast({
          type: 'warning',
          title: isEn
            ? 'Access created, but email simulated (Brevo API key missing on Vercel?)'
            : 'Accès créé, mais e-mail simulé (Clé API Brevo manquante sur Vercel ?)'
        })
      } else if (data.emailStatus === 'failed') {
        pushToast({
          type: 'error',
          title: isEn
            ? `Access created, but failed to send email. Error: ${data.emailError}`
            : `Accès créé, mais échec d'envoi de l'e-mail. Erreur: ${data.emailError}`
        })
      } else if (data.emailStatus === 'sent') {
        pushToast({
          type: 'success',
          title: isEn
            ? 'Access created! Activation email sent successfully.'
            : "Accès créé ! E-mail d'activation envoyé avec succès."
        })
      } else {
        pushToast({
          type: 'success',
          title: isEn
            ? 'Access created! Link generated (without sending email).'
            : "Accès créé ! Lien généré (sans envoi d'e-mail)."
        })
      }
      setFormData({ firstname: '', lastname: '', company: '', email: '', role: 'member' })
      setPermissions({ canExport: false, canDelete: false, canAssign: false })
    } catch (e: any) {
      pushToast({ type: 'error', title: `${isEn ? 'Error' : 'Erreur'}: ${e.message}` })
    } finally {
      setIsSubmitting(false)
    }
  }

  const copyLink = async (magicCode?: string, accessId?: string) => {
    if (!magicCode) return
    const link = `${window.location.origin}/activate?code=${magicCode}`
    await navigator.clipboard.writeText(link)
    if (accessId) {
      setCopiedId(accessId)
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current)
      copyTimeoutRef.current = setTimeout(() => setCopiedId(null), 2000)
    }
    pushToast({ type: 'info', title: isEn ? 'Magic link copied!' : 'Lien magique copié !' })
  }

  const copyId = async (id?: string) => {
    if (!id) return
    const lowerId = id.toLowerCase()
    await navigator.clipboard.writeText(lowerId)
    pushToast({ type: 'info', title: `${isEn ? 'ID copied' : 'ID copié'}: ${lowerId}` })
  }

  const executeRevokeAccess = async () => {
    if (!user || !revokeId) return
    setIsRevoking(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/team/accesses/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ accessId: revokeId })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Error during revocation' : 'Erreur lors de la révocation'))
      }

      pushToast({
        type: 'success',
        title: isEn ? 'Access revoked and sales rep detached' : 'Accès révoqué et commercial détaché'
      })
      setRevokeId(null)
    } catch (e: any) {
      pushToast({ type: 'error', title: `${isEn ? 'Error' : 'Erreur'}: ${e.message}` })
    } finally {
      setIsRevoking(false)
    }
  }

  const deleteMember = async (accessId: string) => {
    if (!user) return
    setDeletingId(accessId)
    try {
      const token = await user.getIdToken()
      const res = await fetch(`/api/team/members/${encodeURIComponent(accessId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error((json as any).message ?? `${isEn ? 'Error' : 'Erreur'} ${res.status}`)
      }
      pushToast({
        type: 'success',
        title: isEn
          ? `Sales rep deleted (${json.pipelineDeleted ?? 0} pipeline items removed)`
          : `Commercial supprimé (${json.pipelineDeleted ?? 0} items pipeline retirés)`
      })
      setConfirmDeleteId(null)
      // Real-time listener updates the list automatically
    } catch (e: any) {
      pushToast({
        type: 'error',
        title: `${isEn ? 'Delete error' : 'Erreur suppression'}: ${e.message}`
      })
    } finally {
      setDeletingId(null)
    }
  }

  if (user?.role !== 'manager') return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `
        }}
      />
      <DataCard title={t('team.createAccess')} subtitle={t('team.createAccessDesc')}>
        <form
          onSubmit={handleCreateAccess}
          style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 16
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textTransform: 'uppercase',
                  paddingLeft: 4
                }}
              >
                {t('team.firstname')}
              </label>
              <Input
                placeholder={isEn ? 'E.g. John' : 'Ex: Jean'}
                value={formData.firstname}
                onChange={(e) => setFormData((p) => ({ ...p, firstname: e.target.value }))}
                required
                style={{ borderRadius: 10, padding: '12px 14px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textTransform: 'uppercase',
                  paddingLeft: 4
                }}
              >
                {t('team.lastname')}
              </label>
              <Input
                placeholder={isEn ? 'E.g. Doe' : 'Ex: Dupont'}
                value={formData.lastname}
                onChange={(e) => setFormData((p) => ({ ...p, lastname: e.target.value }))}
                required
                style={{ borderRadius: 10, padding: '12px 14px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textTransform: 'uppercase',
                  paddingLeft: 4
                }}
              >
                {t('team.companyOptional')}
              </label>
              <Input
                placeholder={user?.companyName || defaultCompanyLabel}
                value={formData.company}
                onChange={(e) => setFormData((p) => ({ ...p, company: e.target.value }))}
                style={{ borderRadius: 10, padding: '12px 14px' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textTransform: 'uppercase',
                  paddingLeft: 4
                }}
              >
                {isEn ? 'Email (Direct link dispatch)' : 'Email (Envoi lien direct)'}
              </label>
              <Input
                type="email"
                placeholder={isEn ? 'email@example.com' : 'email@exemple.com'}
                value={formData.email}
                onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                style={{ borderRadius: 10, padding: '12px 14px' }}
              />
            </div>
          </div>

          {/* Permissions Toggles */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: '16px 20px',
              background: 'rgba(255,255,255,0.02)',
              borderRadius: 12,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxWidth: 300,
                marginBottom: 8
              }}
            >
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                {isEn ? 'Collaborator role' : 'Rôle du collaborateur'}
                <InfoTooltip
                  size={12}
                  placement="right"
                  content={
                    isEn
                      ? 'Sales Representative (Sales): accesses the pipeline. CRM Support Agent (Support): manages converted clients (Concluded status).'
                      : 'Collaborateur commercial (Sales) : accède au pipeline. Agent de support CRM (Support) : gère les clients convertis (statut Conclu).'
                  }
                />
              </label>
              <select
                value={formData.role}
                onChange={(e) => setFormData((p) => ({ ...p, role: e.target.value }))}
                style={{
                  height: 36,
                  borderRadius: 8,
                  border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                  background: 'var(--background, #0b1120)',
                  color: 'var(--foreground, #f1f5f9)',
                  fontSize: 13,
                  fontFamily: 'inherit',
                  outline: 'none',
                  padding: '0 8px'
                }}
              >
                <option value="member">
                  {isEn ? 'Sales Representative (Sales)' : 'Collaborateur commercial (Sales)'}
                </option>
                <option value="support_agent">
                  {isEn ? 'CRM Support Agent (Support)' : 'Agent de support CRM (Support)'}
                </option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground, #94a3b8)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {isEn ? 'Permissions' : 'Permissions'}
              </span>
              <InfoTooltip
                size={12}
                placement="right"
                content={
                  isEn
                    ? 'Optional permissions: Export = download records. Delete = remove prospects. Reassign = move a prospect to another sales rep.'
                    : 'Permissions optionnelles : Exporter = télécharger les fiches. Supprimer = effacer des prospects. Réassigner = déplacer un prospect vers un autre commercial.'
                }
              />
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={permissions.canExport}
                  onChange={(e) => setPermissions((p) => ({ ...p, canExport: e.target.checked }))}
                  style={{ accentColor: '#6366f1', width: 16, height: 16 }}
                />
                {isEn ? 'Can export data' : 'Peut exporter les données'}
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={permissions.canDelete}
                  onChange={(e) => setPermissions((p) => ({ ...p, canDelete: e.target.checked }))}
                  style={{ accentColor: '#6366f1', width: 16, height: 16 }}
                />
                {isEn ? 'Can delete prospects' : 'Peut supprimer des prospects'}
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={permissions.canAssign}
                  onChange={(e) => setPermissions((p) => ({ ...p, canAssign: e.target.checked }))}
                  style={{ accentColor: '#6366f1', width: 16, height: 16 }}
                />
                {isEn ? 'Can reassign prospects' : 'Peut réassigner des prospects'}
              </label>
            </div>
          </div>

          {/* Quota Collaborateurs */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '16px 20px',
              borderRadius: 12,
              background:
                activeOrPendingCount >= maxMembers
                  ? 'rgba(239,68,68,0.04)'
                  : 'rgba(99,102,241,0.04)',
              border: `1px solid ${activeOrPendingCount >= maxMembers ? 'rgba(239,68,68,0.15)' : 'rgba(99,102,241,0.15)'}`,
              transition: 'all 200ms ease'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--foreground, #f1f5f9)' }}>
                {t('team.quotaLabel') || (isEn ? 'Collaborator quota:' : 'Quota de collaborateurs :')}
                <span
                  style={{
                    marginLeft: 6,
                    color: activeOrPendingCount >= maxMembers ? '#ef4444' : '#3b82f6',
                    fontWeight: 800
                  }}
                >
                  {activeOrPendingCount}
                </span>{' '}
                <span style={{ color: 'var(--muted-foreground, #64748b)', fontWeight: 400 }}>
                  / {maxMembers}
                </span>
              </span>
              {activeOrPendingCount >= maxMembers && (
                <span style={{ fontSize: 11.5, color: '#ef4444', fontWeight: 700 }}>
                  {t('team.quotaReached') ||
                    'Limite atteinte. Passez au plan supérieur pour ajouter plus de commerciaux.'}
                </span>
              )}
            </div>

            <div
              style={{
                height: 6,
                width: '100%',
                background: 'var(--card, #131c2e)',
                borderRadius: 10,
                overflow: 'hidden',
                border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`
              }}
            >
              <div
                style={{
                  width: `${Math.min((activeOrPendingCount / (maxMembers || 1)) * 100, 100)}%`,
                  height: '100%',
                  background: activeOrPendingCount >= maxMembers ? '#ef4444' : '#3b82f6',
                  borderRadius: 10,
                  transition: 'width 400ms ease-out'
                }}
              />
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
              background: 'var(--card, #131c2e)',
              padding: '16px 20px',
              borderRadius: 12,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
              boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.02)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#3b82f6',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
                }}
              >
                <Fingerprint size={20} />
              </div>
              <div>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--muted-foreground, #94a3b8)',
                    fontWeight: 600,
                    display: 'block'
                  }}
                >
                  {t('team.accessIdPreview')}
                </span>
                <strong
                  style={{
                    fontSize: 16,
                    color: '#3b82f6',
                    fontFamily: 'monospace',
                    letterSpacing: '0.02em'
                  }}
                >
                  {previewId}
                </strong>
              </div>
            </div>
            <Button
              type="submit"
              variant="primary"
              disabled={
                isSubmitting || previewId === '@entreprise' || activeOrPendingCount >= maxMembers
              }
              style={{ borderRadius: 10, padding: '10px 24px', fontWeight: 800 }}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw size={16} className="animate-spin" style={{ marginRight: 8 }} />
                  {t('team.creating')}
                </>
              ) : (
                <>
                  <UserPlus size={16} style={{ marginRight: 8 }} />
                  {t('team.generateAccess')}
                </>
              )}
            </Button>
          </div>
        </form>
      </DataCard>

      <DataCard
        title={t('team.generatedAccesses')}
        subtitle={`${accesses.length} ${t('team.totalAccesses')}`}
      >
        {loadingAccesses ? (
          <LoadingState />
        ) : accesses.length === 0 ? (
          <EmptyState
            illustration="/illustrations/empty-states/no-access.png"
            title={t('team.noAccess')}
            description={t('team.noAccessDesc')}
            illustrationSize="sm"
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {accesses.map((acc) => {
              const isActivated = acc.activated === true
              const isRevoked = acc.status === 'revoked'
              const isPendingEmail = acc.status === 'pending_email'
              const displayStatus = isRevoked
                ? 'revoked'
                : isActivated
                  ? 'active'
                  : isPendingEmail
                    ? 'pending_email'
                    : 'pending'
              const isConfirmingDelete = confirmDeleteId === acc.id
              const isDeleting = deletingId === acc.id

              return (
                <div
                  key={acc.id}
                  style={{
                    borderRadius: 14,
                    border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                    overflow: 'hidden',
                    background: 'var(--secondary, #1e2a3b)',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                    transition: 'all 200ms ease'
                  }}
                >
                  {/* Main row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '16px 20px',
                      opacity: isRevoked ? 0.6 : 1,
                      flexWrap: 'wrap',
                      gap: 12
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        flex: 1,
                        minWidth: 200
                      }}
                    >
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 10,
                          background: isRevoked
                            ? 'var(--secondary, #1e2a3b)'
                            : isActivated
                              ? 'rgba(37,99,235,0.1)'
                              : 'rgba(99,102,241,0.1)',
                          color: isRevoked
                            ? 'var(--muted-foreground, #64748b)'
                            : isActivated
                              ? '#2563eb'
                              : '#6366f1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        {isActivated ? <UserCheck size={20} /> : <Clock size={20} />}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 2,
                            flexWrap: 'wrap'
                          }}
                        >
                          <strong style={{ fontSize: 14, fontWeight: 800 }}>
                            {acc.firstname} {acc.lastname}
                          </strong>
                          <Badge
                            variant={
                              displayStatus === 'active'
                                ? 'success'
                                : displayStatus === 'revoked'
                                  ? 'danger'
                                  : 'default'
                            }
                            style={{ fontSize: 9, padding: '1px 6px' }}
                          >
                            {displayStatus === 'active'
                              ? t('team.active')
                              : displayStatus === 'revoked'
                                ? t('team.revoked')
                                : displayStatus === 'pending_email'
                                  ? t('team.pendingEmail')
                                  : t('team.pending')}
                          </Badge>
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--muted-foreground, #94a3b8)',
                            fontFamily: 'monospace',
                            fontWeight: 600,
                            textTransform: 'lowercase'
                          }}
                        >
                          {acc.accessId}
                        </div>
                        {acc.email && (
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--muted-foreground, #64748b)',
                              marginTop: 2,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            <Mail size={10} /> {acc.email}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      {displayStatus === 'pending' || displayStatus === 'pending_email' ? (
                        <>
                          {acc.magicCode ? (
                            <button
                              title={
                                isEn
                                  ? 'Copy activation magic link'
                                  : "Copier le lien magique d'activation"
                              }
                              onClick={() => copyLink(acc.magicCode, acc.id)}
                              style={{
                                ...btnStyle(copiedId === acc.id ? '#10b981' : '#10b981'),
                                background:
                                  copiedId === acc.id
                                    ? 'rgba(16,185,129,0.15)'
                                    : 'rgba(16,185,129,0.08)',
                                border: `1px solid ${copiedId === acc.id ? 'rgba(16,185,129,0.5)' : 'rgba(16,185,129,0.2)'}`,
                                fontWeight: 700,
                                transition: 'all 200ms ease'
                              }}
                            >
                              {copiedId === acc.id ? (
                                <>
                                  <CheckCircle2 size={13} /> {isEn ? 'Copied!' : 'Copié !'}
                                </>
                              ) : (
                                <>
                                  <Copy size={13} /> {isEn ? 'Access link' : "Lien d'accès"}
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              title={t('team.copyAccessId')}
                              onClick={() => copyId(acc.accessId)}
                              style={btnStyle('#6366f1')}
                            >
                              <Copy size={13} /> {t('team.copy')} ID
                            </button>
                          )}
                        </>
                      ) : null}
                      {/* Revoke – only for non-revoked */}
                      {displayStatus !== 'revoked' && (
                        <button
                          type="button"
                          title={t('team.revokeAccess')}
                          onClick={() => setRevokeId(acc.id)}
                          style={btnStyle('#f59e0b')}
                        >
                          <Ban size={13} /> {t('team.revoke')}
                        </button>
                      )}
                      {/* Delete – always available */}
                      <button
                        title={t('team.deletePermanently')}
                        onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : acc.id)}
                        style={{
                          ...btnStyle('#ef4444'),
                          background: isConfirmingDelete ? 'rgba(239,68,68,0.1)' : 'transparent'
                        }}
                      >
                        <Trash2 size={13} /> {t('team.delete')}
                        <ChevronDown
                          size={11}
                          style={{
                            marginLeft: 2,
                            transform: isConfirmingDelete ? 'rotate(180deg)' : 'none',
                            transition: 'transform 200ms'
                          }}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Confirmation panel – slides in below the row */}
                  {isConfirmingDelete && (
                    <div
                      style={{
                        padding: '12px 14px',
                        background: 'rgba(239,68,68,0.06)',
                        borderTop: '1px solid rgba(239,68,68,0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        animation: 'slideDown 150ms ease'
                      }}
                    >
                      <div style={{ fontSize: 13, color: '#EF4444', lineHeight: 1.5 }}>
                        <strong>{t('team.deletePermanently')}</strong> {acc.firstname}{' '}
                        {acc.lastname} ?<br />
                        <span style={{ fontSize: 11.5, opacity: 0.8 }}>
                          {t('team.deleteWarning')}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          style={btnStyle('var(--muted-foreground, #94a3b8)')}
                        >
                          {t('team.cancel')}
                        </button>
                        <button
                          onClick={() => void deleteMember(acc.id)}
                          disabled={isDeleting}
                          style={{
                            ...btnStyle('#EF4444'),
                            background: 'rgba(239,68,68,0.12)',
                            fontWeight: 700
                          }}
                        >
                          <Trash2 size={13} />
                          {isDeleting ? t('team.deleting') : t('team.confirmDeleteBtn')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </DataCard>

      <ConfirmDialog
        isOpen={Boolean(revokeId)}
        title={t('team.revokeAccess') || (isEn ? 'Revoke this access' : 'Révoquer cet accès')}
        description={
          isEn
            ? 'The sales rep will no longer be able to sign in with this access ID until reactivated.'
            : "Le commercial ne pourra plus se connecter avec cet identifiant d'accès tant qu'il ne sera pas réactivé."
        }
        confirmText={t('team.revoke') || (isEn ? 'Revoke' : 'Révoquer')}
        cancelText={t('team.cancel') || (isEn ? 'Cancel' : 'Annuler')}
        variant="warning"
        isLoading={isRevoking}
        onConfirm={executeRevokeAccess}
        onCancel={() => {
          if (!isRevoking) setRevokeId(null)
        }}
      />
    </div>
  )
}

function btnStyle(color: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    height: 28,
    padding: '0 10px',
    borderRadius: 7,
    border: `1px solid ${color}22`,
    background: `${color}11`,
    color,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
    transition: 'all 150ms ease',
    whiteSpace: 'nowrap'
  }
}
