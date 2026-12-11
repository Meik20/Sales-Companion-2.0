'use client'

import { useQuery } from '@tanstack/react-query'
import { useCurrentUser } from '@/hooks/useCurrentUser'

export type MemberDeal = {
  id: string
  companyName: string
  status: string
  amount: number
  companyCity?: string
  companySector?: string
  companyPhone?: string
  nextFollowUp?: string | null
  createdAt?: string | null
}

export type MemberStat = {
  uid: string
  name: string
  accessId?: string
  prospection: number
  negociation: number
  conclue: number
  prospectionLines?: number
  negociationLines?: number
  concludedLines?: number
  total: number
  conversionRate: number // % items "conclue"
  revenue: number // Chiffre d'affaires conclu en FCFA
  pipelineValue: number // Valeur en cours de négo/prospection
  overdueFollowUps: number // Relances en retard
  targetVolume?: number | null
  targetValue?: number | null
  volumeAttainmentRate?: number | null
  valueAttainmentRate?: number | null
  deals: MemberDeal[]
}

export type SupportAgentStat = {
  uid: string
  name: string
  email?: string
  callsCount: number
  ticketsCount: number
  resolvedTicketsCount: number
  openTicketsCount: number
  resolutionRate: number
}

export type ReportingTargets = {
  targetVolume: number | null
  targetValue: number | null
  volumeRealized: number
  valueRealized: number
  volumeAttainmentRate: number | null
  valueAttainmentRate: number | null
}

export type ReportingData = {
  totalItems: number
  totalProspection: number
  totalNegociation: number
  totalConcludedLines?: number
  totalConclue: number
  overallConversionRate: number
  totalRevenue: number
  pipelineValue: number
  totalOverdueFollowUps: number
  topPerformer: string | null
  targets?: ReportingTargets
  monthlyCycle?: {
    currentPeriod: { key: string; labelFr: string; labelEn: string; isGracePeriod: boolean; isClosed: boolean }
    prevPeriod: { key: string; labelFr: string; labelEn: string; isGracePeriod: boolean; isClosed: boolean }
    isWithinJ3GracePeriod: boolean
    defaultPeriodKey: string
    availablePeriods: Array<{ key: string; labelFr: string; labelEn: string; isGracePeriod: boolean; isClosed: boolean }>
  }
  memberStats: MemberStat[]
  // Monthly totals (last 6 months)
  monthlyTrend: { month: string; conclue: number; total: number }[]
  supportStats?: {
    callsCount: number
    ticketsCount: number
    resolvedTicketsCount: number
    openTicketsCount: number
    agentsBreakdown?: SupportAgentStat[]
    recentCalls: Array<{
      id: string
      agentUid: string
      agentName: string
      agentAccessId: string | null
      clientId: string
      clientName: string
      clientPhone: string
      status: string
      notes: string
      createdAt: string
    }>
    recentTickets: Array<{
      id: string
      clientId: string
      clientName: string
      subject: string
      description: string
      priority: 'low' | 'medium' | 'high' | 'urgent'
      status: 'open' | 'in_progress' | 'resolved' | 'closed'
      agentUid: string
      agentName: string
      createdAt: string
      updatedAt: string
    }>
  }
}

export function useReportingData(period?: string) {
  const { user } = useCurrentUser()

  return useQuery<ReportingData>({
    queryKey: ['reporting', user?.uid, period],
    queryFn: async () => {
      const token = await user?.getIdToken()
      const url = period ? `/api/reporting?period=${encodeURIComponent(period)}` : '/api/reporting'
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token || ''}` }
      })
      if (!res.ok) throw new Error('Impossible de charger les données de reporting')
      return res.json()
    },
    enabled: !!user?.uid && user?.role === 'manager',
    staleTime: 60 * 1000 // 1 min cache
  })
}
