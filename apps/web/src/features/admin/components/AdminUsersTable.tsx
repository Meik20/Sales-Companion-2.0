import { useState } from 'react'
import { Badge } from '@/components/ui/index'
import { Button } from '@/components/ui/Button'
import type { UserDoc, UserPlan } from '@sales-companion/shared'
import { PLAN_LIMITS } from '@sales-companion/shared'
import { useTranslation } from '@/providers/I18nProvider'
import { useToast } from '@/hooks/useToast'
import { ContactUserModal } from './ContactUserModal'
import { getSubscriptionStatus } from '@/lib/subscriptionStatus'
import { getRoleDisplayLabel } from '@/lib/role-labels'
import {
  User,
  Shield,
  Zap,
  BarChart3,
  Trash2,
  Settings,
  RefreshCw,
  MapPin,
  Activity,
  Calendar,
  Clock,
  MessageSquare,
  Timer,
  Link2
} from 'lucide-react'

type UserWithId = UserDoc & {
  id?: string
  company?: string | null
  sector?: string | null
  region?: string | null
  phone?: string | null
  createdAt?: string | null
  lastLoginAt?: string | null
  managerId?: string | null
  subscriptionExpiresAt?: string | null
  orgRole?: string | null
  customRoleLabel?: string | null
  seniorManagerUid?: string | null
}

type Props = {
  users: UserWithId[]
  onDelete: (uid: string) => void
  onUpdate?: (uid: string, data: Record<string, unknown>) => void
}

const roleBadge: Record<string, 'success' | 'gold' | 'info' | 'default'> = {
  admin: 'gold',
  senior_manager: 'gold',
  manager: 'success',
  member: 'info',
  independent: 'default',
  support_agent: 'info'
}

const planBadge: Record<string, 'default' | 'info' | 'success' | 'gold'> = {
  free: 'default',
  starter: 'info',
  pro: 'success',
  enterprise: 'gold'
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'N/D'
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    })
  } catch {
    return 'N/D'
  }
}

