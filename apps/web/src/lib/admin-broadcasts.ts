import { FieldValue } from 'firebase-admin/firestore'
import { sendEmail } from '@/utils/email'

export const OFFICIAL_TEAM_SENDER_FR = "L'équipe Sales Companion 2.0"
export const OFFICIAL_TEAM_SENDER_EN = 'The Sales Companion 2.0 Team'

export const BROADCAST_CATEGORIES = [
  'information',
  'promotion',
  'renewal',
  'maintenance',
  'action_required'
] as const

export type BroadcastCategory = (typeof BROADCAST_CATEGORIES)[number]

export type BroadcastPriority = 'normal' | 'important' | 'urgent'

export type BroadcastAudience = {
  mode: 'all' | 'targeted'
  countries?: string[]
  roles?: Array<'independent' | 'manager' | 'member' | 'support_agent'>
  orgRoles?: Array<'senior_manager' | 'team_manager' | 'executive'>
  plans?: Array<'free' | 'starter' | 'pro' | 'enterprise'>
  orgCode?: string
  targetUserIds?: string[]
  billingOwnersOnly?: boolean
  expiringWithinDays?: number | null
  /** Figer la liste exacte des destinataires au moment de l'envoi (évite toute réévaluation future hors cible) */
  freezeRecipients?: boolean
}

export function hasTargetedCriteria(audience: BroadcastAudience): boolean {
  if (audience.mode !== 'targeted') return true
  return Boolean(
    (audience.countries && audience.countries.length > 0) ||
      (audience.roles && audience.roles.length > 0) ||
      (audience.orgRoles && audience.orgRoles.length > 0) ||
      (audience.plans && audience.plans.length > 0) ||
      (audience.orgCode && audience.orgCode.trim().length > 0) ||
      (audience.targetUserIds && audience.targetUserIds.length > 0) ||
      audience.billingOwnersOnly ||
      (typeof audience.expiringWithinDays === 'number' &&
        Number.isFinite(audience.expiringWithinDays) &&
        audience.expiringWithinDays >= 0)
  )
}

export type AdminBroadcastRecord = {
  id: string
  category: BroadcastCategory
  priority: BroadcastPriority
  titleFr: string
  titleEn: string
  messageFr: string
  messageEn: string
  ctaLabelFr?: string | null
  ctaLabelEn?: string | null
  ctaLink?: string | null
  senderLabelFr: string
  senderLabelEn: string
  audience: BroadcastAudience
  status: 'active' | 'archived'
  showBanner?: boolean
  sendEmail?: boolean
  estimatedReach?: number
  readCount?: number
  emailSentCount?: number
  createdBy: string
  createdAt: string
  expiresAt?: string | null
}

export type AudienceUserCandidate = {
  uid: string
  email?: string | null
  name?: string | null
  role?: string | null
  orgRole?: string | null
  orgCode?: string | null
  seniorManagerUid?: string | null
  country?: string | null
  plan?: string | null
  subscriptionExpiresAt?: unknown
  subscriptionExpired?: boolean
  active?: boolean
}

const BROADCAST_CACHE_TTL_MS = 60 * 1000
let activeBroadcastCache: { items: AdminBroadcastRecord[]; expiresAt: number } | null = null

export function invalidateBroadcastsCache(): void {
  activeBroadcastCache = null
}

export function getOfficialSenderLabel(lang: string): string {
  return lang === 'en' ? OFFICIAL_TEAM_SENDER_EN : OFFICIAL_TEAM_SENDER_FR
}

export function isBillingOwnerCandidate(
  user: AudienceUserCandidate,
  sm1UidByOrg: Map<string, string | null>
): boolean {
  const role = user.role ?? ''
  if (role === 'member' || role === 'support_agent' || role === 'admin') {
    return false
  }
  if (user.orgRole === 'team_manager' || user.orgRole === 'executive') {
    return false
  }
  const orgCode = typeof user.orgCode === 'string' ? user.orgCode.trim().toUpperCase() : ''
  if (orgCode) {
    const sm1Uid = sm1UidByOrg.get(orgCode)
    if (sm1Uid) {
      return user.uid === sm1Uid
    }
    return user.orgRole === 'senior_manager' && !user.seniorManagerUid
  }
  return role === 'independent' || (role === 'manager' && !user.seniorManagerUid)
}

