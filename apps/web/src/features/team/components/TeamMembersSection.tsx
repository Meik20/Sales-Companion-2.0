'use client'

import { useTeamMembers, TeamMember } from '../hooks/useTeamMembers'
import { SectionCard } from './SectionCard'
import { useTranslation } from '@/providers/I18nProvider'
import {
  Mail,
  CheckCircle2,
  XCircle,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Zap,
  BarChart2
} from 'lucide-react'
import { Badge } from '@/components/ui/index'
import { EmptyState, LoadingState } from '@/components/feedback'

export function TeamMembersSection() {
  const { data: members, isLoading, isError } = useTeamMembers()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  if (isLoading) {
    return (
      <SectionCard title={t('team.teamMembers')} subtitle={`${0} ${t('team.activeMembersCount')}`}>
        <LoadingState />
      </SectionCard>
    )
  }

  if (isError) {
    return (
      <SectionCard title={t('team.teamMembers')} subtitle={isEn ? 'Error' : 'Erreur'}>
        <div style={{ textAlign: 'center', color: '#f87171', padding: 20 }}>
          {t('support.errorLoad')}
        </div>
      </SectionCard>
    )
  }

  const activeMembers = members?.filter((m) => m.active) || []
  const totalUsed = activeMembers.reduce((acc, m) => acc + m.dailyUsed, 0)
  const totalLimit = activeMembers.reduce((acc, m) => acc + m.dailyLimit, 0)
  const teamUsagePercent = totalLimit > 0 ? Math.round((totalUsed / totalLimit) * 100) : 0

  return (
    <SectionCard
      title={t('team.teamMembers')}
      subtitle={`${activeMembers.length} ${t('team.activeMembersCount')}`}
      actions={
        activeMembers.length > 0 ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/70 px-2.5 py-1 text-[11px]">
            <span className="text-muted-foreground font-medium">
              {isEn ? 'Today:' : "Aujourd'hui :"}
            </span>
            <span className="font-bold text-foreground">
              {totalUsed}/{totalLimit}
            </span>
            <span
              className="inline-flex items-center gap-1 font-bold"
              style={{
                color:
                  teamUsagePercent > 80 ? '#f87171' : teamUsagePercent > 50 ? '#fbbf24' : '#34d399'
              }}
            >
              {teamUsagePercent > 80 ? (
                <TrendingUp size={12} />
              ) : teamUsagePercent > 50 ? (
                <Minus size={12} />
              ) : (
                <TrendingDown size={12} />
              )}
              {teamUsagePercent}%
            </span>
          </div>
        ) : undefined
      }
    >
      {activeMembers.length === 0 ? (
        <EmptyState
          illustration="/illustrations/empty-states/empty-team.png"
          title={t('team.emptyTeam' as any) || 'Équipe vide'}
          description={
            t('team.noMemberAssigned') ||
            'Invitez des commerciaux pour collaborer et suivre les performances.'
          }
          illustrationSize="sm"
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          {activeMembers.map((member) => (
            <MemberCard key={member.uid} member={member} />
          ))}
        </div>
      )}
    </SectionCard>
  )
}

function MemberCard({ member }: { member: TeamMember }) {
  const usagePercent =
    member.dailyLimit > 0 ? Math.round((member.dailyUsed / member.dailyLimit) * 100) : 0
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  const quotaColor = usagePercent > 80 ? '#f87171' : usagePercent > 50 ? '#fbbf24' : '#818cf8'

  const avatarBg =
    usagePercent > 80
      ? 'rgba(248,113,113,0.12)'
      : usagePercent > 50
        ? 'rgba(251,191,36,0.12)'
        : 'rgba(99,102,241,0.12)'

  const avatarColor = usagePercent > 80 ? '#f87171' : usagePercent > 50 ? '#fbbf24' : '#818cf8'

  return (
    <div
      style={{
        background: 'var(--secondary, #1e2a3b)',
        border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
        borderRadius: 10,
        padding: '10px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        transition: 'border-color 150ms ease'
      }}
    >
      {/* Ligne principale compacte */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          justifyContent: 'space-between',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 180 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: avatarBg,
              color: avatarColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              fontWeight: 800,
              flexShrink: 0,
              border: `1px solid ${avatarColor}33`
            }}
          >
            {member.name[0]?.toUpperCase()}
          </div>

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 700,
                color: 'var(--foreground, #f1f5f9)'
              }}
            >
              {member.name}
            </div>
            <a
              href={`mailto:${member.email}`}
              style={{
                fontSize: 11.5,
                color: 'var(--muted-foreground, #94a3b8)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <Mail size={10} style={{ opacity: 0.7 }} />
              {member.email}
            </a>
          </div>
        </div>

        {/* Quota compact + Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-card/70 px-2.5 py-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t('team.dailyQuota')}
            </span>
            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-border">
              <div
                style={{
                  width: `${Math.min(usagePercent, 100)}%`,
                  height: '100%',
                  background: quotaColor,
                  borderRadius: 9999,
                  transition: 'width 400ms ease-out'
                }}
              />
            </div>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: quotaColor }}>
              {member.dailyUsed}/{member.dailyLimit}
            </span>
            {usagePercent >= 100 && (
              <span title={isEn ? 'Daily quota exhausted' : 'Quota journalier épuisé'}>
                <AlertTriangle size={12} className="text-red-400" />
              </span>
            )}
            {usagePercent >= 80 && usagePercent < 100 && (
              <span title={isEn ? 'Near limit' : 'Proche de la limite'}>
                <Zap size={12} className="text-amber-400" />
              </span>
            )}
          </div>

          <a
            href="/reporting"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 7,
              border: '1px solid var(--border, rgba(255,255,255,0.15))',
              background: 'rgba(255,255,255,0.04)',
              color: 'var(--foreground, #f1f5f9)',
              fontSize: 11.5,
              fontWeight: 600,
              textDecoration: 'none',
              cursor: 'pointer'
            }}
            title={isEn ? 'View sales performance' : 'Voir les performances commerciales'}
          >
            <BarChart2 size={12} />
            {isEn ? 'Activity' : 'Activité'}
          </a>

          <Badge
            variant={member.active ? 'success' : 'default'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              fontSize: 9.5,
              fontWeight: 700
            }}
          >
            {member.active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
            {member.active ? t('team.active').toUpperCase() : t('team.inactive').toUpperCase()}
          </Badge>
        </div>
      </div>
    </div>
  )
}