export function AdminUsersTable({ users, onDelete, onUpdate }: Props) {
  const { t } = useTranslation()
  const [contactTarget, setContactTarget] = useState<UserWithId | null>(null)
  const { pushToast } = useToast()

  if (!users.length) {
    return (
      <p
        style={{
          color: 'var(--muted-foreground, #94a3b8)',
          textAlign: 'center',
          padding: '32px 0'
        }}
      >
        {t('admin.noUserMatch')}
      </p>
    )
  }

  const headers = [
    { label: t('admin.user') || 'Utilisateur', icon: <User size={12} /> },
    { label: t('admin.role'), icon: <Shield size={12} /> },
    { label: t('admin.plan'), icon: <Zap size={12} /> },
    { label: t('admin.quota'), icon: <BarChart3 size={12} /> },
    { label: t('admin.status'), icon: <Activity size={12} /> },
    { label: 'Validité', icon: <Timer size={12} /> },
    {
      label: `${t('field.region') || 'Région'} / ${t('field.sector') || 'Secteur'}`,
      icon: <MapPin size={12} />
    },
    { label: t('admin.created'), icon: <Calendar size={12} /> },
    { label: t('admin.lastLogin') || 'Dernière co.', icon: <Clock size={12} /> },
    { label: t('admin.actions'), icon: <Settings size={12} /> }
  ]

  return (
    <div style={{ overflowX: 'auto' }}>
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 12.5
        }}
      >
        <thead>
          <tr style={{ background: 'var(--secondary)' }}>
            {headers.map((h) => (
              <th
                key={h.label}
                style={{
                  padding: '10px 12px',
                  textAlign: 'left',
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: 'var(--muted-foreground, #94a3b8)',
                  letterSpacing: '.06em',
                  textTransform: 'uppercase',
                  borderBottom: `2px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                  whiteSpace: 'nowrap'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {h.icon}
                  {h.label}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr
              key={user.uid}
              style={{
                borderBottom: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                transition: 'background 150ms ease'
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--secondary)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              {/* Nom & Email */}
              <td style={{ padding: '16px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                      color: 'var(--primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 15,
                      fontWeight: 800,
                      flexShrink: 0,
                      border: '1px solid color-mix(in srgb, var(--primary) 25%, transparent)'
                    }}
                  >
                    {(user.name ?? user.email ?? '?')[0]?.toUpperCase()}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span
                      style={{
                        fontWeight: 700,
                        color: 'var(--foreground, #f1f5f9)',
                        fontSize: 13,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      {user.name || 'N/D'}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        color: 'var(--muted-foreground, #94a3b8)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      {user.email || 'N/D'}
                    </span>
                  </div>
                </div>
              </td>
              {/* Rôle */}
              <td style={{ padding: '16px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {(() => {
                    const isSenior =
                      (user.role as string) === 'senior_manager' ||
                      (user.role === 'manager' && user.orgRole === 'senior_manager')
                    const isTeamManager =
                      user.role === 'manager' && user.orgRole === 'team_manager'
                    const isExecutive =
                      user.role === 'manager' && user.orgRole === 'executive'
                    const displayRole =
                      isSenior || isTeamManager || isExecutive || user.role === 'manager'
                        ? getRoleDisplayLabel({
                            role: isSenior ? 'manager' : user.role,
                            orgRole: isSenior ? 'senior_manager' : user.orgRole,
                            lang: 'fr',
                            customRoleLabel: user.customRoleLabel
                          })
                        : user.role
                    return (
                      <Badge
                        variant={
                          isSenior
                            ? 'gold'
                            : isTeamManager
                              ? 'success'
                              : isExecutive
                                ? 'info'
                                : (roleBadge[user.role] ?? 'default')
                        }
                        style={{
                          fontSize: 10,
                          padding: '2px 8px',
                          ...(isSenior
                            ? {
                                background: 'color-mix(in srgb, var(--primary) 14%, transparent)',
                                color: 'var(--primary)',
                                border: '1px solid color-mix(in srgb, var(--primary) 30%, transparent)'
                              }
                            : isTeamManager
                              ? {
                                  background: 'rgba(16, 185, 129, 0.15)',
                                  color: '#34d399',
                                  border: '1px solid rgba(16, 185, 129, 0.3)'
                                }
                              : isExecutive
                                ? {
                                    background: 'rgba(59, 130, 246, 0.15)',
                                    color: '#60a5fa',
                                    border: '1px solid rgba(59, 130, 246, 0.3)'
                                  }
                                : {})
                        }}
                      >
                        {displayRole}
                      </Badge>
                    )
                  })()}
                </div>
              </td>
              {/* Plan */}
              <td style={{ padding: '11px 12px' }}>
                {(() => {
                  const isManagedOrgSubordinate =
                    user.role === 'manager' &&
                    (user.orgRole === 'team_manager' ||
                      user.orgRole === 'executive' ||
                      (user as any).isPrimarySeniorManager === false ||
                      Boolean((user as any).invitedByUid) ||
                      Boolean(user.seniorManagerUid))
                  const isInheritedAccount =
                    user.role === 'member' ||
                    user.role === 'support_agent' ||
                    isManagedOrgSubordinate ||
                    Boolean(user.managerId)
                  if (isInheritedAccount) {
                    const tooltipText = isManagedOrgSubordinate
                      ? 'Plan synchronisé et hérité du SM1'
                      : 'Plan synchronisé et géré par le compte Manager'
                    return (
                      <div
                        title={tooltipText}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Badge
                          variant={planBadge[user.plan] ?? 'default'}
                          style={{ textTransform: 'uppercase' }}
                        >
                          {user.plan}
                        </Badge>
                        <Link2 size={12} style={{ color: 'var(--muted-foreground, #64748b)' }} />
                      </div>
                    )
                  }

                  return onUpdate ? (
                    <select
                      value={user.plan}
                      onChange={(e) => {
                        const newPlan = e.target.value as UserPlan
                        onUpdate(user.uid, {
                          plan: newPlan,
                          dailyLimit: PLAN_LIMITS[newPlan] ?? 10
                        })
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                        background: 'var(--card)',
                        color: 'var(--foreground, #f1f5f9)',
                        fontSize: 11,
                        fontWeight: 600,
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        outline: 'none'
                      }}
                    >
                      <option value="free">FREE</option>
                      <option value="starter">STARTER</option>
                      <option value="pro">PRO</option>
                      <option value="enterprise">ENTERPRISE</option>
                    </select>
                  ) : (
                    <Badge variant={planBadge[user.plan] ?? 'default'}>{user.plan}</Badge>
                  )
                })()}
              </td>
              {/* Quota */}
              <td style={{ padding: '16px 12px', minWidth: 140 }}>
                {(() => {
                  const isManagedOrgSubordinate =
                    user.role === 'manager' &&
                    (user.orgRole === 'team_manager' ||
                      user.orgRole === 'executive' ||
                      (user as any).isPrimarySeniorManager === false ||
                      Boolean((user as any).invitedByUid) ||
                      Boolean(user.seniorManagerUid))
                  const isInheritedAccount =
                    user.role === 'member' ||
                    user.role === 'support_agent' ||
                    isManagedOrgSubordinate ||
                    Boolean(user.managerId)
                  if (user.role === 'support_agent') {
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#10b981' }}>
                          Illimité
                        </span>
                        <span style={{ fontSize: 10, color: 'var(--muted-foreground, #64748b)' }}>
                          (Support)
                        </span>
                      </div>
                    )
                  }

                  return (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 6
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 800,
                            color: 'var(--foreground, #f1f5f9)'
                          }}
                        >
                          {user.dailyUsed}
                          <span
                            style={{
                              color: 'var(--muted-foreground, #64748b)',
                              fontWeight: 400,
                              marginLeft: 2,
                              fontSize: 11
                            }}
                          >
                            /
                          </span>
                        </span>
                        {onUpdate && !isInheritedAccount ? (
                          <input
                            type="number"
                            value={user.dailyLimit}
                            onChange={(e) =>
                              onUpdate(user.uid, { dailyLimit: parseInt(e.target.value) || 0 })
                            }
                            style={{
                              width: 50,
                              padding: '2px 4px',
                              fontSize: 11,
                              background: 'var(--card)',
                              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                              borderRadius: 4,
                              color: 'var(--foreground, #f1f5f9)',
                              fontWeight: 700,
                              textAlign: 'right',
                              outline: 'none'
                            }}
                          />
                        ) : (
                          <span
                            title={
                              isManagedOrgSubordinate
                                ? 'Quota synchronisé depuis le compte SM1'
                                : isInheritedAccount
                                  ? 'Quota synchronisé depuis le compte Manager'
                                  : undefined
                            }
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: 'var(--muted-foreground, #94a3b8)'
                            }}
                          >
                            {user.dailyLimit}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          height: 6,
                          width: '100%',
                          background: 'var(--card)',
                          borderRadius: 10,
                          overflow: 'hidden',
                          border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${Math.min(100, user.dailyLimit > 0 ? (user.dailyUsed / user.dailyLimit) * 100 : 0)}%`,
                            background:
                              user.dailyUsed / (user.dailyLimit || 1) > 0.8 ? '#f87171' : 'var(--primary)',
                            borderRadius: 10,
                            transition: 'width 500ms ease-out'
                          }}
                        />
                      </div>
                    </>
                  )
                })()}
              </td>
              {/* Statut */}
              <td style={{ padding: '11px 12px' }}>
                <Badge variant={user.active ? 'success' : 'danger'}>
                  {user.active ? t('team.active') : t('team.inactive')}
                </Badge>
              </td>
              {/* Validité abonnement */}
              <td style={{ padding: '11px 12px', minWidth: 130 }}>
                {(() => {
                  const sub = getSubscriptionStatus(user.subscriptionExpiresAt, user.plan)
                  if (sub.level === 'none') {
                    return (
                      <span style={{ color: 'var(--muted-foreground, #94a3b8)', fontSize: 12 }}>
                        –
                      </span>
                    )
                  }
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {/* Badge statut */}
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 8px',
                          borderRadius: 20,
                          fontSize: 10.5,
                          fontWeight: 700,
                          background: sub.bgColor,
                          color: sub.color,
                          border: `1px solid ${sub.borderColor}`,
                          whiteSpace: 'nowrap',
                          width: 'fit-content'
                        }}
                      >
                        <Timer size={9} />
                        {sub.level === 'expired' ? 'EXPIRÉ' : sub.shortLabel}
                      </div>
                      {/* Date d'expiration */}
                      {sub.level !== 'expired' && (
                        <span style={{ fontSize: 10, color: 'var(--muted-foreground, #64748b)' }}>
                          {sub.dateLabel}
                        </span>
                      )}
                      {/* Barre de progression */}
                      <div
                        style={{
                          height: 4,
                          width: '100%',
                          background: 'var(--card)',
                          borderRadius: 10,
                          overflow: 'hidden',
                          border: '1px solid var(--border, rgba(255,255,255,0.1))'
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${sub.percent}%`,
                            background: sub.color,
                            borderRadius: 10,
                            transition: 'width 500ms ease-out'
                          }}
                        />
                      </div>
                    </div>
                  )
                })()}
              </td>
              {/* Région / Secteur */}
              <td
                style={{
                  padding: '11px 12px',
                  color: 'var(--muted-foreground, #94a3b8)',
                  fontSize: 12
                }}
              >
                <div>{user.region ?? 'N/D'}</div>
                <div
                  style={{ fontSize: 11, color: 'var(--muted-foreground, #64748b)', marginTop: 2 }}
                >
                  {user.sector ?? ''}
                </div>
              </td>
              {/* Créé le */}
              <td
                style={{
                  padding: '11px 12px',
                  color: 'var(--muted-foreground, #94a3b8)',
                  whiteSpace: 'nowrap',
                  fontSize: 12
                }}
              >
                {formatDate(user.createdAt)}
              </td>
              {/* Dernière connexion */}
              <td
                style={{
                  padding: '11px 12px',
                  color: 'var(--muted-foreground, #94a3b8)',
                  whiteSpace: 'nowrap',
                  fontSize: 12
                }}
              >
                {formatDate(user.lastLoginAt)}
              </td>
              {/* Actions */}
              <td style={{ padding: '16px 12px' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setContactTarget(user)}
                    style={{
                      padding: '6px',
                      minWidth: 32,
                      height: 32,
                      borderRadius: 8,
                      color: '#10b981',
                      background: 'rgba(16, 185, 129, 0.12)',
                      border: '1px solid rgba(16, 185, 129, 0.25)'
                    }}
                    title={t('support.contactUser') || "Contacter l'utilisateur via le support"}
                  >
                    <MessageSquare size={14} />
                  </Button>
                  {onUpdate && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onUpdate(user.uid, { active: !user.active })}
                      style={{
                        padding: '6px',
                        minWidth: 32,
                        height: 32,
                        borderRadius: 8,
                        color: user.active ? '#f87171' : '#2563eb'
                      }}
                      title={
                        user.active
                          ? t('team.deactivate') || 'Désactiver'
                          : t('team.activate') || 'Activer'
                      }
                    >
                      <RefreshCw size={14} />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => onDelete(user.uid)}
                    style={{ padding: '6px', minWidth: 32, height: 32, borderRadius: 8 }}
                    title={t('team.remove') || 'Supprimer'}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ContactUserModal
        isOpen={!!contactTarget}
        user={contactTarget}
        onClose={() => setContactTarget(null)}
        onSuccess={(_, userName) => {
          pushToast({
            type: 'success',
            title: 'Message envoyé !',
            description: `Le ticket de support avec ${userName} a été ouvert avec succès.`
          })
        }}
      />
    </div>
  )
}
