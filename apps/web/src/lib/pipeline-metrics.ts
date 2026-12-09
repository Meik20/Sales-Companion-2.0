import { getOrgDateKey } from './monthly-cycle'
import { getPipelineAging } from './pipelineAging'

/**
 * apps/web/src/lib/pipeline-metrics.ts
 *
 * Source de Vérité Unique (SSOT) des règles de calcul de performance,
 * de pipeline et de consolidation des objectifs de segment de Sales Companion 2.0.
 *
 * RÈGLE ARCHITECTURALE ABSOLUE (AGENTS.md) :
 * 1. Portefeuille Actif = Opportunités en cours de traitement ('prospection' + 'negociation').
 *    Les opportunités 'conclue' sont clôturées et ne font JAMAIS partie du portefeuille actif en cours.
 * 2. Valeur du Pipeline Actif = Somme des montants des opportunités actives ('prospection' + 'negociation').
 * 3. Consolidation Segment = Seuls les Team Managers opérationnels portent des objectifs consolidés.
 *    Le Senior Manager supervise l'organisation et ne gère pas de portefeuille opérationnel de routine ;
 *    ses cibles résiduelles sont formellement exclues des quotas consolidés du segment.
 */

export type CanonicalPipelineStatus = 'prospection' | 'negociation' | 'conclue' | 'perdue' | 'other'

const PROSPECTION_STATUSES = new Set([
  'prospection',
  'prospect',
  'to_contact',
  'contact',
  'nouveau',
  'lead'
])

const NEGOCIATION_STATUSES = new Set([
  'negociation',
  'negotiation',
  'in_progress',
  'en_cours'
])

const CONCLUE_STATUSES = new Set([
  'conclue',
  'conclusion',
  'won',
  'closed',
  'gagne',
  'signe'
])

const PERDUE_STATUSES = new Set([
  'perdue',
  'perdu',
  'lost',
  'abandon',
  'abandonne',
  'abandonnee',
  'annule',
  'annulee',
  'echec',
  'failed'
])

/**
 * Normalise un statut pipeline vers les 4 statuts canoniques du CRM.
 */
export function normalizePipelineStatus(rawStatus: unknown): CanonicalPipelineStatus {
  const st = String(rawStatus ?? '')
    .toLowerCase()
    .trim()
  if (PROSPECTION_STATUSES.has(st)) return 'prospection'
  if (NEGOCIATION_STATUSES.has(st)) return 'negociation'
  if (CONCLUE_STATUSES.has(st)) return 'conclue'
  if (PERDUE_STATUSES.has(st)) return 'perdue'
  return 'other'
}

/**
 * Indique si une opportunité est active (en cours de travail : prospection ou négociation).
 */
export function isPipelineActive(rawStatus: unknown): boolean {
  const status = normalizePipelineStatus(rawStatus)
  return status === 'prospection' || status === 'negociation'
}

export interface PipelineItemLike {
  status?: unknown
  amount?: unknown
  lineCount?: unknown
  [key: string]: unknown
}

/**
 * Retourne le nombre de lignes d'une opportunité (entier >= 1, défaut 1).
 */
export function getItemLineCount(item: PipelineItemLike | null | undefined): number {
  if (!item || item.lineCount === undefined || item.lineCount === null || item.lineCount === '') {
    return 1
  }
  const parsed = typeof item.lineCount === 'number' ? item.lineCount : Number(item.lineCount)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1
  }
  return Math.round(parsed)
}

export interface PipelineStatsSummary {
  /** Nombre total d'affaires dans le scope (actives + conclues) */
  totalCount: number
  /** Nombre d'opportunités actives en cours (prospection + négociation) */
  activeCount: number
  /** Montant total des opportunités actives (prospection + négociation) */
  activePipelineAmount: number
  /** Opportunités en phase initiale */
  prospectionCount: number
  prospectionAmount: number
  /** Opportunités en négociation */
  negociationCount: number
  negociationAmount: number
  /** Opportunités gagnées / contrats signés */
  conclueCount: number
  /** Chiffre d'affaires conclu / encaissé */
  concludedAmount: number
  /** Opportunités perdues / sans suite */
  perdueCount: number
  /** Montant total des opportunités perdues */
  lostAmount: number
  /** Taux de perte global en % (perdues / total) */
  lossRate: number
  /** Taux de conversion global en % (conclues / total) */
  conversionRate: number
  /** Nombre total de lignes (toutes étapes confondues) */
  totalLines: number
  /** Nombre de lignes actives en cours (prospection + négociation) */
  activeLinesCount: number
  /** Lignes en prospection */
  prospectionLines: number
  /** Lignes en négociation */
  negociationLines: number
  /** Lignes gagnées / conclues */
  concludedLines: number
  /** Lignes perdues */
  lostLines: number
}

