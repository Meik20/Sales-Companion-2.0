import { AlertTriangle, Banknote, Calendar, Clock } from 'lucide-react'
import { formatCompactAmount } from '@/lib/formatters'
import { getOrgDateKey } from '@/lib/monthly-cycle'
import { getPipelineAging } from '@/lib/pipelineAging'

export type PipelineCardBadgeData = {
  key: 'urgency' | 'amount' | 'follow-up' | 'migration'
  label: string
  title: string
  tone: 'danger' | 'warning' | 'active' | 'success' | 'neutral'
}

type PipelineCardBadgeItem = {
  status?: string | null
  nextFollowUp?: string | null
  createdAt?: string | number | Date | null
  enteredAt?: string | number | Date | null
  assignedAt?: string | number | Date | null
  updatedAt?: string | number | Date | null
  amount?: number | null
  currency?: string | null
  pendingMigration?: boolean
}

function formatOrgShortDate(dateKey: string, lang: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
}

export function getPipelineCardBadgeData(
  item: PipelineCardBadgeItem,
  options: {
    lang: string
    currency?: string | null
    countryCode?: string | null
    now?: Date
  }
): PipelineCardBadgeData[] {
  const { lang, currency, countryCode, now = new Date() } = options
  const isEn = lang === 'en'
  const today = getOrgDateKey(countryCode, now)
  const due = item.nextFollowUp?.slice(0, 10)
  const isOverdue = Boolean(due && /^\d{4}-\d{2}-\d{2}$/.test(due) && due < today)
  const aging = getPipelineAging(
    item.createdAt || item.enteredAt,
    item.status,
    item.assignedAt,
    item.updatedAt,
    lang,
    countryCode,
    now
  )

  const urgency: PipelineCardBadgeData = isOverdue
    ? {
        key: 'urgency',
        label: isEn ? `Overdue · ${formatOrgShortDate(due!, lang)}` : `En retard · ${formatOrgShortDate(due!, lang)}`,
        title: isEn ? 'Follow-up date has passed' : 'La date de relance est dépassée',
        tone: 'danger'
      }
    : {
        key: 'urgency',
        label: aging.badgeText,
        title: aging.warningMessage || `${aging.enteredDateFormatted} · ${aging.relativeTimeFormatted}`,
        tone:
          aging.level === 'alert'
            ? 'danger'
            : aging.level === 'warning'
              ? 'warning'
              : aging.level === 'concluded'
                ? 'success'
                : 'active'
      }

  const badges: PipelineCardBadgeData[] = [urgency]
  if (item.pendingMigration) {
    badges.push({
      key: 'migration',
      label: isEn ? 'Pending migration J+3' : 'Migration J+3 en attente',
      title: isEn
        ? 'This deal was closed last month and will be automatically archived to the clients database on the 3rd of this month at 23:59.'
        : 'Cette affaire a été conclue le mois dernier et sera automatiquement archivée dans la base clients le 3 de ce mois à 23h59.',
      tone: 'warning'
    })
  } else if (item.amount != null && item.amount > 0) {
    const itemCurrency = item.currency || currency
    badges.push({
      key: 'amount',
      label: `${formatCompactAmount(item.amount, lang)}${itemCurrency ? ` ${itemCurrency}` : ''}`,
      title: `${new Intl.NumberFormat(isEn ? 'en-US' : 'fr-FR').format(item.amount)}${itemCurrency ? ` ${itemCurrency}` : ''}`,
      tone: 'success'
    })
  } else if (due && !isOverdue) {
    badges.push({
      key: 'follow-up',
      label: `${isEn ? 'Follow-up' : 'Relance'} · ${formatOrgShortDate(due, lang)}`,
      title: isEn ? `Next follow-up: ${due}` : `Prochaine relance : ${due}`,
      tone: 'neutral'
    })
  }

  return badges.slice(0, 2)
}

const toneClasses: Record<PipelineCardBadgeData['tone'], string> = {
  danger: 'border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300',
  warning: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
  active: 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-300',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
  neutral: 'border-border bg-secondary text-foreground'
}

export function PipelineCardBadges({
  item,
  lang,
  currency,
  countryCode
}: {
  item: PipelineCardBadgeItem
  lang: string
  currency?: string | null
  countryCode?: string | null
}) {
  const badges = getPipelineCardBadgeData(item, { lang, currency, countryCode })

  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={lang === 'en' ? 'Opportunity indicators' : 'Indicateurs de l’opportunité'}>
      {badges.map((badge) => {
        const Icon =
          badge.key === 'amount'
            ? Banknote
            : badge.tone === 'danger'
              ? AlertTriangle
              : badge.key === 'follow-up'
                ? Calendar
                : badge.key === 'migration'
                  ? Clock
                : Clock
        return (
          <span
            key={badge.key}
            title={badge.title}
            className={`inline-flex min-h-7 items-center gap-1.5 rounded-md border px-2 py-1 text-[13px] font-semibold leading-4 ${toneClasses[badge.tone]}`}
          >
            <Icon size={13} aria-hidden="true" />
            <span>{badge.label}</span>
          </span>
        )
      })}
    </div>
  )
}
