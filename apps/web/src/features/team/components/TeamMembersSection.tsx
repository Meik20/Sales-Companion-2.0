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
import { Badge, InitialsAvatar } from '@/components/ui/index'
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
                  teamUsagePercent > 80
                    ? 'var(--pipeline-alert-color)'
                    : teamUsagePercent > 50
                      ? 'var(--pipeline-warning-color)'
                      : 'var(--pipeline-concluded-color)'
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
        <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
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

  const quotaColor =
    usagePercent > 80
      ? 'var(--pipeline-alert-color)'
      : usagePercent > 50
        ? 'var(--pipeline-warning-color)'
        : 'var(--primary)'

  return (
    <div className="px-3.5 py-2.5 flex items-center gap-3 justify-between flex-wrap bg-card hover:bg-secondary/35 transition-colors">
      <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
        <InitialsAvatar name={member.name} email={member.email} size="sm" />

        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-foreground truncate">{member.name}</div>
          <a
            href={`mailto:${member.email}`}
            className="text-[11.5px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 no-underline"
          >
            <Mail size={10} className="opacity-70" />
            {member.email}
          </a>
        </div>
      </div>

      {/* Quota compact + Actions */}
      <div className="flex items-center gap-2.5 flex-wrap shrink-0">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-1">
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
          <span className="text-[11.5px] font-bold tabular-nums" style={{ color: quotaColor }}>
            {member.dailyUsed}/{member.dailyLimit}
          </span>
          {usagePercent >= 100 && (
            <span title={isEn ? 'Daily quota exhausted' : 'Quota journalier épuisé'}>
              <AlertTriangle size={12} style={{ color: 'var(--pipeline-alert-color)' }} />
            </span>
          )}
          {usagePercent >= 80 && usagePercent < 100 && (
            <span title={isEn ? 'Near limit' : 'Proche de la limite'}>
              <Zap size={12} style={{ color: 'var(--pipeline-warning-color)' }} />
            </span>
          )}
        </div>

        <a
          href="/reporting"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-card text-foreground hover:bg-secondary text-[11.5px] font-semibold no-underline transition-colors"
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
  )
}
