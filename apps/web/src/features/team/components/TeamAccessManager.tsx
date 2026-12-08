import { useState, useRef } from 'react'
import { DataCard, Badge, ConfirmDialog } from '@/components/ui/index'
import { EmptyState, LoadingState } from '@/components/feedback/index'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useToast } from '@/hooks/useToast'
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
  Fingerprint,
  Clock,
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
    <div className="flex flex-col gap-3.5">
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
      <DataCard
        title={t('team.createAccess')}
        subtitle={t('team.createAccessDesc')}
        actions={
          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                activeOrPendingCount >= maxMembers
                  ? 'border-red-500/30 bg-red-500/10 text-red-500'
                  : 'border-border bg-secondary/70 text-foreground'
              }`}
              title={
                activeOrPendingCount >= maxMembers
                  ? t('team.quotaReached') ||
                    'Limite atteinte. Passez au plan supérieur pour ajouter plus de commerciaux.'
                  : undefined
              }
            >
              <span className="text-muted-foreground font-medium">
                {t('team.quotaLabel') || (isEn ? 'Quota' : 'Quota')}
              </span>
              <span
                className={`font-bold ${
                  activeOrPendingCount >= maxMembers ? 'text-red-500' : 'text-[#2F5BEA]'
                }`}
              >
                {activeOrPendingCount}/{maxMembers}
              </span>
              <span className="h-1.5 w-14 overflow-hidden rounded-full bg-border">
                <span
                  className={`block h-full rounded-full transition-all duration-300 ${
                    activeOrPendingCount >= maxMembers ? 'bg-red-500' : 'bg-[#2F5BEA]'
                  }`}
                  style={{
                    width: `${Math.min((activeOrPendingCount / (maxMembers || 1)) * 100, 100)}%`
                  }}
                />
              </span>
            </div>
          </div>
        }
      >
        <form onSubmit={handleCreateAccess} className="flex flex-col gap-3">
          {/* Ligne 1 : champs + rôle alignés sur une grille compacte */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex flex-col gap-1">
              <label className="pl-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                {t('team.firstname')}
              </label>
              <Input
                placeholder={isEn ? 'E.g. John' : 'Ex: Jean'}
                value={formData.firstname}
                onChange={(e) => setFormData((p) => ({ ...p, firstname: e.target.value }))}
                required
                style={{ height: 36, borderRadius: 8, padding: '0 10px', fontSize: 13 }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="pl-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                {t('team.lastname')}
              </label>
              <Input
                placeholder={isEn ? 'E.g. Doe' : 'Ex: Dupont'}
                value={formData.lastname}
                onChange={(e) => setFormData((p) => ({ ...p, lastname: e.target.value }))}
                required
                style={{ height: 36, borderRadius: 8, padding: '0 10px', fontSize: 13 }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="pl-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                {t('team.companyOptional')}
              </label>
              <Input
                placeholder={user?.companyName || defaultCompanyLabel}
                value={formData.company}
                onChange={(e) => setFormData((p) => ({ ...p, company: e.target.value }))}
                style={{ height: 36, borderRadius: 8, padding: '0 10px', fontSize: 13 }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="pl-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                {isEn ? 'Email (Direct link)' : 'Email (Lien direct)'}
              </label>
              <Input
                type="email"
                placeholder={isEn ? 'email@example.com' : 'email@exemple.com'}
                value={formData.email}
                onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                style={{ height: 36, borderRadius: 8, padding: '0 10px', fontSize: 13 }}
              />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-1">
              <label className="flex items-center gap-1 pl-0.5 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                <span>{isEn ? 'Role' : 'Rôle'}</span>
                <InfoTooltip
                  size={11}
                  placement="top"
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
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-[12.5px] text-foreground outline-none focus:border-primary"
              >
                <option value="member">
                  {isEn ? 'Sales Rep (Sales)' : 'Commercial (Sales)'}
                </option>
                <option value="support_agent">
                  {isEn ? 'Support Agent (Support)' : 'Agent Support (Support)'}
                </option>
              </select>
            </div>
          </div>

          {/* Ligne 2 : Permissions inline + Aperçu identifiant + CTA sur une seule barre */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                {isEn ? 'Permissions' : 'Permissions'}
                <InfoTooltip
                  size={11}
                  placement="right"
                  content={
                    isEn
                      ? 'Optional permissions: Export = download records. Delete = remove prospects. Reassign = move a prospect to another sales rep.'
                      : 'Permissions optionnelles : Exporter = télécharger les fiches. Supprimer = effacer des prospects. Réassigner = déplacer un prospect vers un autre commercial.'
                  }
                />
              </span>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.canExport}
                  onChange={(e) => setPermissions((p) => ({ ...p, canExport: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-[#2F5BEA]"
                />
                <span>{isEn ? 'Export' : 'Exporter'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.canDelete}
                  onChange={(e) => setPermissions((p) => ({ ...p, canDelete: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-[#2F5BEA]"
                />
                <span>{isEn ? 'Delete' : 'Supprimer'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissions.canAssign}
                  onChange={(e) => setPermissions((p) => ({ ...p, canAssign: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-[#2F5BEA]"
                />
                <span>{isEn ? 'Reassign' : 'Réassigner'}</span>
              </label>

              <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2F5BEA]/25 bg-[#2F5BEA]/8 px-2.5 py-0.5 text-[12px] font-mono font-semibold text-[#2F5BEA]"
                title={t('team.accessIdPreview')}
              >
                <Fingerprint size={13} />
                <span>{previewId}</span>
              </span>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={
                isSubmitting || previewId === '@entreprise' || activeOrPendingCount >= maxMembers
              }
              style={{ borderRadius: 8, padding: '0 16px', height: 34, fontSize: 12.5, fontWeight: 700 }}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw size={14} className="animate-spin" style={{ marginRight: 6 }} />
                  {t('team.creating')}
                </>
              ) : (
                <>
                  <UserPlus size={14} style={{ marginRight: 6 }} />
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
          <div className="flex flex-col gap-1.5">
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
                    borderRadius: 10,
                    border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                    overflow: 'hidden',
                    background: 'var(--secondary, #1e2a3b)',
                    transition: 'all 150ms ease'
                  }}
                >
                  {/* Ligne compacte */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      opacity: isRevoked ? 0.6 : 1,
                      flexWrap: 'wrap',
                      gap: 10
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 11,
                        flex: 1,
                        minWidth: 200
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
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
                        {isActivated ? <UserCheck size={16} /> : <Clock size={16} />}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap'
                          }}
                        >
                          <strong style={{ fontSize: 13.5, fontWeight: 700 }}>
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
                            fontSize: 11.5,
                            color: 'var(--muted-foreground, #94a3b8)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                            marginTop: 1
                          }}
                        >
                          <span style={{ fontFamily: 'monospace', fontWeight: 600, textTransform: 'lowercase' }}>
                            {acc.accessId}
                          </span>
                          {acc.email && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Mail size={10} /> {acc.email}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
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
