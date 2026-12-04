'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { routes } from '@/constants/routes'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'
import { LoadingState, EmptyState } from '@/components/feedback/index'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useReportingData } from '@/features/reporting/hooks/useReportingData'
import { ReportingDashboard } from '@/features/reporting/components/ReportingDashboard'
import { BarChart2, RefreshCw, ShieldAlert, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useTranslation } from '@/providers/I18nProvider'

export default function ReportingPage() {
  const { user } = useCurrentUser()
  const router = useRouter()
  const { t, lang } = useTranslation()
  const isSeniorManager = user?.role === 'manager' && user?.orgRole === 'senior_manager'
  const isExecutive = user?.role === 'manager' && user?.orgRole === 'executive'

  // Rediriger le Senior Manager vers le Dashboard Organisation consolidé (/dashboard)
  // Rediriger l'Executive vers le Pipeline consolidé (/pipeline)
  useEffect(() => {
    if (isSeniorManager) {
      router.replace(routes.dashboard)
    } else if (isExecutive) {
      router.replace(routes.pipeline)
    }
  }, [isSeniorManager, isExecutive, router])

  const [selectedPeriod, setSelectedPeriod] = useState<string>('')
  const { data, isLoading, isError, refetch, isFetching } = useReportingData(selectedPeriod || undefined)

  if (isSeniorManager || isExecutive) {
    return (
      <AppShell>
        <LoadingState variant="cards" />
      </AppShell>
    )
  }

  if (user?.role !== 'manager') {
    return (
      <AppShell>
        <EmptyState
          illustration="/illustrations/empty-states/no-access.png"
          illustrationSize="md"
          title={t('reporting.accessReserved')}
          description={t('reporting.accessReservedDesc')}
        />
      </AppShell>
    )
  }

  return (
    <AppShell>
      <PageHeader
        title={t('reporting.title')}
        subtitle={t('reporting.subtitle')}
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw
              size={14}
              style={{ animation: isFetching ? 'spin 1s linear infinite' : 'none' }}
            />
            {t('reporting.refresh')}
          </Button>
        }
      />

      {/* Last updated info */}
      {data && (
        <div
          style={{
            fontSize: 11,
            color: 'var(--muted-foreground, #64748b)',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <BarChart2 size={12} />
          {t('reporting.realTimeInfo', { count: data.totalItems })}
        </div>
      )}

      {isLoading && <LoadingState variant="cards" />}

      {isError && (
        <div className="mx-auto my-8 max-w-xl rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20">
            <ShieldAlert size={28} />
          </div>
          <h3 className="mb-2 text-lg font-bold text-foreground">
            {user?.plan === 'free'
              ? lang === 'en'
                ? 'Dashboard access reserved for paid plans'
                : 'Accès au tableau de bord réservé aux forfaits payants'
              : lang === 'en'
                ? 'Synchronizing data'
                : 'Synchronisation des données en cours'}
          </h3>
          <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
            {user?.orgRole === 'team_manager'
              ? (lang === 'en'
                ? "As a Supervisor, your access is linked to your organization's plan. If your Coordinator has activated the Enterprise plan, synchronization is automatic. Click Retry or return to your sales pipeline."
                : "En tant que Superviseur, votre accès est rattaché au plan de votre organisation. Si votre Coordinateur a activé le forfait Enterprise, la synchronisation est automatique. Cliquez sur Réessayer ou retournez à votre pipeline commercial.")
              : user?.plan === 'free'
                ? (lang === 'en'
                  ? "Performance tracking and team statistics require an active subscription (Pro or Enterprise). Activate your plan to unlock your dashboard."
                  : "Le suivi de performance et les statistiques d'équipe nécessitent un abonnement actif (Pro ou Enterprise). Activez votre plan pour débloquer votre tableau de bord.")
                : (lang === 'en'
                  ? "A temporary unavailability prevents loading statistics. Your data remains safe. You can try refreshing."
                  : "Une indisponibilité temporaire empêche de charger les statistiques. Vos données restent en sécurité. Vous pouvez réessayer l'actualisation.")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="flex items-center gap-2"
            >
              <RefreshCw
                size={14}
                className={isFetching ? 'animate-spin' : ''}
              />
              {lang === 'en' ? 'Retry refresh' : "Réessayer l'actualisation"}
            </Button>
            {user?.orgRole === 'team_manager' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(routes.pipeline)}
                className="flex items-center gap-2"
              >
                {lang === 'en' ? 'Back to my pipeline' : 'Retourner à mon pipeline'}
                <ArrowRight size={14} />
              </Button>
            ) : user?.plan === 'free' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(routes.upgrade)}
                className="flex items-center gap-2"
              >
                Voir les forfaits
                <ArrowRight size={14} />
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {!isLoading && !isError && !data && (
        <EmptyState
          illustration="/illustrations/empty-states/empty-pipeline.png"
          illustrationSize="md"
          title={t('reporting.noData')}
          description={t('reporting.noDataDesc')}
        />
      )}

      {data && (
        <ReportingDashboard
          data={data}
          selectedPeriod={selectedPeriod || data.monthlyCycle?.currentPeriod?.key}
          onSelectPeriod={setSelectedPeriod}
        />
      )}
    </AppShell>
  )
}