/**
 * Calcule l'intégralité des indicateurs d'un portefeuille d'opportunités.
 */
export function calculatePipelineStats(items: PipelineItemLike[]): PipelineStatsSummary {
  let prospectionCount = 0
  let prospectionLines = 0
  let prospectionAmount = 0
  let negociationCount = 0
  let negociationLines = 0
  let negociationAmount = 0
  let conclueCount = 0
  let concludedLines = 0
  let concludedAmount = 0
  let perdueCount = 0
  let lostLines = 0
  let lostAmount = 0
  let totalLines = 0

  for (const item of items) {
    const status = normalizePipelineStatus(item.status)
    const amount = typeof item.amount === 'number' ? item.amount : Number(item.amount) || 0
    const lineCount = getItemLineCount(item)
    totalLines += lineCount

    if (status === 'prospection') {
      prospectionCount++
      prospectionLines += lineCount
      prospectionAmount += amount
    } else if (status === 'negociation') {
      negociationCount++
      negociationLines += lineCount
      negociationAmount += amount
    } else if (status === 'conclue') {
      conclueCount++
      concludedLines += lineCount
      concludedAmount += amount
    } else if (status === 'perdue') {
      perdueCount++
      lostLines += lineCount
      lostAmount += amount
    }
  }

  const totalCount = items.length
  const activeCount = prospectionCount + negociationCount
  const activeLinesCount = prospectionLines + negociationLines
  const activePipelineAmount = prospectionAmount + negociationAmount
  const conversionRate = totalCount > 0 ? Math.round((conclueCount / totalCount) * 100) : 0
  const lossRate = totalCount > 0 ? Math.round((perdueCount / totalCount) * 100) : 0

  return {
    totalCount,
    activeCount,
    activePipelineAmount,
    prospectionCount,
    prospectionAmount,
    negociationCount,
    negociationAmount,
    conclueCount,
    concludedAmount,
    perdueCount,
    lostAmount,
    lossRate,
    conversionRate,
    totalLines,
    activeLinesCount,
    prospectionLines,
    negociationLines,
    concludedLines,
    lostLines
  }
}

/**
 * Calcule le taux d'atteinte en pourcentage arrondi, ou null si l'objectif n'est pas défini.
 */
export function calculateAttainmentRate(
  realized: number,
  target: number | null | undefined
): number | null {
  if (target == null || target <= 0) return null
  return Math.round((realized / target) * 100)
}

/**
 * Calcule le taux Réalisé / Objectif (R/O) consolidé.
 * Fait la moyenne entre le taux volume et le taux valeur s'ils sont disponibles.
 */
export function calculateRoRate(
  volumeAttainmentRate: number | null | undefined,
  valueAttainmentRate: number | null | undefined,
  fallbackConversionRate: number = 0
): number {
  const hasVol = volumeAttainmentRate != null
  const hasVal = valueAttainmentRate != null

  if (hasVol && hasVal) {
    return Math.round(((volumeAttainmentRate as number) + (valueAttainmentRate as number)) / 2)
  }
  if (hasVol) return volumeAttainmentRate as number
  if (hasVal) return valueAttainmentRate as number
  return fallbackConversionRate
}

export interface TargetEntryLike {
  managerUid?: string
  memberId?: string
  targetVolume?: number | null
  targetValue?: number | null
  period?: string | null
}

export interface ManagerEntryLike {
  uid: string
  isSenior?: boolean
  orgRole?: string
}

export interface ConsolidatedTargetsResult {
  targetVolume: number | null
  targetValue: number | null
  period: string | null
  teamManagersCount: number
}

