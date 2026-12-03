import { COUNTRY_TIMEZONES, type CountryCode } from '@sales-companion/shared'
import { createUserNotification } from '@/lib/user-notifications'
import { sendEmail } from '@/utils/email'
import {
  OFFICIAL_TEAM_SENDER_EN,
  OFFICIAL_TEAM_SENDER_FR,
  isBillingOwnerCandidate,
  type AudienceUserCandidate
} from '@/lib/admin-broadcasts'

export type RenewalReminderSlot = 'morning' | 'evening'

function parseExpiryDate(value: unknown): Date | null {
  if (typeof value === 'string') {
    const ms = Date.parse(value)
    return Number.isFinite(ms) ? new Date(ms) : null
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value
  }
  if (value && typeof value === 'object' && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate
    if (typeof fn === 'function') {
      const d = fn.call(value)
      return Number.isFinite(d.getTime()) ? d : null
    }
  }
  return null
}

/**
 * Retourne la date calendaire YYYY-MM-DD d'un instant dans un fuseau IANA donné.
 */
export function getLocalDateString(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

/**
 * Calcule le nombre de jours calendaires restants entre `now` et `expiresAt` dans le fuseau du pays.
 */
export function getCalendarDaysRemainingInTimezone(
  expiresAt: Date,
  timeZone: string,
  now: Date = new Date()
): number {
  const expiryDay = getLocalDateString(expiresAt, timeZone)
  const todayDay = getLocalDateString(now, timeZone)
  const expiryUtc = Date.parse(`${expiryDay}T00:00:00Z`)
  const todayUtc = Date.parse(`${todayDay}T00:00:00Z`)
  return Math.round((expiryUtc - todayUtc) / (24 * 60 * 60 * 1000))
}

/**
 * Politique exacte de relance :
 * - J-7 : 1ère alerte préventive le matin uniquement (`slot === 'morning'`)
 * - J-6 à J-4 : aucune alerte
 * - J-3 à J-0 : 2 alertes par jour (`morning` et `evening`)
 */
export function shouldSendRenewalSlot(
  daysRemaining: number,
  slot: RenewalReminderSlot
): boolean {
  if (daysRemaining === 7) return slot === 'morning'
  if (daysRemaining >= 0 && daysRemaining <= 3) return true
  return false
}

/**
 * Pour économiser le quota email transactionnel tout en couvrant chaque palier clé,
 * l'email part à J-7 (matin), J-3 (matin), J-1 (matin) et J-0 (soir).
 * L'alerte In-App part sur tous les créneaux éligibles.
 */
export function shouldSendRenewalEmail(
  daysRemaining: number,
  slot: RenewalReminderSlot
): boolean {
  if (daysRemaining === 7 && slot === 'morning') return true
  if (daysRemaining === 3 && slot === 'morning') return true
  if (daysRemaining === 1 && slot === 'morning') return true
  if (daysRemaining === 0 && slot === 'evening') return true
  return false
}

export function buildRenewalSlotKey(
  expiryDayLocal: string,
  todayDayLocal: string,
  slot: RenewalReminderSlot
): string {
  return `${expiryDayLocal}_${todayDayLocal}_${slot}`
}

export function isUserEligibleForRenewalReminder(
  uid: string,
  userData: Record<string, unknown>,
  sm1UidByOrg: Map<string, string | null>
): boolean {
  const plan = String(userData.plan || 'free')
  if (plan === 'free' || userData.subscriptionExpired === true) {
    return false
  }

  const candidate: AudienceUserCandidate = {
    uid,
    role: typeof userData.role === 'string' ? userData.role : null,
    orgRole: typeof userData.orgRole === 'string' ? userData.orgRole : null,
    orgCode: typeof userData.orgCode === 'string' ? userData.orgCode : null,
    seniorManagerUid:
      typeof userData.seniorManagerUid === 'string' ? userData.seniorManagerUid : null
  }

  return isBillingOwnerCandidate(candidate, sm1UidByOrg)
}

function buildRenewalMessageCopy(params: {
  daysRemaining: number
  isOrgSm1: boolean
  companyName?: string | null
  plan: string
  expiresAt: Date
  timeZone: string
  lang: 'fr' | 'en'
}): { title: string; message: string } {
  const { daysRemaining, isOrgSm1, companyName, plan, expiresAt, timeZone, lang } = params
  const formattedDate = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', {
    timeZone,
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(expiresAt)

  const planUpper = plan.toUpperCase()
  const orgLabel = companyName?.trim() || (lang === 'en' ? 'your organization' : 'votre organisation')

  if (lang === 'en') {
    const title =
      daysRemaining === 0
        ? `Urgent: ${planUpper} subscription expires tonight`
        : daysRemaining === 1
          ? `Reminder: ${planUpper} subscription expires tomorrow`
          : `Renewal reminder: ${daysRemaining} days left (${planUpper})`

    const message = isOrgSm1
      ? `Your organization's (${orgLabel}) ${planUpper} subscription ends on ${formattedDate}. As the primary Senior Manager (SM1), please renew now to prevent service interruption for all teams.`
      : `Your ${planUpper} subscription ends on ${formattedDate}. Renew now to keep uninterrupted access to prospection, AI assistant, and pipeline tools.`

    return { title, message }
  }

  const title =
    daysRemaining === 0
      ? `Urgent : votre abonnement ${planUpper} expire ce soir`
      : daysRemaining === 1
        ? `Rappel : votre abonnement ${planUpper} expire demain`
        : `Relance renouvellement : plus que ${daysRemaining} jours (${planUpper})`

  const message = isOrgSm1
    ? `L'abonnement Entreprise (${planUpper}) de ${orgLabel} arrive à échéance le ${formattedDate}. En tant que SM1 responsable de la facturation, veuillez procéder au renouvellement pour éviter l'interruption de l'accès pour l'ensemble de vos équipes.`
    : `Votre abonnement ${planUpper} arrive à échéance le ${formattedDate}. Renouvelez dès maintenant pour conserver sans interruption l'accès à la prospection, à l'assistant IA et au pipeline.`

  return { title, message }
}

export async function runRenewalReminders(
  slot: RenewalReminderSlot,
  options: { dryRun?: boolean; now?: Date } = {}
): Promise<{
  slot: RenewalReminderSlot
  scannedUsers: number
  eligibleSent: number
  emailsSent: number
  skippedAlreadySent: number
  skippedNonBilling: number
}> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const now = options.now ?? new Date()

  // Fenêtre optimisée [now - 12h ; now + 8j] : évite de scanner toute la base utilisateurs
  const windowStartIso = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString()
  const windowEndIso = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000).toISOString()

  const snap = await adminDb
    .collection('users')
    .where('subscriptionExpiresAt', '>=', windowStartIso)
    .where('subscriptionExpiresAt', '<=', windowEndIso)
    .get()

  const sm1UidByOrg = new Map<string, string | null>()
  const orgNameByCode = new Map<string, string | null>()

  // Pré-résoudre uniquement les organisations distinctes présentes dans la fenêtre (1 lecture / org max)
  const orgCodes = Array.from(
    new Set(
      snap.docs
        .map((d) => String(d.data().orgCode || '').trim().toUpperCase())
        .filter(Boolean)
    )
  )

  await Promise.all(
    orgCodes.map(async (code) => {
      const orgSnap = await adminDb.collection('organisations').doc(code).get()
      if (orgSnap.exists) {
        const orgData = orgSnap.data() ?? {}
        sm1UidByOrg.set(code, (orgData.seniorManagerUid as string) || null)
        orgNameByCode.set(code, (orgData.companyName as string) || null)
      } else {
        sm1UidByOrg.set(code, null)
        orgNameByCode.set(code, null)
      }
    })
  )

  let eligibleSent = 0
  let emailsSent = 0
  let skippedAlreadySent = 0
  let skippedNonBilling = 0

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://salescompanion2-0.com'

  for (const userDoc of snap.docs) {
    const data = userDoc.data()
    if (!isUserEligibleForRenewalReminder(userDoc.id, data, sm1UidByOrg)) {
      skippedNonBilling += 1
      continue
    }

    const expiresAt = parseExpiryDate(data.subscriptionExpiresAt)
    if (!expiresAt || expiresAt.getTime() <= now.getTime()) {
      continue
    }

    const countryCode = (String(data.country || 'CM').toUpperCase() || 'CM') as CountryCode
    const timeZone = COUNTRY_TIMEZONES[countryCode] ?? 'Africa/Douala'
    const daysRemaining = getCalendarDaysRemainingInTimezone(expiresAt, timeZone, now)

    if (!shouldSendRenewalSlot(daysRemaining, slot)) {
      continue
    }

    const expiryDayLocal = getLocalDateString(expiresAt, timeZone)
    const todayDayLocal = getLocalDateString(now, timeZone)
    const slotKey = buildRenewalSlotKey(expiryDayLocal, todayDayLocal, slot)

    if (data.lastRenewalAlertKey === slotKey) {
      skippedAlreadySent += 1
      continue
    }

    const orgCode = String(data.orgCode || '').trim().toUpperCase()
    const isOrgSm1 = Boolean(orgCode && sm1UidByOrg.get(orgCode) === userDoc.id)
    const userLang: 'fr' | 'en' = data.lang === 'en' ? 'en' : 'fr'
    const senderLabel = userLang === 'en' ? OFFICIAL_TEAM_SENDER_EN : OFFICIAL_TEAM_SENDER_FR
    const plan = String(data.plan || 'pro')
    const { title, message } = buildRenewalMessageCopy({
      daysRemaining,
      isOrgSm1,
      companyName: orgCode ? orgNameByCode.get(orgCode) : (data.companyName as string | null),
      plan,
      expiresAt,
      timeZone,
      lang: userLang
    })

    if (!options.dryRun) {
      // Marquer immédiatement l'idempotence + normaliser isBillingOwner sur le document déjà lu
      await userDoc.ref.update({
        lastRenewalAlertKey: slotKey,
        isBillingOwner: true
      })

      await createUserNotification({
        userId: userDoc.id,
        type: 'general',
        title,
        message,
        link: '/upgrade',
        metadata: {
          category: 'renewal',
          priority: daysRemaining <= 1 ? 'urgent' : 'important',
          senderName: senderLabel,
          officialTeam: true,
          automated: true,
          daysRemaining,
          slot,
          deadline: expiresAt.toISOString(),
          ctaLabel: userLang === 'en' ? 'Renew subscription' : 'Renouveler mon abonnement'
        }
      })

      if (
        shouldSendRenewalEmail(daysRemaining, slot) &&
        typeof data.email === 'string' &&
        data.email.includes('@')
      ) {
        const emailHtml = `
          <div style="font-family: 'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 28px; border: 1px solid #e6e8ec; border-radius: 12px; background-color: #ffffff; color: #101828; line-height: 1.6;">
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 20px;">
              <span style="display: inline-block; padding: 6px 10px; border-radius: 8px; background: #1B7A3E; color: #ffffff; font-weight: 700; font-size: 13px;">SC</span>
              <span style="font-size: 16px; font-weight: 600; color: #101828;">${senderLabel}</span>
            </div>
            <div style="background: #fffbeb; border-left: 4px solid #b45309; padding: 16px; border-radius: 8px; margin-bottom: 18px;">
              <h2 style="font-size: 17px; font-weight: 600; color: #101828; margin: 0;">${title}</h2>
            </div>
            <p style="font-size: 14px; color: #101828; margin-bottom: 22px;">${message}</p>
            <div style="text-align: center; margin: 24px 0 8px 0;">
              <a href="${appUrl}/upgrade" style="display: inline-block; padding: 12px 24px; border-radius: 10px; background: #2F5BEA; color: #ffffff; font-weight: 600; font-size: 14px; text-decoration: none;">${userLang === 'en' ? 'Renew subscription' : 'Renouveler maintenant'}</a>
            </div>
          </div>`
        const res = await sendEmail({
          to: data.email,
          subject: `${title} — ${senderLabel}`,
          html: emailHtml
        })
        if (res?.success) emailsSent += 1
      }
    }

    eligibleSent += 1
  }

  return {
    slot,
    scannedUsers: snap.size,
    eligibleSent,
    emailsSent,
    skippedAlreadySent,
    skippedNonBilling
  }
}
