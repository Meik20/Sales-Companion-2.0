'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { routes } from '@/constants/routes'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTranslation } from '@/providers/I18nProvider'
import { useToast } from '@/hooks/useToast'
import { Panel, Badge, MetricCard, StatsGrid } from '@/components/ui/index'
import { BUSINESS_SECTORS, GEOGRAPHY, SUPPORTED_COUNTRIES } from '@sales-companion/shared'
import {
  Building2,
  Briefcase,
  MapPin,
  Edit3,
  Phone,
  User,
  Check,
  X,
  ShieldCheck,
  RefreshCw,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  Tag
} from 'lucide-react'
import { CountryFlag } from '@/components/ui/CountrySelect'
import { getSubscriptionStatus } from '@/lib/subscriptionStatus'
import { getRoleDisplayLabel, getRoleBadgeStyle } from '@/lib/role-labels'

const planBadge: Record<string, 'default' | 'info' | 'success' | 'gold'> = {
  free: 'default',
  starter: 'info',
  pro: 'info',
  enterprise: 'gold'
}

export function ProfileCard() {
  const { t, lang } = useTranslation()
  const { user, loading } = useCurrentUser()
  const { pushToast } = useToast()
  const router = useRouter()
  const searchParams = useSearchParams()
  const editTokenParam = searchParams.get('edit_token')

  const [isAuthorizedBySupport, setIsAuthorizedBySupport] = useState(false)
  const [activeEditToken, setActiveEditToken] = useState<string | null>(editTokenParam)
  const [requestingSupport, setRequestingSupport] = useState(false)

  // Données locales optimistes pour affichage instantané dès l'enregistrement
  const [localProfile, setLocalProfile] = useState<{
    name?: string
    company?: string
    sector?: string
    region?: string
    phone?: string
  } | null>(null)

  const [resolvedSegment, setResolvedSegment] = useState<string | null>(user?.segment ?? null)

  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    company: '',
    sector: '',
    region: '',
    phone: ''
  })

  // Vérification du jeton à usage unique si passé dans l'URL
  useEffect(() => {
    if (editTokenParam && user) {
      const tokenToVerify = editTokenParam
      setActiveEditToken(tokenToVerify)

      // 1. Nettoyer immédiatement l'URL pour supprimer le jeton et empêcher toute réutilisation lors d'un rafraîchissement (F5)
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href)
        url.searchParams.delete('edit_token')
        window.history.replaceState(null, '', url.pathname + (url.search ? url.search : ''))
      }

      // 2. Consommer le jeton sur le serveur (usage unique strict)
      user.getIdToken().then((idToken) => {
        fetch('/api/profile/verify-edit-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({ token: tokenToVerify })
        })
          .then((res) => res.json())
          .then((data) => {
            if (data.valid) {
              setIsAuthorizedBySupport(true)
              pushToast({
                type: 'success',
                title:
                  'Autorisation à usage unique validée ! Vous pouvez modifier vos informations.'
              })
              setFormData({
                name: localProfile?.name ?? user.name ?? '',
                company: localProfile?.company ?? user.company ?? user.companyName ?? '',
                sector: localProfile?.sector ?? user.sector ?? user.industry ?? '',
                region: localProfile?.region ?? user.region ?? '',
                phone: localProfile?.phone ?? user.phone ?? ''
              })
              setIsEditing(true)
            } else if (data.error) {
              setActiveEditToken(null)
              setIsAuthorizedBySupport(false)
              setIsEditing(false)
              pushToast({
                type: 'error',
                title: data.error
              })
            }
          })
          .catch(() => {
            setActiveEditToken(null)
            setIsAuthorizedBySupport(false)
            setIsEditing(false)
          })
      })
    }
  }, [editTokenParam, user?.uid])

  // Résolution et auto-guérison du segment d'appartenance s'il est manquant sur le document client
  useEffect(() => {
    if (user?.segment) {
      setResolvedSegment(user.segment)
      return
    }
    if (
      user &&
      !user.segment &&
      (user.orgCode ||
        user.role === 'member' ||
        user.role === 'manager' ||
        user.role === 'support_agent')
    ) {
      user
        .getIdToken()
        .then((idToken) => {
          fetch('/api/profile/segment', {
            headers: {
              Authorization: `Bearer ${idToken}`
            }
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (data?.segment) {
                setResolvedSegment(data.segment)
              }
            })
            .catch(() => { })
        })
        .catch(() => { })
    }
  }, [user?.uid, user?.segment, user?.orgCode, user?.role])

  const handleRequestProfileChange = async () => {
    if (!user) return
    const reason = window.prompt(
      'Précisez brièvement les informations que vous souhaitez modifier (ex: changement de numéro, nouvelle raison sociale, etc.) :'
    )
    if (reason === null) return // Annulé par l'utilisateur

    setRequestingSupport(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/support/profile-change/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ reason })
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la création du ticket.')
      }

      pushToast({
        type: 'success',
        title: 'Demande transmise au support ! Redirection en cours...'
      })

      if (data.threadId) {
        router.push(`${routes.support}?ticket=${encodeURIComponent(data.threadId)}`)
      }
    } catch (err: any) {
      console.error('Request profile change error:', err)
      pushToast({
        type: 'error',
        title: err.message || 'Erreur lors de la demande au support.'
      })
    } finally {
      setRequestingSupport(false)
    }
  }

  const openEditModal = () => {
    if (!user) return
    setFormData({
      name: localProfile?.name ?? user.name ?? '',
      company: localProfile?.company ?? user.company ?? user.companyName ?? '',
      sector: localProfile?.sector ?? user.sector ?? user.industry ?? '',
      region: localProfile?.region ?? user.region ?? '',
      phone: localProfile?.phone ?? user.phone ?? ''
    })
    setIsEditing(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.uid) return

    setSaving(true)
    const newName = formData.name.trim()
    const newCompany = formData.company.trim()
    const newSector = formData.sector
    const newRegion = formData.region
    const newPhone = formData.phone.trim()

    try {
      const idToken = await user.getIdToken()
      const res = await fetch('/api/profile/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          token: activeEditToken,
          name: newName,
          company: newCompany,
          sector: newSector,
          region: newRegion,
          phone: newPhone
        })
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la mise à jour du profil.')
      }

      // 1. Mise à jour immédiate de l'affichage local (0ms de latence)
      setLocalProfile({
        name: newName,
        company: newCompany,
        sector: newSector,
        region: newRegion,
        phone: newPhone
      })

      // 2. Disparition immédiate du formulaire et révocation de l'accès
      setIsEditing(false)
      setIsAuthorizedBySupport(false)
      setActiveEditToken(null)

      pushToast({
        type: 'success',
        title: t('profile.profileUpdatedToast' as any) || 'Profil mis à jour avec succès !'
      })
    } catch (err: any) {
      console.error('[ProfileCard] Error updating profile:', err)
      pushToast({
        type: 'error',
        title:
          err?.message ||
          t('profile.profileUpdateErrorToast' as any) ||
          'Erreur lors de la mise à jour du profil.'
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <Panel>
        <p style={{ color: 'var(--muted-foreground, #94a3b8)', textAlign: 'center', padding: 32 }}>
          {t('profile.loading')}
        </p>
      </Panel>
    )
  }

  if (!user) return null

  const isBillingRestricted =
    user.role === 'manager' &&
    ((user as any).orgRole === 'team_manager' ||
      (user as any).orgRole === 'executive' ||
      (user as any).isPrimarySeniorManager === false ||
      Boolean((user as any).invitedByUid) ||
      Boolean((user as any).seniorManagerUid))

  const userCountry = user.country || 'CM'
  const countryObj = SUPPORTED_COUNTRIES.find((country) => country.code === userCountry)
  const countryName =
    (lang === 'en' ? countryObj?.nameEn : countryObj?.name) ?? countryObj?.name ?? 'Cameroun'
  const geography = GEOGRAPHY[userCountry] ?? GEOGRAPHY.CM!

  const usagePercent =
    user.dailyLimit > 0 ? Math.round((user.dailyUsed / user.dailyLimit) * 100) : 0

  const usageColor =
    usagePercent > 80 ? '#f87171' : usagePercent > 60 ? '#fbbf24' : 'var(--color-primary)'

  const displayName = localProfile?.name ?? user.name ?? t('profile.defaultName')
  const displayCompany =
    localProfile?.company !== undefined ? localProfile.company : user.company || user.companyName
  const displaySector =
    localProfile?.sector !== undefined ? localProfile.sector : user.sector || user.industry
  const displayRegion = localProfile?.region !== undefined ? localProfile.region : user.region
  const displayPhone = localProfile?.phone !== undefined ? localProfile.phone : user.phone
  const rawBaseSeg = user.segment || resolvedSegment || null
  const displaySegment = user.displaySegment || (user.zone && rawBaseSeg ? `${rawBaseSeg} (${user.zone})` : rawBaseSeg)
  const showSegmentBadge = Boolean(
    displaySegment ||
    user.orgCode ||
    user.role === 'manager' ||
    user.role === 'member' ||
    user.role === 'support_agent'
  )

  const subStatus = getSubscriptionStatus(user.subscriptionExpiresAt, user.plan)
  const roleLabel = getRoleDisplayLabel({
    role: user.role,
    orgRole: user.orgRole,
    lang,
    customRoleLabel: user.customRoleLabel
  })
  const roleBadgeStyle = getRoleBadgeStyle(user.role, user.orgRole)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Bannière d'alerte si expiration proche (< 15j) ou expirée */}
      {user.plan !== 'free' &&
        (subStatus.level === 'alert' ||
          subStatus.level === 'critical' ||
          subStatus.level === 'expired') && (
          <div
            style={{
              padding: '14px 18px',
              borderRadius: 12,
              background: subStatus.bgColor,
              border: `1px solid ${subStatus.borderColor}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: `${subStatus.color}20`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: subStatus.color,
                  flexShrink: 0
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: subStatus.color }}>
                  {subStatus.level === 'expired'
                    ? 'Votre abonnement est arrivé à expiration'
                    : `Votre abonnement expire ${subStatus.daysLeft <= 1 ? 'demain' : `dans ${subStatus.daysLeft} jours`}`}
                </div>
                <div
                  style={{ fontSize: 12, color: 'var(--muted-foreground, #94a3b8)', marginTop: 2 }}
                >
                  {subStatus.level === 'expired'
                    ? 'Renouvelez votre formule pour rétablir vos quotas et fonctionnalités.'
                    : `Date d'échéance : ${subStatus.dateLabel}. Pensez à renouveler pour conserver vos accès sans interruption.`}
                </div>
              </div>
            </div>
            {!isBillingRestricted ? (
              <button
                type="button"
                onClick={() => router.push(routes.upgrade)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: subStatus.color,
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'opacity 150ms ease'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.9')}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
              >
                <span>Renouveler mon plan</span>
                <ArrowRight size={14} />
              </button>
            ) : (
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)' }}>
                {lang === 'en'
                  ? 'Managed by primary organization initiator (SM1)'
                  : "Géré par l'initiateur principal de l'organisation (SM1)"}
              </span>
            )}
          </div>
        )}
      {/* Header card with Company & Sector */}
      <Panel>
        <div
          style={{
            display: 'flex',
            gap: 20,
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            position: 'relative'
          }}
        >
          {/* Avatar */}
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: 'rgba(55,138,221,0.15)',
              border: '2px solid rgba(55,138,221,0.3)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              fontSize: 26,
              fontWeight: 800,
              fontFamily: 'inherit'
            }}
          >
            {(localProfile?.name || user.name)?.[0]?.toUpperCase() ||
              user.email?.[0]?.toUpperCase() ||
              '?'}
          </div>

          {/* Infos */}
          <div style={{ flex: 1, minWidth: '280px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                marginBottom: 6
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: 22,
                  fontWeight: 800,
                  color: 'var(--foreground, #f1f5f9)',
                  fontFamily: 'inherit'
                }}
              >
                {displayName}
              </h2>
              <Badge variant={planBadge[user.plan] ?? 'default'}>{user.plan?.toUpperCase()}</Badge>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground, #94a3b8)' }}>
              {user.email}
            </p>
            <div style={{ margin: '6px 0 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 9999,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  background: roleBadgeStyle.bg,
                  color: roleBadgeStyle.color
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: roleBadgeStyle.color
                  }}
                />
                {roleLabel}
              </span>
            </div>

            {/* Badges Entreprise, Secteur, Région & Téléphone */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
              {/* Entreprise */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--secondary, #1e2a3b)',
                  border: '1px solid var(--border, rgba(255,255,255,0.1))',
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  color: 'var(--foreground, #f1f5f9)'
                }}
              >
                <Building2 size={15} style={{ color: 'var(--color-primary, #3b82f6)' }} />
                <span>
                  <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                    {t('profile.companyLabel' as any) || 'Entreprise'} :
                  </strong>{' '}
                  {displayCompany ? (
                    <span style={{ fontWeight: 600 }}>{displayCompany}</span>
                  ) : (
                    <span
                      style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}
                    >
                      {t('profile.noCompany' as any) || 'Non renseignée'}
                    </span>
                  )}
                </span>
              </div>

              {/* Segment d'appartenance – affiché pour toute organisation / équipe ou si segment défini */}
              {showSegmentBadge && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'var(--secondary, #1e2a3b)',
                    border: '1px solid var(--border, rgba(255,255,255,0.1))',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--foreground, #f1f5f9)'
                  }}
                >
                  <Tag size={15} style={{ color: '#a78bfa' }} />
                  <span>
                    <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                      {t('profile.segmentLabel' as any) || 'Segment'} :
                    </strong>{' '}
                    {displaySegment ? (
                      <span style={{ fontWeight: 600 }}>{displaySegment}</span>
                    ) : (
                      <span
                        style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}
                      >
                        {t('profile.noSegment' as any) ||
                          (lang === 'en' ? 'Not assigned' : 'Non assigné')}
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* Secteur d'activité */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--secondary, #1e2a3b)',
                  border: '1px solid var(--border, rgba(255,255,255,0.1))',
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  color: 'var(--foreground, #f1f5f9)'
                }}
              >
                <Briefcase size={15} style={{ color: '#10b981' }} />
                <span>
                  <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                    {t('profile.sectorLabel' as any) || "Secteur d'activité"} :
                  </strong>{' '}
                  {displaySector ? (
                    <span style={{ fontWeight: 600 }}>{displaySector}</span>
                  ) : (
                    <span
                      style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}
                    >
                      {t('profile.noSector' as any) || 'Non renseigné'}
                    </span>
                  )}
                </span>
              </div>

              {/* Région */}
              {displayRegion && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'var(--secondary, #1e2a3b)',
                    border: '1px solid var(--border, rgba(255,255,255,0.1))',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--foreground, #f1f5f9)'
                  }}
                >
                  <MapPin size={15} style={{ color: '#f59e0b' }} />
                  <span>
                    <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                      {t('profile.regionLabel' as any) || 'Région'} :
                    </strong>{' '}
                    <span style={{ fontWeight: 600 }}>{displayRegion}</span>
                  </span>
                </div>
              )}

              {/* Téléphone */}
              {displayPhone && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'var(--secondary, #1e2a3b)',
                    border: '1px solid var(--border, rgba(255,255,255,0.1))',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--foreground, #f1f5f9)'
                  }}
                >
                  <Phone size={15} style={{ color: 'var(--color-primary, #3b82f6)' }} />
                  <span>
                    <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                      {t('profile.phoneLabel' as any) || 'Téléphone'} :
                    </strong>{' '}
                    <span style={{ fontWeight: 600 }}>{displayPhone}</span>
                  </span>
                </div>
              )}

              {/* Pays, lecture seule */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--secondary, #1e2a3b)',
                  border: '1px solid var(--border, rgba(255,255,255,0.1))',
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  color: 'var(--foreground, #f1f5f9)'
                }}
              >
                <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center' }}>
                  <CountryFlag code={userCountry} size="sm" />
                </span>
                <span>
                  <strong style={{ color: 'var(--muted-foreground, #94a3b8)', fontWeight: 500 }}>
                    Pays :
                  </strong>{' '}
                  <span style={{ fontWeight: 600 }}>{countryName}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Actions selon le rôle */}
          {user.role === 'independent' || user.role === 'admin' ? (
            <button
              onClick={openEditModal}
              className="flex items-center gap-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer"
            >
              <Edit3 size={14} />
              {t('profile.editProfileBtn' as any) || 'Modifier mes informations'}
            </button>
          ) : user.role === 'manager' ? (
            <div className="flex flex-col items-end gap-1.5">
              {isAuthorizedBySupport ? (
                <>
                  <button
                    onClick={openEditModal}
                    className="flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer shadow-sm"
                  >
                    <Edit3 size={14} />
                    {t('profile.editProfileBtn' as any) || 'Modifier mes informations'}
                  </button>
                  <span className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1">
                    <Check size={13} />
                    Autorisation active accordée par le support
                  </span>
                </>
              ) : (
                <>
                  <button
                    onClick={handleRequestProfileChange}
                    disabled={requestingSupport}
                    className="flex items-center gap-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer"
                  >
                    {requestingSupport ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Envoi au support…</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={14} />
                        {t('profile.requestChangeViaSupportBtn' as any) ||
                          'Demander une modification au support'}
                      </>
                    )}
                  </button>
                  <span className="text-[11px] text-muted-foreground/70 max-w-[260px] text-right">
                    {t('profile.managerProfileLockedNotice' as any)}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck size={14} className="text-muted-foreground" />
              <span>{t('profile.memberProfileLockedNotice' as any)}</span>
            </div>
          )}
        </div>
      </Panel>

      {/* Modal / Formulaire d'édition du profil */}
      {isEditing && (
        <Panel>
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Edit3 size={16} className="text-primary" />
                {t('profile.editProfileTitle' as any) || 'Modifier le profil professionnel'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-muted-foreground hover:text-foreground cursor-pointer p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Nom complet */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <User size={13} /> {t('profile.fullNameLabel' as any) || 'Nom complet'}
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Jean Dupont"
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                  required
                />
              </div>

              {/* Nom de l'entreprise */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Building2 size={13} />{' '}
                  {t('profile.companyLabel' as any) || "Nom de l'entreprise"}
                </label>
                <input
                  type="text"
                  value={formData.company}
                  onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  placeholder="Ex: BatiCameroun SARL, AgriPlus, etc."
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
              </div>

              {/* Secteur d'activité */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Briefcase size={13} /> {t('profile.sectorLabel' as any) || "Secteur d'activité"}
                </label>
                <select
                  value={formData.sector}
                  onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                >
                  <option value="">
                    -- {t('profile.noSector' as any) || 'Sélectionner un secteur'} --
                  </option>
                  {BUSINESS_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {/* Région */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <MapPin size={13} /> {t('profile.regionLabel' as any) || 'Région principale'}
                </label>
                <select
                  value={formData.region}
                  onChange={(e) => setFormData({ ...formData, region: e.target.value })}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                >
                  <option value="">
                    -- {t('profile.selectRegion' as any) || 'Sélectionner une région'} --
                  </option>
                  {geography.regions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Téléphone */}
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Phone size={13} /> {t('profile.phoneLabel' as any) || 'Numéro de téléphone'}
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="Ex: +237 6XX XX XX XX"
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary max-w-md"
                />
              </div>
            </div>

            {/* Boutons d'action */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-lg border border-border bg-transparent px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary transition-colors cursor-pointer"
              >
                {t('profile.cancelBtn' as any) || 'Annuler'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Check size={14} />
                {saving
                  ? t('profile.loading')
                  : t('profile.saveBtn' as any) || 'Enregistrer les modifications'}
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Stats – masqués pour l'agent support (pas de quota de recherche) */}
      {user.role !== 'support_agent' ? (
        <>
          <StatsGrid>
            <MetricCard
              label={
                user.plan === 'free'
                  ? t('profile.searchesThisMonth' as any) || 'Recherches ce mois'
                  : t('profile.searchesToday')
              }
              value={`${user.dailyUsed} / ${user.dailyLimit}`}
              hint={`${usagePercent}% ${t('profile.quotaUsed')}`}
              accent
            />
            <MetricCard
              label={
                user.plan === 'free'
                  ? t('profile.monthlyQuota' as any) || 'Quota mensuel'
                  : t('profile.dailyQuota')
              }
              value={user.dailyLimit}
              hint={
                user.plan === 'free'
                  ? t('profile.resetMonthly' as any) || 'Réinitialisé chaque mois'
                  : t('profile.resetDaily')
              }
            />
            <MetricCard
              label={user.plan !== 'free' ? 'Validité abonnement' : t('profile.status')}
              value={
                user.plan !== 'free' && user.subscriptionExpiresAt ? (
                  <span
                    style={{
                      color: subStatus.color,
                      fontSize: subStatus.level === 'expired' ? 22 : 28
                    }}
                  >
                    {subStatus.level === 'expired' ? 'Expiré' : subStatus.dateLabel}
                  </span>
                ) : user.active ? (
                  <span
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                  >
                    <Check size={24} className="text-emerald-500" strokeWidth={3} />
                    <span>{t('profile.active')}</span>
                  </span>
                ) : (
                  <span
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                  >
                    <X size={24} className="text-red-500" strokeWidth={3} />
                    <span>{t('profile.inactive')}</span>
                  </span>
                )
              }
              hint={
                user.plan !== 'free' && user.subscriptionExpiresAt
                  ? subStatus.level === 'expired'
                    ? 'Abonnement inactif'
                    : `Expire à minuit (${subStatus.label})`
                  : undefined
              }
              hintColor={
                user.plan !== 'free' && user.subscriptionExpiresAt ? subStatus.color : undefined
              }
            >
              {user.plan !== 'free' && user.subscriptionExpiresAt ? (
                <div style={{ marginTop: 10 }}>
                  <div
                    style={{
                      height: 5,
                      width: '100%',
                      background: 'var(--secondary, #1e2a3b)',
                      borderRadius: 10,
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${subStatus.percent}%`,
                        background: subStatus.color,
                        borderRadius: 10,
                        transition: 'width 600ms ease'
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </MetricCard>
          </StatsGrid>

          {/* Barre d'utilisation */}
          <Panel>
            <div style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--muted-foreground, #94a3b8)',
                    textTransform: 'uppercase',
                    letterSpacing: '.04em'
                  }}
                >
                  {user.plan === 'free'
                    ? t('profile.monthlyQuotaLabel' as any) || 'Quota mensuel'
                    : t('profile.dailyQuotaLabel')}
                </span>
                <span style={{ fontSize: 12, color: usageColor, fontWeight: 600 }}>
                  {usagePercent}%
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  background: 'var(--secondary, #1e2a3b)',
                  borderRadius: 999,
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${usagePercent}%`,
                    background: usageColor,
                    borderRadius: 999,
                    transition: 'width 600ms ease'
                  }}
                />
              </div>
            </div>
          </Panel>
        </>
      ) : (
        /* Vue agent support : statut, validité d'abonnement synchronisée et quota illimité */
        <StatsGrid>
          <MetricCard
            label={t('profile.status')}
            value={
              user.active ? (
                <span
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                >
                  <Check size={24} className="text-emerald-500" strokeWidth={3} />
                  <span>{t('profile.active')}</span>
                </span>
              ) : (
                <span
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                >
                  <X size={24} className="text-red-500" strokeWidth={3} />
                  <span>{t('profile.inactive')}</span>
                </span>
              )
            }
          />
          <MetricCard
            label={user.plan !== 'free' ? 'Validité abonnement' : t('profile.status')}
            value={
              user.plan !== 'free' && user.subscriptionExpiresAt ? (
                <span
                  style={{
                    color: subStatus.color,
                    fontSize: subStatus.level === 'expired' ? 22 : 28
                  }}
                >
                  {subStatus.level === 'expired' ? 'Expiré' : subStatus.dateLabel}
                </span>
              ) : user.active ? (
                <span
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                >
                  <Check size={24} className="text-emerald-500" strokeWidth={3} />
                  <span>{t('profile.active')}</span>
                </span>
              ) : (
                <span
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 24 }}
                >
                  <X size={24} className="text-red-500" strokeWidth={3} />
                  <span>{t('profile.inactive')}</span>
                </span>
              )
            }
            hint={
              user.plan !== 'free' && user.subscriptionExpiresAt
                ? subStatus.level === 'expired'
                  ? 'Abonnement inactif'
                  : `Expire à minuit (${subStatus.label})`
                : undefined
            }
            hintColor={
              user.plan !== 'free' && user.subscriptionExpiresAt ? subStatus.color : undefined
            }
          >
            {user.plan !== 'free' && user.subscriptionExpiresAt ? (
              <div style={{ marginTop: 10 }}>
                <div
                  style={{
                    height: 5,
                    width: '100%',
                    background: 'var(--secondary, #1e2a3b)',
                    borderRadius: 10,
                    overflow: 'hidden'
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${subStatus.percent}%`,
                      background: subStatus.color,
                      borderRadius: 10,
                      transition: 'width 600ms ease'
                    }}
                  />
                </div>
              </div>
            ) : null}
          </MetricCard>
          <MetricCard
            label="Quota de recherche"
            value="Illimité"
            hint="Aucun quota appliqué"
            accent
          />
        </StatsGrid>
      )}
    </div>
  )
}