/**
 * Consolide les objectifs au niveau Organisation / Segment selon l'architecture Bottom-Up :
 * APPLIQUE FORMELLEMENT LA RÈGLE INVIOLABLE :
 * 1. Les objectifs du Senior Manager sont exclus de la consolidation segment.
 * 2. Seuls les Team Managers opérationnels sont additionnés.
 * 3. Si activePeriod est spécifié, seuls les objectifs correspondant STRICTEMENT à cette période sont retenus.
 */
export function aggregateOrgSegmentTargets(
  managers: ManagerEntryLike[],
  targets: TargetEntryLike[],
  activePeriod?: string | null
): ConsolidatedTargetsResult {
  const teamManagerUids = new Set(
    managers
      .filter((m) => !m.isSenior && m.orgRole !== 'senior_manager')
      .map((m) => m.uid)
  )

  const relevantTargets = targets.filter(
    (t) =>
      t.managerUid &&
      teamManagerUids.has(t.managerUid) &&
      (!activePeriod || t.period === activePeriod)
  )

  const targetVolume = relevantTargets.reduce(
    (sum, t) => (typeof t.targetVolume === 'number' && t.targetVolume > 0 ? sum + t.targetVolume : sum),
    0
  )

  const targetValue = relevantTargets.reduce(
    (sum, t) => (typeof t.targetValue === 'number' && t.targetValue > 0 ? sum + t.targetValue : sum),
    0
  )

  const period = activePeriod ?? relevantTargets.find((t) => Boolean(t.period))?.period ?? null

  return {
    targetVolume: targetVolume > 0 ? targetVolume : null,
    targetValue: targetValue > 0 ? targetValue : null,
    period,
    teamManagersCount: teamManagerUids.size
  }
}

/**
 * Parse de manière robuste toute valeur de date (string ISO, Date, timestamp numérique, Firestore Timestamp { seconds, _seconds, toDate }).
 */
export function safeParseDate(val: unknown): Date | null {
  if (!val) return null
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val
  if (typeof val === 'string') {
    const d = new Date(val)
    return isNaN(d.getTime()) ? null : d
  }
  if (typeof val === 'number') {
    const d = new Date(val)
    return isNaN(d.getTime()) ? null : d
  }
  if (typeof val === 'object' && val !== null) {
    if ('toDate' in val && typeof (val as { toDate?: () => unknown }).toDate === 'function') {
      const d = (val as { toDate: () => unknown }).toDate()
      if (d instanceof Date && !isNaN(d.getTime())) return d
    }
    if ('_seconds' in val && typeof (val as { _seconds?: unknown })._seconds === 'number') {
      const d = new Date((val as { _seconds: number })._seconds * 1000)
      return isNaN(d.getTime()) ? null : d
    }
    if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
      const d = new Date((val as { seconds: number }).seconds * 1000)
      return isNaN(d.getTime()) ? null : d
    }
  }
  return null
}
/**
 * Extrait et normalise la date d'échéance d'une opportunité en format YYYY-MM-DD.
 */
export function parseDueDate(item: Record<string, unknown>, countryCode?: string | null): string | null {
  const raw = item.nextFollowUp || item.nextActionDate || item.reminderDate
  if (!raw) return null
  if (typeof raw === 'string' && raw.length >= 10) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
    const parsed = safeParseDate(raw)
    return parsed ? getOrgDateKey(countryCode, parsed) : null
  }
  const d = safeParseDate(raw)
  if (d) {
    return getOrgDateKey(countryCode, d)
  }
  return null
}

export interface PipelineAlertEvaluationOptions {
  countryCode?: string | null
  lang?: string
  now?: Date
}

export interface PipelineAlertItemSummary<T extends PipelineItemLike = PipelineItemLike> {
  item: T
  status: CanonicalPipelineStatus
  dueDate: string | null
  effectiveDueDate: string | null
  refDate: Date | null
  daysOverdue: number
  isOverdue: boolean
  isToday: boolean
  isStagnant: boolean
  stagnantDays: number
  /** Vrai si l'opportunité est en alerte active (relance échue OU lead stagnant) */
  hasAlert: boolean
}

