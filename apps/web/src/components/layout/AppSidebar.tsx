'use client'

import { useState, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { routes } from '@/constants/routes'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useProspectingCountry } from '@/hooks/useProspectingCountry'
import { SidebarLink } from './SidebarLink'
import { SidebarCrossCountry } from './SidebarCrossCountry'
import { useAuthActions } from '@/features/auth/hooks/useAuthActions'
import { useToast } from '@/hooks/useToast'
import { usePipelineStats } from '@/features/pipeline/hooks/usePipelineStats'
import {
  Search,
  BarChart2,
  MessageSquare,
  Bookmark,
  WifiOff,
  Users,
  Settings,
  LayoutDashboard,
  UserCheck,
  Building2,
  Upload,
  Headphones,
  Activity,
  Sliders,
  LogOut,
  MapPin,
  Filter,
  Moon,
  Sun,
  CreditCard,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  AlertTriangle,
  RefreshCw
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from '@/providers/I18nProvider'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { GEOGRAPHY } from '@sales-companion/shared'
import { isMobileRuntime, isMobileExperience } from '@/lib/runtime'
import { ScIcon } from '@/components/ui/ScIcon'
import { getRoleDisplayLabel, getRoleBadgeStyle } from '@/lib/role-labels'

// ── Indicateur & bascule du mode hors connexion dans la sidebar ───────────────
function OfflineModeIndicator() {
  const {
    isOnline,
    isManualOffline,
    isChecking,
    wasOffline,
    dismissReconnected,
    toggleManualOffline
  } = useNetworkStatus()
  const { t } = useTranslation()
  const { pushToast } = useToast()

  if (!isMobileRuntime()) return null

  const handleToggle = () => {
    toggleManualOffline()
    if (isOnline && !isManualOffline) {
      pushToast({
        type: 'info',
        title: 'Mode hors connexion activé',
        description: "L'application bascule sur les données en cache local."
      })
    } else {
      pushToast({
        type: 'success',
        title: 'Mode en ligne rétabli',
        description: "L'application se reconnecte et synchronise avec le réseau."
      })
    }
  }

  // ── Reconnexion : bannière flash ──────────────────────────────────────────
  if (wasOffline && isOnline) {
    return (
      <div
        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-[13px] rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium shadow-sm cursor-pointer"
        onClick={dismissReconnected}
        title="Cliquer pour fermer"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(34,197,94,0.8)] animate-pulse shrink-0" />
        <Activity size={15} strokeWidth={2} className="shrink-0" />
        <span className="flex-1">Connexion rétablie</span>
        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wider bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
          En ligne
        </span>
      </div>
    )
  }

  // ── Vérification en cours ──────────────────────────────────────────────────
  const dot = !isOnline ? (
    // Offline (automatique ou manuel) — voyant ambre animé
    <span className="h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)] animate-pulse shrink-0" />
  ) : isChecking ? (
    // En ligne mais en train de vérifier — voyant bleu clignotant
    <span className="h-2 w-2 rounded-full bg-blue-400 shadow-[0_0_6px_rgba(96,165,250,0.7)] animate-pulse shrink-0" />
  ) : (
    // En ligne stable — voyant vert fixe
    <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_4px_rgba(34,197,94,0.5)] shrink-0" />
  )

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`group flex w-full items-center justify-between px-3 py-2.5 text-[13px] rounded-lg border transition-all duration-200 cursor-pointer text-left ${
        !isOnline
          ? 'bg-amber-500/10 dark:bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400 font-medium shadow-sm'
          : 'bg-transparent hover:bg-secondary/60 border-transparent text-muted-foreground hover:text-foreground'
      }`}
      title={
        !isOnline
          ? isManualOffline
            ? 'Mode hors connexion simulé – cliquer pour repasser en ligne'
            : 'Hors connexion détecté automatiquement – cliquer pour forcer le mode en ligne'
          : 'Connexion active – cliquer pour simuler le mode hors connexion'
      }
    >
      <div className="flex items-center gap-2.5">
        {dot}
        <WifiOff size={16} strokeWidth={1.8} className="shrink-0" />
        <span>{t('sidebar.offlineMode')}</span>
      </div>

      <span
        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wider transition-colors ${
          !isOnline
            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
            : isChecking
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
        }`}
      >
        {!isOnline
          ? isManualOffline
            ? 'Simulé'
            : 'Hors ligne'
          : isChecking
            ? 'Vérif…'
            : 'En ligne'}
      </span>
    </button>
  )
}

const REGION_KEYS: Record<string, string> = {
  Adamaoua: 'adamaoua',
  Centre: 'centre',
  Est: 'est',
  'Extrême-Nord': 'extremeNord',
  Littoral: 'littoral',
  Nord: 'nord',
  'Nord-Ouest': 'nordOuest',
  Ouest: 'ouest',
  Sud: 'sud',
  'Sud-Ouest': 'sudOuest'
}
const SECTORS = [
  'Commerce',
  'BTP & Construction',
  'Industrie manufacturière',
  'Agriculture & Agroalimentaire',
  'Services & Conseil',
  'Transport & Logistique',
  'Hôtellerie & Restauration',
  'Santé',
  'Éducation & Formation',
  'Technologies & Numérique',
  'Finance & Assurance',
  'Énergie & Mines'
]
const SECTOR_KEYS: Record<string, string> = {
  Commerce: 'commerce',
  'BTP & Construction': 'btp',
  'Industrie manufacturière': 'industrie',
  'Agriculture & Agroalimentaire': 'agro',
  'Services & Conseil': 'services',
  'Transport & Logistique': 'transport',
  'Hôtellerie & Restauration': 'hotellerie',
  Santé: 'sante',
  'Éducation & Formation': 'education',
  'Technologies & Numérique': 'tech',
  'Finance & Assurance': 'finance',
  'Énergie & Mines': 'energie'
}
import {
  findNearestGeoZone,
  getPrimaryGeoZonesForCountry,
  isWithinCountryBounds,
  type GeoZone
} from '@/lib/geo-zones'
import { requestUserPosition } from '@/lib/geolocation'

// ── Section label separator ─────────────────────────────────────────────
function SectionLabel({ children, collapsed }: { children: string; collapsed?: boolean }) {
  if (collapsed) return null
  return (
    <div className="px-3 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[.09em] text-muted-foreground select-none">
      {children}
    </div>
  )
}

function SectionDivider({ collapsed }: { collapsed?: boolean }) {
  return <hr className={`my-2 border-0 border-t border-border/60 ${collapsed ? 'mx-1' : ''}`} />
}

export function AppSidebar({
  isMobile = false,
  onCloseAction
}: {
  isMobile?: boolean
  onCloseAction?: () => void
}) {
  const { user } = useCurrentUser()
  const { logout } = useAuthActions()
  const { pushToast } = useToast()
  const router = useRouter()
  const pathname = usePathname()

  const [isCollapsed, setIsCollapsed] = useState(false)
  const isNavCollapsed = !isMobile && isCollapsed

  const [radius, setRadius] = useState('10 km')
  const [region, setRegion] = useState('')
  const [city, setCity] = useState('')
  const [sector, setSector] = useState('')
  const [geoState, setGeoState] = useState<'idle' | 'loading' | 'done'>('idle')
  const [geoErrorReason, setGeoErrorReason] = useState<
    null | 'unsupported' | 'denied' | 'unavailable' | 'out_of_country'
  >(null)

  const { theme, setTheme, resolvedTheme } = useTheme()
  const { t, lang, setLang } = useTranslation()
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  // Écoute de l'événement global de réinitialisation de recherche
  useEffect(() => {
    const handleReset = () => {
      setRegion('')
      setCity('')
      setSector('')
      setGeoState('idle')
      setGeoErrorReason(null)
    }
    window.addEventListener('sc_search_reset', handleReset)
    return () => window.removeEventListener('sc_search_reset', handleReset)
  }, [])
  const isDark = mounted ? (resolvedTheme || theme) === 'dark' : false

  // Pipeline stats for badge
  const pipelineStats = usePipelineStats()
  const totalPipeline = pipelineStats.data
    ? (pipelineStats.data.prospection ?? 0) +
      (pipelineStats.data.negotiation ?? 0) +
      (pipelineStats.data.conclusion ?? 0)
    : 0

  function applyFilters(overrides: { region?: string; sector?: string; city?: string } = {}) {
    const r = overrides.region ?? region
    const s = overrides.sector ?? sector
    const c = overrides.city !== undefined ? overrides.city : city
    const params = new URLSearchParams()
    if (r) params.set('region', r)
    if (s) params.set('sector', s)
    if (c) params.set('city', c)
    const dest = `/search${params.toString() ? '?' + params.toString() : ''}`
    router.push(dest)
    onCloseAction?.()
  }

  const prospectingCountry = useProspectingCountry()

  function navigateAroundCoordinates(latitude: number, longitude: number, zone: GeoZone) {
    setRegion(zone.region)
    setCity(zone.city)
    setGeoState('done')
    setGeoErrorReason(null)

    const rValue = radius === 'National' ? 50000 : parseInt(radius, 10) * 1000
    const params = new URLSearchParams()
    params.set('lat', latitude.toString())
    params.set('lng', longitude.toString())
    params.set('radius', rValue.toString())
    params.set('region', zone.region)
    params.set('city', zone.city)
    if (sector) params.set('sector', sector)
    // Timestamp anti-cache : garantit que Next.js navigue et que React Query
    // déclenche un nouveau fetch même si lat/lng sont identiques au précédent.
    params.set('ts', Date.now().toString())

    router.push(`/search?${params.toString()}`)
    onCloseAction?.()
  }

  async function handleLocateMe() {
    setGeoErrorReason(null)
    setGeoState('loading')

    const res = await requestUserPosition()
    if (!res.ok) {
      setGeoState('idle')
      setGeoErrorReason(res.reason)
      return
    }

    const { latitude, longitude } = res
    if (!isWithinCountryBounds(latitude, longitude, prospectingCountry)) {
      setGeoState('idle')
      setGeoErrorReason('out_of_country')
      return
    }

    const z = findNearestGeoZone(latitude, longitude, prospectingCountry)
    navigateAroundCoordinates(latitude, longitude, z)
  }

  if (!user) return null

  const geography = GEOGRAPHY[prospectingCountry] ?? GEOGRAPHY.CM!

  const handleLogout = async () => {
    try {
      const mobileTarget = isMobileExperience()
      await logout()
      pushToast({ type: 'success', title: t('sidebar.logoutSuccess') })
      if (onCloseAction) onCloseAction()
      if (mobileTarget) {
        window.location.replace(routes.welcome)
      }
    } catch {
      pushToast({ type: 'error', title: t('sidebar.logoutError') })
    }
  }

  const content = (
    <div
      className={`flex h-full w-full min-w-0 flex-col gap-1 overflow-y-auto ${
        isNavCollapsed ? 'px-1.5 py-3' : 'px-3 py-4'
      } ${isMobile ? 'border-none' : 'border-r border-border/70'}`}
      style={{
        backgroundColor: 'var(--card, #ffffff)'
      }}
    >
      {/* ── Desktop Collapse/Expand Header ── */}
      {!isMobile && (
        <div
          className={`mb-1 flex items-center ${
            isNavCollapsed ? 'justify-center' : 'justify-between'
          } px-1`}
        >
          {!isNavCollapsed && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
              Menu
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer shadow-2xs"
            title={
              isNavCollapsed
                ? lang === 'en'
                  ? 'Expand sidebar'
                  : 'Agrandir le menu'
                : lang === 'en'
                  ? 'Collapse sidebar'
                  : 'Réduire le menu'
            }
          >
            {isNavCollapsed ? (
              <PanelLeftOpen size={15} strokeWidth={1.75} />
            ) : (
              <PanelLeftClose size={15} strokeWidth={1.75} />
            )}
          </button>
        </div>
      )}

      {/* ── CONDITIONAL RENDER ACCORDING TO ROLE ─────────────────── */}
      {user.role === 'support_agent' ? (
        <>
          <SectionLabel collapsed={isNavCollapsed}>{t('sidebar.crmSection')}</SectionLabel>
          <SidebarLink href="/crm" label={t('sidebar.crmClients')} icon={Users} collapsed={isNavCollapsed} />
          <SidebarLink href="/team" label={t('sidebar.imports')} icon={Upload} collapsed={isNavCollapsed} />
          {!isNavCollapsed && <SidebarCrossCountry onCloseAction={onCloseAction} />}
        </>
      ) : (
        <>
          {/* ── Filtres rapides (Commerciaux terrain & Indépendants) ────── */}
          {user.role !== 'manager' && !isNavCollapsed && (
            <>
              <SectionLabel collapsed={isNavCollapsed}>{t('sidebar.quickFilters')}</SectionLabel>

              {/* Région */}
              <div className="px-2.5 py-0.5">
                <label className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <MapPin size={12} /> {t('sidebar.region')}
                </label>
                <select
                  value={region}
                  onChange={(e) => {
                    setRegion(e.target.value)
                    setCity('')
                  }}
                  className="h-8 w-full rounded-lg border border-border bg-background px-2 text-[12px] text-foreground outline-none"
                >
                  <option value="">{t('sidebar.allRegions')}</option>
                  {geography.regions.map((r) => (
                    <option key={r} value={r}>
                      {REGION_KEYS[r] ? t(`regions.${REGION_KEYS[r]}` as `regions.${string}`) : r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Ville */}
              {region && (
                <div className="px-2.5 py-0.5">
                  <label className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <MapPin size={12} /> {t('sidebar.city')}
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="h-8 w-full rounded-lg border border-border bg-background px-2 text-[12px] text-foreground outline-none"
                  >
                    <option value="">{t('sidebar.allCities')}</option>
                    {geography.citiesByRegion[region]?.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Secteur */}
              <div className="px-2.5 py-0.5">
                <label className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Filter size={12} /> {t('sidebar.sector')}
                </label>
                <select
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className="h-8 w-full rounded-lg border border-border bg-background px-2 text-[12px] text-foreground outline-none"
                >
                  <option value="">{t('sidebar.allSectors')}</option>
                  {SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {t(`sectors.${SECTOR_KEYS[s]}` as `sectors.${string}`)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Buttons */}
              <div className="flex flex-col gap-1.5 px-2.5 py-1">
                <button
                  onClick={() => applyFilters()}
                  className="flex h-[34px] items-center justify-center gap-1.5 rounded-lg bg-primary text-[12px] font-bold text-primary-foreground transition-all duration-150 hover:bg-primary/90"
                >
                  <Search size={13} /> {t('sidebar.search')}
                </button>

                <button
                  onClick={handleLocateMe}
                  disabled={geoState === 'loading'}
                  className={`flex h-[34px] items-center justify-center gap-1.5 rounded-lg border border-primary/30 text-[12px] font-semibold text-primary transition-all duration-150 ${geoState === 'done' ? 'bg-primary/10' : 'bg-transparent'} ${geoState === 'loading' ? 'cursor-wait' : 'cursor-pointer hover:bg-primary/5'}`}
                >
                  <MapPin size={13} />
                  {geoState === 'loading' ? (
                    t('sidebar.detecting')
                  ) : geoState === 'done' ? (
                    <span className="flex items-center gap-1">
                      {t('sidebar.aroundMe')}
                      <Check size={12} strokeWidth={2.5} />
                    </span>
                  ) : (
                    t('sidebar.aroundMe')
                  )}
                </button>

                <div className="flex items-center justify-between px-0.5 text-[12px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Filter size={11} /> {t('sidebar.radius')}
                  </span>
                  <select
                    value={radius}
                    onChange={(e) => setRadius(e.target.value)}
                    className="rounded-md border border-border bg-transparent px-1.5 py-0.5 text-[11px] text-foreground outline-none"
                  >
                    <option className="bg-popover text-foreground">5 km</option>
                    <option className="bg-popover text-foreground">10 km</option>
                    <option className="bg-popover text-foreground">50 km</option>
                    <option className="bg-popover text-foreground">National</option>
                  </select>
                </div>

                {/* Aide contextuelle & repli 1-tap par ville si GPS bloqué / hors zone */}
                {geoErrorReason && (
                  <div className="mt-1 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] leading-snug text-foreground">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-start gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                        <span>
                          {geoErrorReason === 'denied'
                            ? lang === 'en'
                              ? 'Location permission blocked'
                              : 'Localisation bloquée'
                            : geoErrorReason === 'out_of_country'
                              ? lang === 'en'
                                ? 'Position outside active country'
                                : 'Position hors du pays actif'
                              : geoErrorReason === 'unsupported'
                                ? lang === 'en'
                                  ? 'Geolocation unsupported'
                                  : 'Géolocalisation indisponible'
                                : lang === 'en'
                                  ? 'GPS signal unavailable'
                                  : 'Signal GPS indisponible'}
                        </span>
                      </div>
                      <button
                        type="button"
                        data-compact-btn="true"
                        onClick={() => setGeoErrorReason(null)}
                        aria-label={lang === 'en' ? 'Close' : 'Fermer'}
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>

                    <p className="mt-1 text-[10.5px] text-muted-foreground">
                      {geoErrorReason === 'denied'
                        ? lang === 'en'
                          ? 'Enable Location in your app/site permissions and turn on device GPS, or pick a hub below:'
                          : 'Activez la localisation dans les paramètres de l’app/site et le GPS du téléphone, ou choisissez un pôle :'
                        : geoErrorReason === 'out_of_country'
                          ? lang === 'en'
                            ? 'Your current GPS coordinates are outside this country. Pick a local hub below:'
                            : 'Votre GPS est hors de ce pays. Choisissez un pôle ci-dessous :'
                          : lang === 'en'
                            ? 'Could not lock your position. Retry or pick a local hub:'
                            : 'Impossible de fixer votre position. Réessayez ou choisissez un pôle :'}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1">
                      {getPrimaryGeoZonesForCountry(prospectingCountry, 4).map((zone) => (
                        <button
                          key={`${zone.country}-${zone.city}`}
                          type="button"
                          data-compact-btn="true"
                          onClick={() => navigateAroundCoordinates(zone.lat, zone.lng, zone)}
                          className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-card px-2 py-1 text-[10.5px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          <MapPin size={10} />
                          <span>{zone.city}</span>
                        </button>
                      ))}
                      {geoErrorReason !== 'unsupported' && (
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => void handleLocateMe()}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[10.5px] font-semibold text-foreground hover:bg-secondary/80 cursor-pointer"
                        >
                          <RefreshCw size={10} />
                          <span>{lang === 'en' ? 'Retry' : 'Réessayer'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <SectionDivider collapsed={isNavCollapsed} />
            </>
          )}

          {/* ── P4 – Section: Outils Principaux ─────────────────────────── */}
          <SectionLabel collapsed={isNavCollapsed}>{t('sidebar.prospection')}</SectionLabel>
          <SidebarLink href={routes.search} label={t('sidebar.searchProspects')} icon={Search} collapsed={isNavCollapsed} />
          {user.role !== 'admin' && (
            <SidebarLink
              href={routes.pipeline}
              label={t('sidebar.pipeline')}
              icon={BarChart2}
              badge={totalPipeline > 0 ? totalPipeline : undefined}
              collapsed={isNavCollapsed}
            />
          )}
          {user.role === 'manager' && user.orgRole === 'team_manager' && (
            <SidebarLink
              href={routes.clients}
              label={t('sidebar.clientDatabase')}
              icon={Users}
              collapsed={isNavCollapsed}
            />
          )}
          <SidebarLink href={routes.saved} label={t('sidebar.savedSearches')} icon={Bookmark} collapsed={isNavCollapsed} />
          {!isNavCollapsed && <SidebarCrossCountry onCloseAction={onCloseAction} />}
          {user.role === 'independent' && (
            <SidebarLink
              href={routes.importProspects}
              label={t('sidebar.importProspects')}
              icon={Upload}
              collapsed={isNavCollapsed}
              onClick={(e) => {
                if (user.plan === 'free') {
                  e.preventDefault()
                  router.push(
                    `${routes.upgrade}?redirect=${encodeURIComponent(routes.importProspects)}`
                  )
                }
              }}
            />
          )}
          <SidebarLink href={routes.support} label={t('sidebar.support')} icon={MessageSquare} collapsed={isNavCollapsed} />

          {/* Indicateur Offline – actif automatiquement si hors connexion */}
          {!isNavCollapsed && <OfflineModeIndicator />}
        </>
      )}

      {/* ── P4 – Section: Équipe (Manager uniquement) ─────────────── */}
      {user.role === 'manager' && (
        <>
          <SectionDivider collapsed={isNavCollapsed} />
          <SectionLabel collapsed={isNavCollapsed}>
            {user.orgRole === 'executive' ? 'SEGMENT' : t('sidebar.team')}
          </SectionLabel>
          {user.orgRole === 'senior_manager' || user.orgRole === 'executive' ? (
            <>
              {/* Senior Manager : Gestion de l'Organisation (exclu pour la Direction/Executive qui a un rôle purement stratégique) */}
              {user.orgRole !== 'executive' && (
                <SidebarLink
                  href={routes.team}
                  label={t('sidebar.orgManagement')}
                  icon={Building2}
                  collapsed={isNavCollapsed}
                  onClick={(e) => {
                    if (user.plan === 'free') {
                      e.preventDefault()
                      router.push('/upgrade?redirect=' + encodeURIComponent(routes.team))
                    }
                  }}
                />
              )}
              <SidebarLink
                href={routes.dashboard}
                label={
                  user.orgRole === 'executive'
                    ? lang === 'en'
                      ? 'Segment Dashboard'
                      : 'Dashboard Segment'
                    : t('sidebar.orgDashboard')
                }
                icon={LayoutDashboard}
                collapsed={isNavCollapsed}
                onClick={(e) => {
                  if (user.plan === 'free') {
                    e.preventDefault()
                    router.push('/upgrade?redirect=' + encodeURIComponent(routes.dashboard))
                  }
                }}
              />
            </>
          ) : (
            <>
              {/* Team Manager : Gestion d'équipe terrain + Tableau de bord personnel */}
              <SidebarLink
                href={routes.team}
                label={t('sidebar.teamManagement')}
                icon={Users}
                collapsed={isNavCollapsed}
                onClick={(e) => {
                  if (user.plan === 'free') {
                    e.preventDefault()
                    pushToast({
                      type: 'error',
                      title: 'Gestion d’équipe verrouillée',
                      description:
                        'Le plan actuel de votre organisation ne vous permet pas de gérer l’équipe. Veuillez contacter votre Coordinateur pour la mise à niveau.'
                    })
                  }
                }}
              />
              <SidebarLink
                href={routes.reporting}
                label={t('sidebar.teamDashboard')}
                icon={BarChart2}
                collapsed={isNavCollapsed}
              />
            </>
          )}
        </>
      )}

      {/* ── P4 – Section: Paramètres ────────────────────────────────── */}
      <SectionDivider collapsed={isNavCollapsed} />
      <SectionLabel collapsed={isNavCollapsed}>{t('sidebar.account')}</SectionLabel>
      <SidebarLink href={routes.settings} label={t('sidebar.settings')} icon={Settings} collapsed={isNavCollapsed} />

      {!isNavCollapsed ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
          {/* Sélecteur de langue : EN | FR avec langue active en surbrillance */}
          <div
            className="flex flex-1 items-center rounded-lg border border-border/80 bg-secondary/60 p-0.5 text-xs"
            role="group"
            aria-label={lang === 'en' ? 'Language selector' : 'Sélecteur de langue'}
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`flex-1 flex items-center justify-center py-1 text-[11px] rounded-md transition-all cursor-pointer ${
                lang === 'en'
                  ? 'bg-card text-[#1B7A3E] dark:text-[#22c55e] font-bold shadow-2xs border border-border/80'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
              aria-pressed={lang === 'en'}
              title="English"
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('fr')}
              className={`flex-1 flex items-center justify-center py-1 text-[11px] rounded-md transition-all cursor-pointer ${
                lang === 'fr'
                  ? 'bg-card text-[#1B7A3E] dark:text-[#22c55e] font-bold shadow-2xs border border-border/80'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
              aria-pressed={lang === 'fr'}
              title="Français"
            >
              FR
            </button>
          </div>

          {/* Sélecteur de thème : toggle soleil / lune */}
          <div
            className="flex flex-1 items-center rounded-lg border border-border/80 bg-secondary/60 p-0.5"
            role="group"
            aria-label={t('sidebar.theme')}
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`flex-1 flex items-center justify-center py-1 rounded-md transition-all cursor-pointer ${
                !isDark
                  ? 'bg-card text-amber-500 font-bold shadow-2xs border border-border/80'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              aria-pressed={!isDark}
              title={lang === 'en' ? 'Light mode' : 'Mode clair'}
            >
              <Sun size={15} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`flex-1 flex items-center justify-center py-1 rounded-md transition-all cursor-pointer ${
                isDark
                  ? 'bg-card text-blue-400 font-bold shadow-2xs border border-border/80'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              aria-pressed={isDark}
              title={lang === 'en' ? 'Dark mode' : 'Mode sombre'}
            >
              <Moon size={15} strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex flex-col items-center gap-1.5 px-0.5">
          {/* Langue collapsed */}
          <button
            type="button"
            onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
            title={lang === 'fr' ? 'Passer en English (EN)' : 'Passer en Français (FR)'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-secondary/50 text-[11px] font-bold text-foreground transition-all hover:bg-secondary cursor-pointer shadow-2xs"
            aria-label={lang === 'fr' ? 'Switch to English' : 'Passer en français'}
          >
            <span className="text-[#1B7A3E] dark:text-[#22c55e] font-bold">
              {lang.toUpperCase()}
            </span>
          </button>

          {/* Thème collapsed */}
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            title={
              isDark
                ? lang === 'en'
                  ? 'Switch to Light mode'
                  : 'Passer en mode clair'
                : lang === 'en'
                  ? 'Switch to Dark mode'
                  : 'Passer en mode sombre'
            }
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-secondary/50 text-muted-foreground transition-all hover:bg-secondary hover:text-foreground cursor-pointer shadow-2xs"
            aria-label="Toggle theme"
          >
            {isDark ? (
              <Sun size={16} strokeWidth={1.8} className="text-amber-500" />
            ) : (
              <Moon size={16} strokeWidth={1.8} className="text-blue-500" />
            )}
          </button>
        </div>
      )}

      {/* ── Admin Section ───────────────────────────────────────────── */}
      {user.role === 'admin' && (
        <>
          <SectionDivider collapsed={isNavCollapsed} />
          <SectionLabel collapsed={isNavCollapsed}>{t('sidebar.admin')}</SectionLabel>
          <SidebarLink
            href={routes.adminDashboard}
            label={t('sidebar.dashboard')}
            icon={LayoutDashboard}
            collapsed={isNavCollapsed}
          />
          <SidebarLink href={routes.adminUsers} label={t('sidebar.users')} icon={UserCheck} collapsed={isNavCollapsed} />
          <SidebarLink
            href={routes.adminCompanies}
            label={t('sidebar.companies')}
            icon={Building2}
            collapsed={isNavCollapsed}
          />
          <SidebarLink href={routes.adminImports} label={t('sidebar.imports')} icon={Upload} collapsed={isNavCollapsed} />
          <SidebarLink href={routes.adminSupport} label={t('sidebar.support')} icon={Headphones} collapsed={isNavCollapsed} />
          <SidebarLink href={routes.adminLogs} label={t('sidebar.activity')} icon={Activity} collapsed={isNavCollapsed} />
          <SidebarLink href={routes.adminConfig} label={t('sidebar.config')} icon={Sliders} collapsed={isNavCollapsed} />
          <SidebarLink
            href={routes.adminPayments}
            label={t('sidebar.payments')}
            icon={CreditCard}
            collapsed={isNavCollapsed}
          />
        </>
      )}

      {/* ── Profile Unique en bas & Logout ─────────────────────────── */}
      <div className="mt-auto pt-2">
        <SectionDivider collapsed={isNavCollapsed} />

        {/* User Profile Card en bas de sidebar */}
        {(() => {
          const roleLabel = getRoleDisplayLabel({ role: user.role, orgRole: user.orgRole, lang, customRoleLabel: user.customRoleLabel })
          const badgeStyle = getRoleBadgeStyle(user.role, user.orgRole)

          return isNavCollapsed ? (
            <div
              className="mb-1.5 flex justify-center py-1 cursor-default"
              title={`${user.name || user.email || t('sidebar.user')} – ${roleLabel} · ${(user.plan || 'free').toUpperCase()}`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-sm border border-primary/20">
                {user.name?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || '?'}
              </div>
            </div>
          ) : (
            <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-border/70 bg-secondary/30 p-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[14px] font-bold text-primary border border-primary/20">
                {user.name?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || '?'}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <span
                  className="truncate text-[13px] font-semibold text-foreground"
                  title={user.name || user.email || ''}
                >
                  {user.name || t('sidebar.user')}
                </span>
                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[.05em] text-foreground border border-border/40"
                    style={{ backgroundColor: badgeStyle.bg }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: badgeStyle.color }}
                    />
                    <span>{roleLabel}</span>
                  </span>
                  <span className="rounded-full px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[.05em] bg-primary/10 text-primary border border-primary/25">
                    {(user.plan || 'free') === 'free' ? t('header.planFree') : user.plan}
                  </span>
                </div>
              </div>
            </div>
          )
        })()}

        <button
          onClick={handleLogout}
          title={isNavCollapsed ? t('sidebar.logout') : undefined}
          className={`flex w-full items-center ${
            isNavCollapsed ? 'justify-center px-1' : 'gap-2.5 px-3'
          } rounded-lg py-2 text-left text-[13px] font-medium text-destructive transition-all duration-150 hover:bg-destructive/10 cursor-pointer`}
        >
          <LogOut size={16} strokeWidth={1.75} className="shrink-0" />
          {!isNavCollapsed && <span>{t('sidebar.logout')}</span>}
        </button>
      </div>
    </div>
  )

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-[9999] flex">
        {/* Dark backdrop – tap to close */}
        <div
          onClick={onCloseAction}
          className="absolute inset-0 bg-black/75 transition-opacity"
        />

        <div
          className="relative flex h-full w-[310px] max-w-[86vw] flex-col overflow-hidden border-r border-border shadow-elevation-5"
          style={{
            backgroundColor: 'var(--card, #121826)',
            color: 'var(--card-foreground, #f8fafc)',
            animation: 'slideInLeft 280ms cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          {/* Header Mobile Opaque avec Logo officiel Sales Companion 2.0 & Bouton Fermer */}
          <div
            className="flex shrink-0 items-center justify-between border-b border-border/80 px-4 py-3"
            style={{ backgroundColor: 'var(--card, #121826)' }}
          >
            <div className="flex items-center gap-2.5">
              <ScIcon size={28} className="shrink-0" />
              <div className="flex items-baseline gap-1 leading-none">
                <span className="font-heading text-sm font-bold tracking-tight text-foreground uppercase">
                  Sales Companion
                </span>
                <span className="text-xs font-semibold text-muted-foreground/80">
                  2.0
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseAction}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
              aria-label="Fermer le menu"
            >
              <X size={16} strokeWidth={2.2} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto" style={{ backgroundColor: 'var(--card, #121826)' }}>
            {content}
          </div>
        </div>

        <style
          dangerouslySetInnerHTML={{
            __html: `
          @keyframes slideInLeft {
            from { transform: translateX(-100%); }
            to   { transform: translateX(0);    }
          }
        `
          }}
        />
      </div>
    )
  }

  return (
    <aside
      className={`sticky top-[60px] h-[calc(100vh-60px)] shrink-0 overflow-hidden transition-all duration-200 ${
        isNavCollapsed ? 'w-[64px]' : 'w-[260px]'
      }`}
      style={{
        backgroundColor: 'var(--card, #ffffff)'
      }}
    >
      {content}
    </aside>
  )
}