function parseExpiryMs(value: unknown): number {
  if (typeof value === 'string') return Date.parse(value)
  if (value instanceof Date) return value.getTime()
  if (value && typeof value === 'object' && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate
    if (typeof fn === 'function') return fn.call(value).getTime()
  }
  return Number.NaN
}

export function matchesBroadcastAudience(
  user: AudienceUserCandidate,
  audience: BroadcastAudience,
  sm1UidByOrg: Map<string, string | null>,
  nowMs = Date.now()
): boolean {
  if (!user.uid || user.role === 'admin') {
    return audience.targetUserIds?.includes(user.uid) ?? false
  }

  // Un compte désactivé/suspendu ne reçoit pas les diffusions (sauf ciblage nominatif explicite)
  if (user.active === false) {
    return audience.targetUserIds?.includes(user.uid) ?? false
  }

  if (audience.mode === 'all') {
    return true
  }

  // En mode ciblé sans aucun critère ni liste figée, ne jamais diffuser à tout le monde par erreur
  if (!hasTargetedCriteria(audience)) {
    return false
  }

  if (audience.freezeRecipients && Array.isArray(audience.targetUserIds)) {
    return audience.targetUserIds.includes(user.uid)
  }

  if (audience.targetUserIds && audience.targetUserIds.length > 0) {
    if (!audience.targetUserIds.includes(user.uid)) return false
  }

  if (audience.countries && audience.countries.length > 0) {
    const rawCountry = typeof user.country === 'string' ? user.country.trim().toUpperCase() : ''
    if (!rawCountry) return false
    const allowed = audience.countries.map((c) => c.trim().toUpperCase())
    if (!allowed.includes(rawCountry)) return false
  }

  if (audience.roles && audience.roles.length > 0) {
    const role = String(user.role || '')
    if (!audience.roles.includes(role as NonNullable<BroadcastAudience['roles']>[number])) {
      return false
    }
  }

  if (audience.orgRoles && audience.orgRoles.length > 0) {
    const orgRole = String(user.orgRole || '')
    if (!audience.orgRoles.includes(orgRole as NonNullable<BroadcastAudience['orgRoles']>[number])) {
      return false
    }
  }

  if (audience.plans && audience.plans.length > 0) {
    const plan = String(user.plan || 'free')
    if (!audience.plans.includes(plan as NonNullable<BroadcastAudience['plans']>[number])) {
      return false
    }
  }

  if (audience.orgCode && audience.orgCode.trim()) {
    const expectedOrg = audience.orgCode.trim().toUpperCase()
    const userOrg = String(user.orgCode || '').trim().toUpperCase()
    if (userOrg !== expectedOrg) return false
  }

  if (audience.billingOwnersOnly) {
    if (!isBillingOwnerCandidate(user, sm1UidByOrg)) return false
  }

  if (
    typeof audience.expiringWithinDays === 'number' &&
    Number.isFinite(audience.expiringWithinDays) &&
    audience.expiringWithinDays >= 0
  ) {
    // Exclure les comptes free, les abonnements déjà expirés et les dates déjà dépassées
    const plan = String(user.plan || 'free').toLowerCase()
    if (plan === 'free' || user.subscriptionExpired) return false
    const expiryMs = parseExpiryMs(user.subscriptionExpiresAt)
    if (!Number.isFinite(expiryMs) || expiryMs < nowMs) return false
    const maxMs = nowMs + audience.expiringWithinDays * 24 * 60 * 60 * 1000
    if (expiryMs > maxMs) return false
  }

  return true
}

export function resolveBroadcastContent(
  broadcast: AdminBroadcastRecord,
  lang: string
): {
  title: string
  message: string
  ctaLabel: string | null
  senderLabel: string
} {
  const isEn = lang === 'en'
  const title = (isEn ? broadcast.titleEn || broadcast.titleFr : broadcast.titleFr || broadcast.titleEn).trim()
  const message = (
    isEn ? broadcast.messageEn || broadcast.messageFr : broadcast.messageFr || broadcast.messageEn
  ).trim()
  const ctaLabelRaw = isEn
    ? broadcast.ctaLabelEn || broadcast.ctaLabelFr
    : broadcast.ctaLabelFr || broadcast.ctaLabelEn
  return {
    title,
    message,
    ctaLabel: ctaLabelRaw?.trim() || null,
    senderLabel: getOfficialSenderLabel(lang)
  }
}