export interface PipelineAlertStats<T extends PipelineItemLike = PipelineItemLike> {
  todayStr: string
  /** Nombre unique d'opportunités en alerte (relance échue OU lead stagnant, sans double comptage) */
  alertCount: number
  /** Nombre d'opportunités avec date de relance échue (< todayStr) */
  overdueCount: number
  /** Nombre d'opportunités stagnantes selon getPipelineAging */
  stagnantCount: number
  /** Nombre d'opportunités avec relance prévue aujourd'hui (hors statut conclu/perdu) */
  todayCount: number
  /** Liste dédupliquée des opportunités en alerte (relance échue OU lead stagnant) */
  alerts: PipelineAlertItemSummary<T>[]
  /** Liste des opportunités avec relance prévue aujourd'hui */
  todayLeads: PipelineAlertItemSummary<T>[]
}

function getCalendarDaysOverdue(dueDate: string, todayStr: string): number {
  const [year, month, day] = dueDate.split('-').map(Number)
  const [todayYear, todayMonth, todayDay] = todayStr.split('-').map(Number)
  const diff = Math.round(
    (Date.UTC(todayYear!, todayMonth! - 1, todayDay!) - Date.UTC(year!, month! - 1, day!)) /
      86_400_000
  )
  return Math.max(diff, 0)
}

/**
 * Évalue de manière canonique et dédupliquée les alertes de suivi d'un portefeuille
 * (relances échues + leads stagnants). Une même opportunité à la fois en retard et
 * stagnante n'est comptée qu'une seule fois dans `alertCount` et `alerts`.
 */
export function evaluatePipelineAlerts<T extends PipelineItemLike>(
  items: T[],
  options: PipelineAlertEvaluationOptions = {}
): PipelineAlertStats<T> {
  const now = options.now ?? new Date()
  const lang = options.lang ?? 'fr'
  const countryCode = options.countryCode
  const todayStr = getOrgDateKey(countryCode, now)

  let alertCount = 0
  let overdueCount = 0
  let stagnantCount = 0
  let todayCount = 0
  const alerts: PipelineAlertItemSummary<T>[] = []
  const todayLeads: PipelineAlertItemSummary<T>[] = []

  for (const item of items) {
    const status = normalizePipelineStatus(item.status)
    if (status === 'conclue' || status === 'perdue') {
      continue
    }

    const raw = item as Record<string, unknown>
    const createdDate = safeParseDate(raw.createdAt ?? raw.enteredAt)
    const assignedDate = safeParseDate(raw.assignedAt)
    const updatedDate = safeParseDate(raw.updatedAt)
    const refDate = assignedDate ?? createdDate

    let isStagnant = false
    let stagnantDays = 0
    if (status === 'prospection' || status === 'negociation') {
      const aging = getPipelineAging(
        createdDate,
        status,
        assignedDate,
        updatedDate,
        lang,
        countryCode,
        now
      )
      isStagnant = aging.level === 'warning' || aging.level === 'alert'
      stagnantDays = isStagnant ? aging.daysInPipeline : 0
    }

    const dueDate = parseDueDate(raw, countryCode)
    const isOverdue = Boolean(dueDate && dueDate < todayStr)
    const isToday = Boolean(dueDate && dueDate === todayStr)
    const hasAlert = isOverdue || isStagnant

    let effectiveDueDate: string | null = dueDate
    let daysOverdue = 0
    if (dueDate) {
      daysOverdue = getCalendarDaysOverdue(dueDate, todayStr)
    } else if (isStagnant) {
      const fallbackDate = refDate ?? updatedDate
      effectiveDueDate = fallbackDate ? getOrgDateKey(countryCode, fallbackDate) : todayStr
      daysOverdue = stagnantDays
    }

    const summary: PipelineAlertItemSummary<T> = {
      item,
      status,
      dueDate,
      effectiveDueDate,
      refDate,
      daysOverdue,
      isOverdue,
      isToday,
      isStagnant,
      stagnantDays,
      hasAlert
    }

    if (isOverdue) overdueCount++
    if (isStagnant) stagnantCount++
    if (isToday) {
      todayCount++
      todayLeads.push(summary)
    }
    if (hasAlert) {
      alertCount++
      alerts.push(summary)
    }
  }

  return {
    todayStr,
    alertCount,
    overdueCount,
    stagnantCount,
    todayCount,
    alerts,
    todayLeads
  }
}
