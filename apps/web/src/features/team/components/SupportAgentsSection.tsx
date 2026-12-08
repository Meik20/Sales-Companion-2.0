'use client'

import { useState } from 'react'
import { useSupportAgents, SupportAgent } from '../hooks/useSupportAgents'
import { SectionCard } from './SectionCard'
import { useTranslation } from '@/providers/I18nProvider'
import { Mail, CheckCircle2, XCircle, BarChart2 } from 'lucide-react'
import { Badge } from '@/components/ui/index'
import { EmptyState, LoadingState } from '@/components/feedback'
import { SupportAgentActivityModal } from './SupportAgentActivityModal'

export function SupportAgentsSection() {
  const { data: agents, isLoading, isError } = useSupportAgents()
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'
  const [selectedAgentForActivity, setSelectedAgentForActivity] = useState<SupportAgent | null>(
    null
  )

  if (isLoading) {
    return (
      <SectionCard title={isEn ? 'Support Agents' : 'Agents Support'}>
        <LoadingState />
      </SectionCard>
    )
  }

  if (isError) {
    return (
      <SectionCard
        title={isEn ? 'Support Agents' : 'Agents Support'}
        subtitle={isEn ? 'Error' : 'Erreur'}
      >
        <div style={{ textAlign: 'center', color: '#f87171', padding: 20 }}>
          {t('support.errorLoad')}
        </div>
      </SectionCard>
    )
  }

  const activeAgents = agents?.filter((a) => a.active) || []

  return (
    <>
      <SectionCard
        title={isEn ? 'Support Agents' : 'Agents Support'}
        subtitle={
          isEn
            ? `${activeAgents.length} active agent(s)`
            : `${activeAgents.length} agent(s) actif(s)`
        }
      >
        {activeAgents.length === 0 ? (
          <EmptyState
            illustration="/illustrations/empty-states/no-support-agent.png"
            title={isEn ? 'No support agents' : 'Aucun agent de support'}
            description={
              isEn
                ? 'No active support agents in your team.'
                : 'Aucun agent de support actif dans votre équipe.'
            }
            illustrationSize="sm"
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            {activeAgents.map((agent) => (
              <AgentCard
                key={agent.uid}
                agent={agent}
                onShowActivity={() => setSelectedAgentForActivity(agent)}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {selectedAgentForActivity && (
        <SupportAgentActivityModal
          agent={selectedAgentForActivity}
          onClose={() => setSelectedAgentForActivity(null)}
        />
      )}
    </>
  )
}

function AgentCard({ agent, onShowActivity }: { agent: SupportAgent; onShowActivity: () => void }) {
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'

  return (
    <div
      style={{
        background: 'var(--secondary, #1e2a3b)',
        border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
        borderRadius: 10,
        padding: '10px 14px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        transition: 'border-color 150ms ease',
        flexWrap: 'wrap'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 180 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            background: 'rgba(235,133,18,0.1)',
            color: '#eb8512',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            fontWeight: 800,
            flexShrink: 0,
            border: '1px solid rgba(235,133,18,0.2)'
          }}
        >
          {agent.name[0]?.toUpperCase() || 'A'}
        </div>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--foreground, #f1f5f9)',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            {agent.name}
            <Badge
              variant="default"
              style={{
                background: 'rgba(235,133,18,0.1)',
                color: '#eb8512',
                border: '1px solid rgba(235,133,18,0.2)',
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px'
              }}
            >
              SUPPORT
            </Badge>
          </div>
          <div
            style={{
              fontSize: 11.5,
              color: 'var(--muted-foreground, #94a3b8)',
              display: 'flex',
              alignItems: 'center',
              gap: 4
            }}
          >
            <Mail size={10} style={{ opacity: 0.6 }} />
            {agent.email}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button
          type="button"
          onClick={onShowActivity}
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
            cursor: 'pointer'
          }}
        >
          <BarChart2 size={12} />
          {isEn ? 'Activity' : 'Activité'}
        </button>

        <Badge
          variant={agent.active ? 'success' : 'default'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '3px 8px',
            fontSize: 9.5,
            fontWeight: 700
          }}
        >
          {agent.active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
          {agent.active ? t('team.active').toUpperCase() : t('team.inactive').toUpperCase()}
        </Badge>
      </div>
    </div>
  )
}