function serializeTimestamp(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate
    if (typeof fn === 'function') return fn.call(val).toISOString()
  }
  if (typeof val === 'string') return val
  return new Date().toISOString()
}

function normalizeBroadcastDoc(id: string, data: Record<string, unknown>): AdminBroadcastRecord {
  const category = BROADCAST_CATEGORIES.includes(data.category as BroadcastCategory)
    ? (data.category as BroadcastCategory)
    : 'information'
  const priority: BroadcastPriority =
    data.priority === 'urgent' || data.priority === 'important' ? data.priority : 'normal'
  const rawAudience = (data.audience as BroadcastAudience | undefined) ?? { mode: 'all' }

  return {
    id,
    category,
    priority,
    titleFr: String(data.titleFr || data.title || ''),
    titleEn: String(data.titleEn || data.titleFr || data.title || ''),
    messageFr: String(data.messageFr || data.message || ''),
    messageEn: String(data.messageEn || data.messageFr || data.message || ''),
    ctaLabelFr: typeof data.ctaLabelFr === 'string' ? data.ctaLabelFr : null,
    ctaLabelEn: typeof data.ctaLabelEn === 'string' ? data.ctaLabelEn : null,
    ctaLink: typeof data.ctaLink === 'string' ? data.ctaLink : null,
    senderLabelFr: String(data.senderLabelFr || OFFICIAL_TEAM_SENDER_FR),
    senderLabelEn: String(data.senderLabelEn || OFFICIAL_TEAM_SENDER_EN),
    audience: rawAudience,
    status: data.status === 'archived' ? 'archived' : 'active',
    showBanner: Boolean(data.showBanner),
    sendEmail: Boolean(data.sendEmail),
    estimatedReach: typeof data.estimatedReach === 'number' ? data.estimatedReach : 0,
    readCount: typeof data.readCount === 'number' ? data.readCount : 0,
    emailSentCount: typeof data.emailSentCount === 'number' ? data.emailSentCount : 0,
    createdBy: String(data.createdBy || ''),
    createdAt: serializeTimestamp(data.createdAt),
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null
  }
}

export async function getActiveBroadcastsCached(): Promise<AdminBroadcastRecord[]> {
  const now = Date.now()
  if (activeBroadcastCache && now < activeBroadcastCache.expiresAt) {
    return activeBroadcastCache.items.filter(
      (b) => !b.expiresAt || Date.parse(b.expiresAt) > now
    )
  }

  const { adminDb } = await import('@/lib/firebase-admin')
  const snap = await adminDb
    .collection('admin_broadcasts')
    .where('status', '==', 'active')
    .limit(20)
    .get()

  const items = snap.docs
    .map((d) => normalizeBroadcastDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 15)

  activeBroadcastCache = {
    items,
    expiresAt: now + BROADCAST_CACHE_TTL_MS
  }

  return items.filter((b) => !b.expiresAt || Date.parse(b.expiresAt) > now)
}

async function resolveAudienceCandidates(): Promise<{
  users: AudienceUserCandidate[]
  sm1UidByOrg: Map<string, string | null>
}> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const [usersSnap, orgsSnap] = await Promise.all([
    adminDb.collection('users').get(),
    adminDb.collection('organisations').get()
  ])

  const sm1UidByOrg = new Map<string, string | null>()
  orgsSnap.docs.forEach((d) => {
    const orgData = d.data()
    sm1UidByOrg.set(d.id.trim().toUpperCase(), (orgData.seniorManagerUid as string) || null)
  })

  const users: AudienceUserCandidate[] = usersSnap.docs.map((d) => {
    const data = d.data()
    return {
      uid: d.id,
      email: typeof data.email === 'string' ? data.email : null,
      name: typeof data.name === 'string' ? data.name : typeof data.displayName === 'string' ? data.displayName : null,
      role: typeof data.role === 'string' ? data.role : null,
      orgRole: typeof data.orgRole === 'string' ? data.orgRole : null,
      orgCode: typeof data.orgCode === 'string' ? data.orgCode : null,
      seniorManagerUid: typeof data.seniorManagerUid === 'string' ? data.seniorManagerUid : null,
      country:
        typeof data.country === 'string' && data.country.trim()
          ? data.country.trim().toUpperCase()
          : null,
      plan: typeof data.plan === 'string' ? data.plan : 'free',
      subscriptionExpiresAt: data.subscriptionExpiresAt ?? data.planExpiresAt ?? null,
      subscriptionExpired: Boolean(data.subscriptionExpired),
      active: data.active !== false
    }
  })

  return { users, sm1UidByOrg }
}

