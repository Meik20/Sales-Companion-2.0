import { getOrgCalendarDayDifference, getOrgDateKey, getOrgTimezone } from './monthly-cycle'

/**
 * pipelineAging.ts
 * Utilitaire de suivi de vélocité commerciale et d'alerte de durée dans le pipeline.
 * Analyse le parcours de vente et alerte selon le temps passé dans chaque étape.
 */

export type PipelineStage = 'prospection' | 'negociation' | 'conclue'

export type AgingAlertLevel =
  | 'fresh' // 🟢 Récent / dans les temps
  | 'warning' // 🟡 Attention / délai qui s'allonge
  | 'alert' // 🔴 Alerte / stagnation critique
  | 'concluded' // 🔵/🟢 Vente conclue avec succès

export type PipelineAgingInfo = {
  daysInPipeline: number
  enteredDateFormatted: string
  relativeTimeFormatted: string
  level: AgingAlertLevel
  stage: PipelineStage
  badgeText: string
  color: string
  bgColor: string
  borderColor: string
  warningMessage?: string
  isConclue: boolean
}

type PipelineDate = string | number | Date | null | undefined | {
  seconds?: number
  _seconds?: number
  toDate?: () => Date
}

function toValidDate(value: PipelineDate): Date | null {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  if (typeof value.toDate === 'function') {
    const parsed = value.toDate()
    return parsed instanceof Date && !Number.isNaN(parsed.getTime()) ? parsed : null
  }
  const seconds = value.seconds ?? value._seconds
  if (typeof seconds === 'number') {
    const parsed = new Date(seconds * 1000)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

/**
 * Seuils en jours par étape du parcours de vente
 */
export const PIPELINE_STAGE_THRESHOLDS = {
  prospection: {
    warning: 7, // À partir de 8 jours: avertissement
    alert: 14 // Plus de 14 jours: alerte critique de stagnation
  },
  negociation: {
    warning: 14, // À partir de 15 jours: attention relance
    alert: 21 // Plus de 21 jours: risque d'abandon / closing critique
  }
} as const

/**
 * Normalise le statut vers les 3 grandes étapes canoniques
 */
export function normalizePipelineStatus(rawStatus?: string | null): PipelineStage {
  const s = String(rawStatus || '')
    .toLowerCase()
    .trim()
  if (['conclue', 'conclusion', 'closed', 'won'].includes(s)) return 'conclue'
  if (['negociation', 'negotiation', 'nego'].includes(s)) return 'negociation'
  return 'prospection'
}

/**
 * Calcule l'ancienneté d'un prospect dans le pipeline et son niveau d'alerte.
 * @param createdAt - Date ISO ou timestamp de création/entrée
 * @param rawStatus - Statut courant (prospection, négociation, conclue)
 * @param assignedAt - Date ISO éventuelle d'assignation
 * @param updatedAt - Date ISO éventuelle de dernière mise à jour
 * @param lang - Langue courante ('fr' | 'en')
 */
export function getPipelineAging(
  createdAt?: PipelineDate,
  rawStatus?: string | null,
  assignedAt?: PipelineDate,
  updatedAt?: PipelineDate,
  lang: string = 'fr',
  countryCode?: string | null,
  now: Date = new Date()
): PipelineAgingInfo {
  const isEn = lang?.startsWith('en')
  const stage = normalizePipelineStatus(rawStatus)
  const isConclue = stage === 'conclue'

  // Date de référence d'entrée : date d'assignation prioritaire si existante, sinon createdAt
  const refDate = toValidDate(assignedAt) ?? toValidDate(createdAt) ?? now

  // Pour la stagnation d'une affaire active, on privilégie la dernière activité (updatedAt)
  const activityDate = toValidDate(updatedAt) ?? toValidDate(assignedAt) ?? toValidDate(createdAt) ?? refDate

  // Formatage de la date d'entrée
  const enteredDateFormatted = refDate.toLocaleDateString(isEn ? 'en-US' : 'fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: getOrgTimezone(countryCode)
  })

  // Calcul du nombre de jours écoulés depuis la dernière activité (ou l'entrée si conclue)
  const daysInPipeline = Math.max(
    0,
    getOrgCalendarDayDifference(now, isConclue ? refDate : activityDate, countryCode) ?? 0
  )

  // Libellé relatif : "Aujourd'hui", "Hier", "Il y a X jours" / "Today", "Yesterday", "X days ago"
  let relativeTimeFormatted = isEn ? 'Today' : 'Aujourd’hui'
  if (daysInPipeline === 1) {
    relativeTimeFormatted = isEn ? 'Yesterday' : 'Hier'
  } else if (daysInPipeline > 1) {
    relativeTimeFormatted = isEn ? `${daysInPipeline} days ago` : `Il y a ${daysInPipeline} jours`
  }

  // Unité jour
  const dUnit = isEn ? 'd' : 'j'

  // Si la vente est déjà conclue : fin des alertes
  if (isConclue) {
    // Calcul de la durée jusqu'à la conclusion si updatedAt existe
    let concludedDays = daysInPipeline
    if (updatedAt) {
      const upDate = toValidDate(updatedAt)
      const elapsed = upDate ? getOrgCalendarDayDifference(upDate, refDate, countryCode) : null
      if (elapsed !== null) concludedDays = Math.max(0, elapsed)
    }

    const badgeText =
      concludedDays === 0
        ? isEn
          ? 'Closed the same day'
          : 'Conclue le jour même'
        : isEn
          ? `Closed in ${concludedDays}${dUnit}`
          : `Conclue en ${concludedDays}${dUnit}`

    return {
      daysInPipeline,
      enteredDateFormatted,
      relativeTimeFormatted,
      level: 'concluded',
      stage,
      badgeText,
      color: 'var(--pipeline-concluded-color, #047857)',
      bgColor: 'var(--pipeline-concluded-bg, #ecfdf5)',
      borderColor: 'var(--pipeline-concluded-border, rgba(5, 150, 105, 0.25))',
      warningMessage: undefined,
      isConclue: true
    }
  }

  // Étape : Prospection
  if (stage === 'prospection') {
    const { warning, alert } = PIPELINE_STAGE_THRESHOLDS.prospection

    if (daysInPipeline > alert) {
      return {
        daysInPipeline,
        enteredDateFormatted,
        relativeTimeFormatted,
        level: 'alert',
        stage,
        badgeText: isEn ? `${daysInPipeline}${dUnit} · Stagnation` : `${daysInPipeline}${dUnit} · Stagnation`,
        color: 'var(--pipeline-alert-color, #b91c1c)',
        bgColor: 'var(--pipeline-alert-bg, #fef2f2)',
        borderColor: 'var(--pipeline-alert-border, rgba(185, 28, 28, 0.25))',
        warningMessage: isEn
          ? `This lead has been in prospecting for over ${alert} days without progress. Contact them promptly or update their status.`
          : `Ce prospect est en phase de prospection depuis plus de ${alert} jours sans progression. Contactez-le rapidement ou mettez à jour son statut.`,
        isConclue: false
      }
    }

    if (daysInPipeline > warning) {
      return {
        daysInPipeline,
        enteredDateFormatted,
        relativeTimeFormatted,
        level: 'warning',
        stage,
        badgeText: isEn ? `${daysInPipeline}${dUnit} · Follow-up needed` : `${daysInPipeline}${dUnit} · À relancer`,
        color: 'var(--pipeline-warning-color, #b45309)',
        bgColor: 'var(--pipeline-warning-bg, #fffbeb)',
        borderColor: 'var(--pipeline-warning-border, rgba(180, 83, 9, 0.25))',
        warningMessage: isEn
          ? `Lead in prospecting for ${daysInPipeline} days. A sales follow-up is recommended to move forward.`
          : `Prospect en prospection depuis ${daysInPipeline} jours. Une relance commerciale est conseillée pour faire avancer le dossier.`,
        isConclue: false
      }
    }

    return {
      daysInPipeline,
      enteredDateFormatted,
      relativeTimeFormatted,
      level: 'fresh',
      stage,
      badgeText:
        daysInPipeline === 0
          ? isEn
            ? 'New (today)'
            : 'Nouveau (aujourd’hui)'
          : isEn
            ? `${daysInPipeline}${dUnit} in pipeline`
            : `${daysInPipeline}${dUnit} dans le pipeline`,
      color: 'var(--pipeline-fresh-color, #047857)',
      bgColor: 'var(--pipeline-fresh-bg, #ecfdf5)',
      borderColor: 'var(--pipeline-fresh-border, rgba(5, 150, 105, 0.25))',
      isConclue: false
    }
  }

  // Étape : Négociation
  const { warning, alert } = PIPELINE_STAGE_THRESHOLDS.negociation

  if (daysInPipeline > alert) {
    return {
      daysInPipeline,
      enteredDateFormatted,
      relativeTimeFormatted,
      level: 'alert',
      stage,
      badgeText: isEn
        ? `${daysInPipeline}${dUnit} · Critical negotiation`
        : `${daysInPipeline}${dUnit} · Négociation critique`,
      color: 'var(--pipeline-alert-color, #b91c1c)',
      bgColor: 'var(--pipeline-alert-bg, #fef2f2)',
      borderColor: 'var(--pipeline-alert-border, rgba(185, 28, 28, 0.25))',
      warningMessage: isEn
        ? `Negotiation open for over ${alert} days. Risk of abandonment: schedule a closing meeting promptly.`
        : `Négociation ouverte depuis plus de ${alert} jours. Risque d'abandon : prévoyez un point de clôture ou un closing rapide.`,
      isConclue: false
    }
  }

  if (daysInPipeline > warning) {
    return {
      daysInPipeline,
      enteredDateFormatted,
      relativeTimeFormatted,
      level: 'warning',
      stage,
      badgeText: isEn
        ? `${daysInPipeline}${dUnit} · Long negotiation`
        : `${daysInPipeline}${dUnit} · Négociation longue`,
      color: 'var(--pipeline-warning-color, #b45309)',
      bgColor: 'var(--pipeline-warning-bg, #fffbeb)',
      borderColor: 'var(--pipeline-warning-border, rgba(180, 83, 9, 0.25))',
      warningMessage: isEn
        ? `Negotiation ongoing for ${daysInPipeline} days. A final offer or decision-maker follow-up is recommended.`
        : `Négociation en cours depuis ${daysInPipeline} jours. Une offre finale ou une relance décisionnaire est recommandée.`,
      isConclue: false
    }
  }

  return {
    daysInPipeline,
    enteredDateFormatted,
    relativeTimeFormatted,
    level: 'fresh',
    stage,
    badgeText: isEn
      ? `${daysInPipeline}${dUnit} · In negotiation`
      : `${daysInPipeline}${dUnit} · En négociation`,
    color: 'var(--pipeline-progress-color, #1d4ed8)',
    bgColor: 'var(--pipeline-progress-bg, #eff6ff)',
    borderColor: 'var(--pipeline-progress-border, rgba(29, 78, 216, 0.2))',
    isConclue: false
  }
}

/**
 * Retourne un score de gravité numérique pour trier les cartes par urgence :
 * 3 = Action urgente (relance dépassée ou stagnation critique)
 * 2 = Vigilance (warning d'étape)
 * 1 = Actif dans les temps
 * 0 = Conclu / clos
 */
export function getDealSeverityScore(item: {
  status?: string | null
  nextFollowUp?: PipelineDate
  createdAt?: PipelineDate
  assignedAt?: PipelineDate
  updatedAt?: PipelineDate
  enteredAt?: PipelineDate
}, now: Date = new Date(), countryCode?: string | null): number {
  const stage = normalizePipelineStatus(item.status)
  if (stage === 'conclue') return 0
  const todayStr = getOrgDateKey(countryCode, now)
  const dueDate = toValidDate(item.nextFollowUp)
  const dueDateStr = typeof item.nextFollowUp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.nextFollowUp)
    ? item.nextFollowUp
    : dueDate
      ? getOrgDateKey(countryCode, dueDate)
      : null
  if (dueDateStr && /^\d{4}-\d{2}-\d{2}$/.test(dueDateStr) && dueDateStr < todayStr) return 3
  const aging = getPipelineAging(
    item.createdAt || item.enteredAt,
    item.status,
    item.assignedAt,
    item.updatedAt,
    'fr',
    countryCode,
    now
  )
  if (aging.level === 'alert') return 3
  if (aging.level === 'warning') return 2
  return 1
}
