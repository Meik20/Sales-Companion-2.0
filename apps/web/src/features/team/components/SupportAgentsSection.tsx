'use client'

import { useState } from 'react'
import { useSupportAgents, SupportAgent } from '../hooks/useSupportAgents'
import { SectionCard } from './SectionCard'
import { useTranslation } from '@/providers/I18nProvider'
import { Mail, CheckCircle2, XCircle, BarChart2 } from 'lucide-react'
import { Badge, InitialsAvatar } from '@/components/ui/index'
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
          <div className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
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
    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap bg-card hover:bg-secondary/35 transition-colors">
      <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
        <InitialsAvatar name={agent.name} email={agent.email} size="sm" variant="support" />
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold text-foreground flex items-center gap-1.5">
            <span>{agent.name}</span>
            <Badge
              variant="warning"
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '1px 6px'
              }}
            >
              SUPPORT
            </Badge>
          </div>
          <div className="text-[11.5px] text-muted-foreground flex items-center gap-1">
            <Mail size={10} className="opacity-70" />
            {agent.email}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          data-compact-btn="true"
          onClick={onShowActivity}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-card text-foreground hover:bg-secondary text-[11.5px] font-semibold cursor-pointer transition-colors"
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