export async function previewBroadcastAudience(audience: BroadcastAudience): Promise<{
  count: number
  sampleRecipients: Array<{ uid: string; name: string; role: string; country: string; plan: string }>
}> {
  const { users, sm1UidByOrg } = await resolveAudienceCandidates()
  const matched = users.filter((u) => matchesBroadcastAudience(u, audience, sm1UidByOrg))

  return {
    count: matched.length,
    sampleRecipients: matched.slice(0, 8).map((u) => ({
      uid: u.uid,
      name: u.name || u.email || 'Utilisateur',
      role: u.orgRole ? `${u.role || 'manager'} (${u.orgRole})` : u.role || 'independent',
      country: u.country ? u.country.toUpperCase() : 'N/A',
      plan: u.plan || 'free'
    }))
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br>')
}

async function dispatchBroadcastEmails(
  recipients: AudienceUserCandidate[],
  broadcast: AdminBroadcastRecord
): Promise<number> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://salescompanion2-0.com'
  const targetUrl = broadcast.ctaLink
    ? broadcast.ctaLink.startsWith('http')
      ? broadcast.ctaLink
      : `${appUrl}${broadcast.ctaLink}`
    : `${appUrl}/dashboard`

  const validRecipients = recipients.filter((r) => r.email && r.email.includes('@'))
  let sentCount = 0

  for (let i = 0; i < validRecipients.length; i += 10) {
    const chunk = validRecipients.slice(i, i + 10)
    const results = await Promise.allSettled(
      chunk.map(async (recipient) => {
        const subject = `${broadcast.titleFr} — ${OFFICIAL_TEAM_SENDER_FR}`
        const ctaText = broadcast.ctaLabelFr || 'Ouvrir Sales Companion 2.0'
        const html = `
          <div style="font-family: 'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 28px; border: 1px solid #e6e8ec; border-radius: 12px; background-color: #ffffff; color: #101828; line-height: 1.6;">
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 20px;">
              <span style="display: inline-block; padding: 6px 10px; border-radius: 8px; background: #1B7A3E; color: #ffffff; font-weight: 700; font-size: 13px;">SC</span>
              <span style="font-size: 16px; font-weight: 600; color: #101828;">${OFFICIAL_TEAM_SENDER_FR}</span>
            </div>
            <div style="background: #f7f8fa; border-left: 4px solid #2F5BEA; padding: 16px; border-radius: 8px; margin-bottom: 18px;">
              <h2 style="font-size: 17px; font-weight: 600; color: #101828; margin: 0;">${escapeHtml(broadcast.titleFr)}</h2>
            </div>
            ${recipient.name ? `<p style="font-size: 14px; color: #475467;">Bonjour <strong>${escapeHtml(recipient.name)}</strong>,</p>` : ''}
            <div style="font-size: 14px; color: #101828; margin-bottom: 22px;">${escapeHtml(broadcast.messageFr)}</div>
            <div style="text-align: center; margin: 24px 0 8px 0;">
              <a href="${targetUrl}" style="display: inline-block; padding: 12px 24px; border-radius: 10px; background: #2F5BEA; color: #ffffff; font-weight: 600; font-size: 14px; text-decoration: none;">${escapeHtml(ctaText)}</a>
            </div>
          </div>`
        const res = await sendEmail({
          to: recipient.email!,
          subject,
          html
        })
        return Boolean(res?.success)
      })
    )

    sentCount += results.filter((r) => r.status === 'fulfilled' && r.value).length
  }

  return sentCount
}

