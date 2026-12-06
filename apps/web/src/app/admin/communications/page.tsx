'use client'

import { useState, useEffect, useCallback } from 'react'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'
import { ScIcon } from '@/components/ui/ScIcon'
import { LoadingState } from '@/components/feedback/index'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTranslation } from '@/providers/I18nProvider'
import { useToast } from '@/hooks/useToast'
import { SUPPORTED_COUNTRIES } from '@sales-companion/shared'
import {
  Megaphone,
  Tag,
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  Send,
  Users,
  Eye,
  Archive,
  BadgeCheck,
  Mail,
  Clock,
  CheckCircle2
} from 'lucide-react'

type BroadcastCategory = 'information' | 'promotion' | 'renewal' | 'maintenance' | 'action_required'
type BroadcastPriority = 'normal' | 'important' | 'urgent'

type BroadcastRecord = {
  id: string
  category: BroadcastCategory
  priority: BroadcastPriority
  titleFr: string
  titleEn: string
  messageFr: string
  messageEn: string
  ctaLabelFr?: string | null
  ctaLink?: string | null
  senderLabelFr: string
  status: 'active' | 'archived'
  showBanner?: boolean
  sendEmail?: boolean
  estimatedReach?: number
  readCount?: number
  emailSentCount?: number
  createdAt: string
  expiresAt?: string | null
  audience: {
    mode: 'all' | 'targeted'
    countries?: string[]
    roles?: string[]
    orgRoles?: string[]
    plans?: string[]
    orgCode?: string
    billingOwnersOnly?: boolean
    expiringWithinDays?: number | null
    freezeRecipients?: boolean
  }
}

type PreviewResult = {
  count: number
  sampleRecipients: Array<{
    uid: string
    name: string
    role: string
    country: string
    plan: string
  }>
}

type RenewalDryRunResult = {
  slot: 'morning' | 'evening'
  scannedUsers: number
  eligibleSent: number
  skippedAlreadySent: number
  skippedNonBilling: number
}

const CATEGORY_OPTIONS: Array<{
  value: BroadcastCategory
  labelFr: string
  labelEn: string
  defaultCtaLink: string
  defaultCtaFr: string
  defaultCtaEn: string
}> = [
  {
    value: 'information',
    labelFr: 'Information',
    labelEn: 'Information',
    defaultCtaLink: '/dashboard',
    defaultCtaFr: 'Accéder à mon espace',
    defaultCtaEn: 'Open workspace'
  },
  {
    value: 'promotion',
    labelFr: 'Offre & Promotion',
    labelEn: 'Promotion',
    defaultCtaLink: '/upgrade',
    defaultCtaFr: "Profiter de l'offre",
    defaultCtaEn: 'View offer'
  },
  {
    value: 'renewal',
    labelFr: 'Relance renouvellement',
    labelEn: 'Renewal reminder',
    defaultCtaLink: '/upgrade',
    defaultCtaFr: 'Renouveler mon abonnement',
    defaultCtaEn: 'Renew subscription'
  },
  {
    value: 'maintenance',
    labelFr: 'Maintenance',
    labelEn: 'Maintenance',
    defaultCtaLink: '/support',
    defaultCtaFr: 'En savoir plus',
    defaultCtaEn: 'Learn more'
  },
  {
    value: 'action_required',
    labelFr: 'Action requise',
    labelEn: 'Action required',
    defaultCtaLink: '/settings',
    defaultCtaFr: 'Mettre à jour',
    defaultCtaEn: 'Update now'
  }
]

function CategoryIcon({ category, size = 15 }: { category: BroadcastCategory; size?: number }) {
  switch (category) {
    case 'promotion':
      return <Tag size={size} className="text-[#1B7A3E] dark:text-emerald-400" />
    case 'renewal':
      return <RefreshCw size={size} className="text-amber-600 dark:text-amber-400" />
    case 'maintenance':
      return <AlertTriangle size={size} className="text-red-600 dark:text-red-400" />
    case 'action_required':
      return <ShieldAlert size={size} className="text-amber-600 dark:text-amber-400" />
    default:
      return <Megaphone size={size} className="text-[#2F5BEA]" />
  }
}