export async function createAdminBroadcast(params: {
  adminUid: string
  category: BroadcastCategory
  priority: BroadcastPriority
  titleFr: string
  titleEn?: string
  messageFr: string
  messageEn?: string
  ctaLabelFr?: string | null
  ctaLabelEn?: string | null
  ctaLink?: string | null
  audience: BroadcastAudience
  showBanner?: boolean
  sendEmail?: boolean
  expiresAt?: string | null
}): Promise<AdminBroadcastRecord> {
  const { adminDb } = await import('@/lib/firebase-admin')

  const { users, sm1UidByOrg } = await resolveAudienceCandidates()
  const matchedRecipients = users.filter((u) =>
    matchesBroadcastAudience(u, params.audience, sm1UidByOrg)
  )

  // Si ciblage précis figé à l'envoi, on verrouille les UIDs exacts détectés au moment T
  const storedAudience: BroadcastAudience =
    params.audience.mode === 'targeted' && params.audience.freezeRecipients !== false
      ? {
          ...params.audience,
          freezeRecipients: true,
          targetUserIds: matchedRecipients.map((u) => u.uid)
        }
      : params.audience

  const docRef = adminDb.collection('admin_broadcasts').doc()
  const payload = {
    category: params.category,
    priority: params.priority,
    titleFr: params.titleFr.trim(),
    titleEn: (params.titleEn?.trim() || params.titleFr).trim(),
    messageFr: params.messageFr.trim(),
    messageEn: (params.messageEn?.trim() || params.messageFr).trim(),
    ctaLabelFr: params.ctaLabelFr?.trim() || null,
    ctaLabelEn: params.ctaLabelEn?.trim() || params.ctaLabelFr?.trim() || null,
    ctaLink: params.ctaLink?.trim() || null,
    senderLabelFr: OFFICIAL_TEAM_SENDER_FR,
    senderLabelEn: OFFICIAL_TEAM_SENDER_EN,
    audience: storedAudience,
    status: 'active' as const,
    showBanner: Boolean(params.showBanner),
    sendEmail: Boolean(params.sendEmail),
    estimatedReach: matchedRecipients.length,
    readCount: 0,
    emailSentCount: 0,
    createdBy: params.adminUid,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: params.expiresAt || null
  }

  await docRef.set(payload)
  invalidateBroadcastsCache()

  const createdRecord = normalizeBroadcastDoc(docRef.id, {
    ...payload,
    createdAt: new Date().toISOString()
  })

  if (params.sendEmail && matchedRecipients.length > 0) {
    const emailSentCount = await dispatchBroadcastEmails(matchedRecipients, createdRecord)
    await docRef.update({ emailSentCount }).catch(() => {})
    createdRecord.emailSentCount = emailSentCount
    invalidateBroadcastsCache()
  }

  return createdRecord
}

export async function listAdminBroadcasts(limitCount = 40): Promise<AdminBroadcastRecord[]> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const snap = await adminDb
    .collection('admin_broadcasts')
    .orderBy('createdAt', 'desc')
    .limit(limitCount)
    .get()

  return snap.docs.map((d) => normalizeBroadcastDoc(d.id, d.data() as Record<string, unknown>))
}

export async function archiveAdminBroadcast(broadcastId: string): Promise<boolean> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const ref = adminDb.collection('admin_broadcasts').doc(broadcastId)
  const snap = await ref.get()
  if (!snap.exists) return false

  await ref.update({
    status: 'archived',
    archivedAt: FieldValue.serverTimestamp()
  })
  invalidateBroadcastsCache()
  return true
}

export async function getUserBroadcastNotifications(
  uid: string,
  lang: string
): Promise<{
  items: Array<{
    id: string
    broadcastId: string
    userId: string
    type: 'general'
    title: string
    message: string
    link: string
    read: boolean
    createdAt: string
    metadata: {
      category: BroadcastCategory
      priority: BroadcastPriority
      senderName: string
      officialTeam: true
      ctaLabel?: string | null
      showBanner?: boolean
    }
  }>
}> {
  const activeBroadcasts = await getActiveBroadcastsCached()
  if (activeBroadcasts.length === 0) {
    return { items: [] }
  }

  const { adminDb } = await import('@/lib/firebase-admin')
  const [userSnap, readStateSnap] = await Promise.all([
    adminDb.collection('users').doc(uid).get(),
    adminDb.collection('userBroadcastState').doc(uid).get()
  ])

  if (!userSnap.exists) return { items: [] }
  const userData = userSnap.data() ?? {}
  const orgCode = typeof userData.orgCode === 'string' ? userData.orgCode.trim().toUpperCase() : ''

  const sm1UidByOrg = new Map<string, string | null>()
  if (orgCode) {
    const orgSnap = await adminDb.collection('organisations').doc(orgCode).get()
    sm1UidByOrg.set(orgCode, (orgSnap.data()?.seniorManagerUid as string) || null)
  }

  const candidate: AudienceUserCandidate = {
    uid,
    email: typeof userData.email === 'string' ? userData.email : null,
    name: typeof userData.name === 'string' ? userData.name : null,
    role: typeof userData.role === 'string' ? userData.role : null,
    orgRole: typeof userData.orgRole === 'string' ? userData.orgRole : null,
    orgCode: orgCode || null,
    seniorManagerUid: typeof userData.seniorManagerUid === 'string' ? userData.seniorManagerUid : null,
    country:
      typeof userData.country === 'string' && userData.country.trim()
        ? userData.country.trim().toUpperCase()
        : null,
    plan: typeof userData.plan === 'string' ? userData.plan : 'free',
    subscriptionExpiresAt: userData.subscriptionExpiresAt ?? userData.planExpiresAt ?? null,
    subscriptionExpired: Boolean(userData.subscriptionExpired),
    active: userData.active !== false
  }

  const readIds = new Set<string>(
    Array.isArray(readStateSnap.data()?.readIds) ? readStateSnap.data()!.readIds : []
  )

  const items = activeBroadcasts
    .filter((b) => matchesBroadcastAudience(candidate, b.audience, sm1UidByOrg))
    .map((b) => {
      const content = resolveBroadcastContent(b, lang)
      return {
        id: `broadcast:${b.id}`,
        broadcastId: b.id,
        userId: uid,
        type: 'general' as const,
        title: content.title,
        message: content.message,
        link: b.ctaLink || '/dashboard',
        read: readIds.has(b.id),
        createdAt: b.createdAt,
        metadata: {
          category: b.category,
          priority: b.priority,
          senderName: content.senderLabel,
          officialTeam: true as const,
          ctaLabel: content.ctaLabel,
          showBanner: Boolean(b.showBanner)
        }
      }
    })

  return { items }
}

export async function markBroadcastRead(uid: string, broadcastId: string): Promise<void> {
  const { adminDb } = await import('@/lib/firebase-admin')
  const stateRef = adminDb.collection('userBroadcastState').doc(uid)
  const snap = await stateRef.get()
  const existingReadIds: string[] = Array.isArray(snap.data()?.readIds) ? snap.data()!.readIds : []

  if (existingReadIds.includes(broadcastId)) return

  // Keep bounded array (last 50 read broadcast IDs) to minimize document size
  const nextReadIds = [...existingReadIds.slice(-49), broadcastId]

  await Promise.all([
    stateRef.set(
      {
        readIds: nextReadIds,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    ),
    adminDb
      .collection('admin_broadcasts')
      .doc(broadcastId)
      .update({ readCount: FieldValue.increment(1) })
      .catch(() => {})
  ])
  invalidateBroadcastsCache()
}

export async function markAllBroadcastsRead(uid: string, broadcastIds: string[]): Promise<number> {
  if (broadcastIds.length === 0) return 0
  const { adminDb } = await import('@/lib/firebase-admin')
  const stateRef = adminDb.collection('userBroadcastState').doc(uid)
  const snap = await stateRef.get()
  const existingSet = new Set<string>(
    Array.isArray(snap.data()?.readIds) ? snap.data()!.readIds : []
  )

  const newlyRead = broadcastIds.filter((id) => !existingSet.has(id))
  if (newlyRead.length === 0) return 0

  const merged = Array.from(new Set([...existingSet, ...newlyRead])).slice(-50)
  await stateRef.set(
    {
      readIds: merged,
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  )

  await Promise.all(
    newlyRead.map((id) =>
      adminDb
        .collection('admin_broadcasts')
        .doc(id)
        .update({ readCount: FieldValue.increment(1) })
        .catch(() => {})
    )
  )
  invalidateBroadcastsCache()
  return newlyRead.length
}