export default function AdminCommunicationsPage() {
  const { user } = useCurrentUser()
  const { lang } = useTranslation()
  const { pushToast } = useToast()
  const isEn = lang === 'en'

  const [category, setCategory] = useState<BroadcastCategory>('information')
  const [priority, setPriority] = useState<BroadcastPriority>('normal')
  const [titleFr, setTitleFr] = useState('')
  const [titleEn, setTitleEn] = useState('')
  const [messageFr, setMessageFr] = useState('')
  const [messageEn, setMessageEn] = useState('')
  const [ctaLabelFr, setCtaLabelFr] = useState('Accéder à mon espace')
  const [ctaLink, setCtaLink] = useState('/dashboard')
  const [showBanner, setShowBanner] = useState(false)
  const [sendEmail, setSendEmail] = useState(false)
  const [expiresAt, setExpiresAt] = useState('')

  // Ciblage d'audience
  const [audienceMode, setAudienceMode] = useState<'all' | 'targeted'>('all')
  const [selectedCountries, setSelectedCountries] = useState<string[]>([])
  const [selectedRoles, setSelectedRoles] = useState<string[]>([])
  const [selectedPlans, setSelectedPlans] = useState<string[]>([])
  const [orgCodeFilter, setOrgCodeFilter] = useState('')
  const [billingOwnersOnly, setBillingOwnersOnly] = useState(false)
  const [expiringWithinDays, setExpiringWithinDays] = useState('')
  const [freezeRecipients, setFreezeRecipients] = useState(true)

  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [broadcasts, setBroadcasts] = useState<BroadcastRecord[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [dryRunResult, setDryRunResult] = useState<RenewalDryRunResult | null>(null)
  const [dryRunLoading, setDryRunLoading] = useState(false)

  const buildAudience = useCallback(() => {
    if (audienceMode === 'all') {
      return { mode: 'all' as const }
    }
    const parsedDays = expiringWithinDays.trim() ? Number(expiringWithinDays.trim()) : null
    return {
      mode: 'targeted' as const,
      countries: selectedCountries.length > 0 ? selectedCountries : undefined,
      roles: selectedRoles.length > 0 ? selectedRoles : undefined,
      plans: selectedPlans.length > 0 ? selectedPlans : undefined,
      orgCode: orgCodeFilter.trim() || undefined,
      billingOwnersOnly: billingOwnersOnly || undefined,
      expiringWithinDays:
        parsedDays !== null && Number.isFinite(parsedDays) ? parsedDays : undefined,
      freezeRecipients
    }
  }, [
    audienceMode,
    selectedCountries,
    selectedRoles,
    selectedPlans,
    orgCodeFilter,
    billingOwnersOnly,
    expiringWithinDays,
    freezeRecipients
  ])

  const loadBroadcasts = useCallback(async () => {
    if (!user) return
    setLoadingList(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/admin/communications', {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data.broadcasts)) {
        setBroadcasts(data.broadcasts)
      }
    } catch (err) {
      console.error('[admin/communications] load error:', err)
    } finally {
      setLoadingList(false)
    }
  }, [user])

  useEffect(() => {
    void loadBroadcasts()
  }, [loadBroadcasts])

  const handleCategoryChange = (nextCategory: BroadcastCategory) => {
    setCategory(nextCategory)
    const meta = CATEGORY_OPTIONS.find((c) => c.value === nextCategory)
    if (meta) {
      setCtaLink(meta.defaultCtaLink)
      setCtaLabelFr(meta.defaultCtaFr)
    }

    // Réinitialiser tous les filtres précédents pour éviter toute fuite d'un mode à l'autre
    setSelectedCountries([])
    setSelectedRoles([])
    setSelectedPlans([])
    setOrgCodeFilter('')
    setBillingOwnersOnly(false)
    setExpiringWithinDays('')
    setFreezeRecipients(true)

    if (nextCategory === 'renewal') {
      setAudienceMode('targeted')
      setBillingOwnersOnly(true)
      setExpiringWithinDays('7')
      setPriority('important')
      setShowBanner(false)
    } else if (nextCategory === 'promotion') {
      setAudienceMode('targeted')
      setSelectedPlans(['free'])
      setPriority('normal')
      setShowBanner(false)
    } else if (nextCategory === 'maintenance') {
      setAudienceMode('all')
      setPriority('urgent')
      setShowBanner(true)
    } else {
      setAudienceMode('all')
      setPriority(nextCategory === 'action_required' ? 'important' : 'normal')
      setShowBanner(false)
    }
    setPreview(null)
  }

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value])
    setPreview(null)
  }

  const handlePreview = async () => {
    if (!user) return
    setPreviewLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/admin/communications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'preview',
          audience: buildAudience()
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur aperçu')
      setPreview(data)
    } catch (err) {
      pushToast({
        type: 'error',
        title: isEn ? 'Preview failed' : "Échec de l'aperçu",
        description: err instanceof Error ? err.message : undefined
      })
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !titleFr.trim() || !messageFr.trim()) return

    const builtAudience = buildAudience()
    if (builtAudience.mode === 'targeted') {
      const hasCriterion = Boolean(
        builtAudience.countries?.length ||
          builtAudience.roles?.length ||
          builtAudience.plans?.length ||
          builtAudience.orgCode ||
          builtAudience.billingOwnersOnly ||
          typeof builtAudience.expiringWithinDays === 'number'
      )
      if (!hasCriterion) {
        pushToast({
          type: 'warning',
          title: isEn ? 'Missing target filter' : 'Critère de ciblage requis',
          description: isEn
            ? 'Select at least one filter (country, role, plan...) or switch to All users.'
            : 'Sélectionnez au moins un filtre (pays, rôle, plan…) ou passez en Diffusion générale (Tous).'
        })
        return
      }
    }

    setSubmitting(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/admin/communications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          category,
          priority,
          titleFr: titleFr.trim(),
          titleEn: titleEn.trim() || undefined,
          messageFr: messageFr.trim(),
          messageEn: messageEn.trim() || undefined,
          ctaLabelFr: ctaLabelFr.trim() || null,
          ctaLink: ctaLink.trim() || null,
          audience: builtAudience,
          showBanner,
          sendEmail,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur envoi')

      pushToast({
        type: 'success',
        title: isEn ? 'Communication published' : 'Communication diffusée',
        description: `${data.broadcast?.estimatedReach ?? 0} ${
          isEn ? 'targeted recipient(s)' : 'destinataire(s) ciblé(s)'
        }`
      })

      setTitleFr('')
      setTitleEn('')
      setMessageFr('')
      setMessageEn('')
      setPreview(null)
      await loadBroadcasts()
    } catch (err) {
      pushToast({
        type: 'error',
        title: isEn ? 'Error' : 'Erreur',
        description: err instanceof Error ? err.message : undefined
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleArchive = async (id: string) => {
    if (!user) return
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/admin/communications', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ id })
      })
      if (!res.ok) throw new Error('Archivage impossible')
      setBroadcasts((prev) => prev.map((b) => (b.id === id ? { ...b, status: 'archived' } : b)))
      pushToast({
        type: 'success',
        title: isEn ? 'Announcement archived' : 'Annonce archivée'
      })
    } catch (err) {
      pushToast({
        type: 'error',
        title: isEn ? 'Error' : 'Erreur',
        description: err instanceof Error ? err.message : undefined
      })
    }
  }

  const handleDryRunRenewal = async (slot: 'morning' | 'evening') => {
    if (!user) return
    setDryRunLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/admin/communications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'trigger_renewal_check',
          slot,
          dryRun: true
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Simulation échouée')
      setDryRunResult(data.summary)
    } catch (err) {
      pushToast({
        type: 'error',
        title: isEn ? 'Simulation failed' : 'Simulation échouée',
        description: err instanceof Error ? err.message : undefined
      })
    } finally {
      setDryRunLoading(false)
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 pb-12">
        <PageHeader
          title={isEn ? 'Team Communications' : 'Communications Équipe SC 2.0'}
          subtitle={
            isEn
              ? 'Broadcast categorized announcements to all users or targeted billing owners (SM1 & independents).'
              : "Diffusez des annonces catégorisées au nom de « L'équipe Sales Companion 2.0 » et pilotez les relances d'abonnement."
          }
        />

        {/* Carte d'identité officielle + Automate de renouvellement */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-card p-4 shadow-elevation-1 flex items-center gap-3.5">
            <ScIcon size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] font-semibold text-foreground">
                  {isEn ? 'The Sales Companion 2.0 Team' : "L'équipe Sales Companion 2.0"}
                </span>
                <BadgeCheck size={16} className="text-[#1B7A3E] dark:text-emerald-400 shrink-0" />
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                {isEn
                  ? 'Single master-document broadcasts with compact per-user read tracking.'
                  : 'Stockage sobre (1 document maître par campagne, suivi de lecture regroupé par utilisateur).'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-elevation-1 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <Clock size={15} className="text-amber-500" />
                <span>
                  {isEn
                    ? 'Automated Renewal Reminders (SM1 & Independents)'
                    : 'Relances automatiques de renouvellement (SM1 & Indépendants)'}
                </span>
              </div>
            </div>
            <p className="text-[12px] text-muted-foreground">
              {isEn
                ? 'J-7 (08:00 UTC), then twice daily J-3 → J-0 (08:00 & 16:00 UTC). Enterprise accounts notify only SM1.'
                : 'J-7 (08h00 UTC), puis 2x/jour de J-3 à J-0 (08h00 & 16h00 UTC). En Entreprise, seul le SM1 est notifié.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-compact-btn="true"
                disabled={dryRunLoading}
                onClick={() => void handleDryRunRenewal('morning')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-[12px] font-semibold text-foreground hover:bg-secondary/80 cursor-pointer disabled:opacity-50"
              >
                <Eye size={13} />
                <span>{isEn ? 'Simulate Morning (08h UTC)' : 'Simuler Matin (08h UTC)'}</span>
              </button>
              <button
                type="button"
                data-compact-btn="true"
                disabled={dryRunLoading}
                onClick={() => void handleDryRunRenewal('evening')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-[12px] font-semibold text-foreground hover:bg-secondary/80 cursor-pointer disabled:opacity-50"
              >
                <Eye size={13} />
                <span>{isEn ? 'Simulate Evening (16h UTC)' : 'Simuler Soir (16h UTC)'}</span>
              </button>
              {dryRunResult && (
                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1B7A3E] dark:text-emerald-400">
                  <CheckCircle2 size={13} />
                  <span>
                    {dryRunResult.eligibleSent} éligible(s) / {dryRunResult.scannedUsers} en fenêtre
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Formulaire de création de communication */}
        <form
          onSubmit={handleSend}
          className="rounded-xl border border-border bg-card p-5 shadow-elevation-1 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <h2 className="text-[15px] font-semibold text-foreground flex items-center gap-2">
              <Megaphone size={17} className="text-[#2F5BEA]" />
              <span>{isEn ? 'New Official Communication' : 'Nouvelle communication officielle'}</span>
            </h2>
          </div>

          {/* Catégories */}
          <div>
            <label className="block text-[12px] font-semibold text-muted-foreground mb-2">
              {isEn ? 'Category' : 'Catégorie du message'}
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_OPTIONS.map((opt) => {
                const active = category === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-compact-btn="true"
                    onClick={() => handleCategoryChange(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-all cursor-pointer ${
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-secondary/50 text-foreground hover:bg-secondary'
                    }`}
                  >
                    <CategoryIcon category={opt.value} size={13} />
                    <span>{isEn ? opt.labelEn : opt.labelFr}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Titres et messages FR / EN */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-semibold text-foreground mb-1">
                Titre (Français) *
              </label>
              <input
                type="text"
                required
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                placeholder="Ex : Nouvelle offre de lancement -30%"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-foreground mb-1">
                Title (English, optionnel)
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Fallback automatique sur le titre FR si vide"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-semibold text-foreground mb-1">
                Message (Français) *
              </label>
              <textarea
                required
                rows={4}
                value={messageFr}
                onChange={(e) => setMessageFr(e.target.value)}
                placeholder="Rédigez le contenu officiel envoyé aux utilisateurs..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-foreground mb-1">
                Message (English, optionnel)
              </label>
              <textarea
                rows={4}
                value={messageEn}
                onChange={(e) => setMessageEn(e.target.value)}
                placeholder="Fallback automatique sur le message FR si vide"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* CTA & Expiration */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-muted-foreground mb-1">
                Libellé bouton CTA
              </label>
              <input
                type="text"
                value={ctaLabelFr}
                onChange={(e) => setCtaLabelFr(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-muted-foreground mb-1">
                Lien CTA
              </label>
              <input
                type="text"
                value={ctaLink}
                onChange={(e) => setCtaLink(e.target.value)}
                placeholder="/upgrade"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-muted-foreground mb-1">
                Priorité
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as BroadcastPriority)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              >
                <option value="normal">Normale</option>
                <option value="important">Importante</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-muted-foreground mb-1">
                Expiration (optionnelle)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Ciblage */}
          <div className="rounded-xl border border-border bg-secondary/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <Users size={15} className="text-primary" />
                <span>{isEn ? 'Target Audience' : 'Ciblage des destinataires'}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() => {
                    setAudienceMode('all')
                    setPreview(null)
                  }}
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold border cursor-pointer ${
                    audienceMode === 'all'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border'
                  }`}
                >
                  {isEn ? 'All users (Broadcast)' : 'Diffusion générale (Tous)'}
                </button>
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() => {
                    setAudienceMode('targeted')
                    setPreview(null)
                  }}
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold border cursor-pointer ${
                    audienceMode === 'targeted'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border'
                  }`}
                >
                  {isEn ? 'Targeted segment' : 'Ciblage précis'}
                </button>
              </div>
            </div>

            {audienceMode === 'targeted' && (
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                    Pays
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {SUPPORTED_COUNTRIES.map((c) => {
                      const active = selectedCountries.includes(c.code)
                      return (
                        <button
                          key={c.code}
                          type="button"
                          data-compact-btn="true"
                          onClick={() => toggleItem(selectedCountries, c.code, setSelectedCountries)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground'
                          }`}
                        >
                          {c.code} · {isEn ? c.nameEn : c.name}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                      Rôles
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'independent', label: 'Indépendant' },
                        { id: 'manager', label: 'Manager (SM / TM)' },
                        { id: 'member', label: 'Commercial' },
                        { id: 'support_agent', label: 'Agent Support' }
                      ].map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          data-compact-btn="true"
                          onClick={() => toggleItem(selectedRoles, r.id, setSelectedRoles)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                            selectedRoles.includes(r.id)
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                      Plans
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {['free', 'starter', 'pro', 'enterprise'].map((p) => (
                        <button
                          key={p}
                          type="button"
                          data-compact-btn="true"
                          onClick={() => toggleItem(selectedPlans, p, setSelectedPlans)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase cursor-pointer ${
                            selectedPlans.includes(p)
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Code Organisation (optionnel)
                    </label>
                    <input
                      type="text"
                      value={orgCodeFilter}
                      onChange={(e) => {
                        setOrgCodeFilter(e.target.value)
                        setPreview(null)
                      }}
                      placeholder="Ex : SC-CM-GE9GQ"
                      className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-[12px] text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                      Expire dans ≤ X jours
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={expiringWithinDays}
                      onChange={(e) => {
                        setExpiringWithinDays(e.target.value)
                        setPreview(null)
                      }}
                      placeholder="Ex : 7"
                      className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-[12px] text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[12px] font-semibold text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={billingOwnersOnly}
                      onChange={(e) => {
                        setBillingOwnersOnly(e.target.checked)
                        setPreview(null)
                      }}
                    />
                    <span>Payeurs uniquement (SM1 + Indépendants)</span>
                  </label>
                </div>

                <label className="flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-[12px] text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={freezeRecipients}
                    onChange={(e) => setFreezeRecipients(e.target.checked)}
                  />
                  <span>
                    <strong className="font-semibold">
                      {isEn
                        ? 'Lock exact recipients at send time (recommended)'
                        : "Figer les destinataires exacts à l'envoi (recommandé)"}
                    </strong>
                    <span className="block text-[11px] text-muted-foreground">
                      {isEn
                        ? 'Only users matching the criteria right now will see this message — prevents future users from entering the target later.'
                        : "Seuls les utilisateurs correspondant au moment de l'envoi verront l'annonce — empêche d'autres comptes d'entrer dans le ciblage les jours suivants."}
                    </span>
                  </span>
                </label>
              </div>
            )}

            {/* Aperçu de la portée */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => void handlePreview()}
                disabled={previewLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-[12px] font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-50"
              >
                <Eye size={14} />
                <span>
                  {previewLoading
                    ? isEn
                      ? 'Calculating...'
                      : 'Calcul en cours...'
                    : isEn
                      ? 'Preview target reach'
                      : 'Calculer la portée'}
                </span>
              </button>

              {preview && (
                <div className="text-[12px] font-semibold text-primary">
                  {preview.count} {isEn ? 'recipient(s) matched' : 'destinataire(s) ciblé(s)'}
                  {preview.sampleRecipients.length > 0 && (
                    <span className="ml-2 font-normal text-muted-foreground">
                      (ex : {preview.sampleRecipients.map((r) => `${r.name} [${r.country}]`).join(', ')})
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Options d'envoi & Validation */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBanner}
                  onChange={(e) => setShowBanner(e.target.checked)}
                />
                <span>Afficher en priorité élevée</span>
              </label>

              <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                />
                <Mail size={14} className="text-muted-foreground" />
                <span>Envoyer aussi par e-mail (Brevo/SendGrid)</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-sm hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              <Send size={14} />
              <span>
                {submitting
                  ? isEn
                    ? 'Publishing...'
                    : 'Diffusion...'
                  : isEn
                    ? 'Publish Communication'
                    : 'Diffuser maintenant'}
              </span>
            </button>
          </div>
        </form>

        {/* Historique des communications */}
        <div className="rounded-xl border border-border bg-card p-5 shadow-elevation-1 space-y-3">
          <h3 className="text-[14px] font-semibold text-foreground">
            {isEn ? 'Broadcast History' : 'Historique des communications officielles'}
          </h3>

          {loadingList ? (
            <LoadingState variant="list" rows={4} />
          ) : broadcasts.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">
              Aucune communication enregistrée pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-border/70">
              {broadcasts.map((b) => (
                <div
                  key={b.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CategoryIcon category={b.category} size={14} />
                      <span className="text-[13.5px] font-semibold text-foreground">
                        {b.titleFr}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          b.status === 'active'
                            ? 'bg-emerald-500/15 text-[#047857] dark:text-emerald-400'
                            : 'bg-secondary text-muted-foreground'
                        }`}
                      >
                        {b.status === 'active' ? 'Active' : 'Archivée'}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {b.audience.mode === 'all'
                          ? 'Tous'
                          : b.audience.freezeRecipients
                            ? 'Ciblé · Figé'
                            : 'Ciblé · Dynamique'}{' '}
                        · {b.estimatedReach ?? 0} dest. · {b.readCount ?? 0} lu(s)
                        {b.emailSentCount ? ` · ${b.emailSentCount} email(s)` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-muted-foreground line-clamp-2">
                      {b.messageFr}
                    </p>
                  </div>

                  {b.status === 'active' && (
                    <button
                      type="button"
                      data-compact-btn="true"
                      onClick={() => void handleArchive(b.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-[12px] font-semibold text-foreground hover:bg-secondary/80 cursor-pointer shrink-0"
                    >
                      <Archive size={13} />
                      <span>{isEn ? 'Archive' : 'Archiver'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}
