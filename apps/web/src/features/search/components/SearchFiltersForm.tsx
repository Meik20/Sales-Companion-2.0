'use client'

import { FormEvent, useState, useEffect } from 'react'
import { useTranslation } from '@/providers/I18nProvider'
import { useProspectingCountry } from '@/hooks/useProspectingCountry'
import { useShortcutCounts } from '@/features/search/hooks/useShortcutCounts'
import {
  Search,
  HardHat,
  ShoppingBag,
  Laptop,
  Sprout,
  Truck,
  Stethoscope,
  LayoutGrid,
  Home,
  X,
  MapPin,
  LocateFixed,
  Loader2,
  AlertTriangle,
  RefreshCw
} from 'lucide-react'

// ─── Data ────────────────────────────────────────────────────────────────────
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

const QUICK_SECTORS = [
  { key: null as null | 'btp' | 'commerce' | 'tech' | 'agro' | 'transport' | 'sante', labelKey: 'search.quickAll', value: '', icon: LayoutGrid },
  { key: 'btp' as const, labelKey: 'search.btp', value: 'BTP & Construction', icon: HardHat },
  { key: 'commerce' as const, labelKey: 'search.commerce', value: 'Commerce', icon: ShoppingBag },
  { key: 'tech' as const, labelKey: 'search.tech', value: 'Technologies & Numérique', icon: Laptop },
  { key: 'agro' as const, labelKey: 'search.agro', value: 'Agriculture & Agroalimentaire', icon: Sprout },
  { key: 'transport' as const, labelKey: 'search.transport', value: 'Transport & Logistique', icon: Truck },
  { key: 'sante' as const, labelKey: 'search.sante', value: 'Santé', icon: Stethoscope }
]

import {
  findNearestGeoZone,
  getPrimaryGeoZonesForCountry,
  isWithinCountryBounds,
  type GeoZone
} from '@/lib/geo-zones'
import {
  getGeolocationHelpCopy,
  requestUserPosition,
  type GeolocationFailureReason
} from '@/lib/geolocation'

type Filters = {
  sector?: string
  region?: string
  city?: string
  query?: string
  lat?: string
  lng?: string
  radius?: string
  ts?: string
}
type Props = { initialValues?: Filters; onSubmit: (v: Filters) => void; onHome?: () => void }

// ─── Component ───────────────────────────────────────────────────────────────
export function SearchFiltersForm({ initialValues = {}, onSubmit, onHome }: Props) {
  const { t, lang } = useTranslation()
  // Pays de prospection actif : cookie sc_country (landing) > user.country (Firestore)
  const userCountry = useProspectingCountry()
  const { data: shortcutCounts } = useShortcutCounts()
  const [query, setQuery] = useState(initialValues.query ?? '')
  const [sector, setSector] = useState(initialValues.sector ?? '')
  const [region, setRegion] = useState(initialValues.region ?? '')
  const [city, setCity] = useState(initialValues.city ?? '')
  const [geoState, setGeoState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [geoErrorReason, setGeoErrorReason] = useState<null | GeolocationFailureReason>(null)
  const [geoErrorIsWebView, setGeoErrorIsWebView] = useState(false)

  useEffect(() => {
    setQuery(initialValues.query ?? '')
    setSector(initialValues.sector ?? '')
    setRegion(initialValues.region ?? '')
    setCity(initialValues.city ?? '')
    if (!initialValues.lat && !initialValues.lng) {
      setGeoState('idle')
      setGeoErrorReason(null)
    } else {
      setGeoState('done')
      setGeoErrorReason(null)
    }
  }, [
    initialValues.query,
    initialValues.sector,
    initialValues.region,
    initialValues.city,
    initialValues.lat,
    initialValues.lng
  ])

  useEffect(() => {
    const onReset = () => {
      setQuery('')
      setSector('')
      setRegion('')
      setCity('')
      setGeoState('idle')
      setGeoErrorReason(null)
    }
    window.addEventListener('sc_search_reset', onReset)
    return () => window.removeEventListener('sc_search_reset', onReset)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        const el = document.getElementById('main-search-input') as HTMLInputElement | null
        if (el) {
          el.focus()
          el.select()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function submit(overrides: Partial<Filters> = {}) {
    onSubmit({
      query: (overrides.query ?? query) || undefined,
      sector: (overrides.sector ?? sector) || undefined,
      region: (overrides.region ?? region) || undefined,
      city: (overrides.city ?? city) || undefined
    })
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    submit()
  }

  function handleReset() {
    setQuery('')
    setSector('')
    setRegion('')
    setCity('')
    setGeoState('idle')
    setGeoErrorReason(null)
    onSubmit({})
  }

  function applyQuickSector(value: string) {
    setSector(value)
    onSubmit({
      query: query || undefined,
      sector: value || undefined,
      region: region || undefined,
      city: city || undefined
    })
  }

  function submitAroundZone(latitude: number, longitude: number, z: GeoZone) {
    setRegion(z.region)
    setCity(z.city)
    setGeoState('done')
    setGeoErrorReason(null)
    onSubmit({
      query: query || undefined,
      sector: sector || undefined,
      region: z.region,
      city: z.city,
      lat: latitude.toString(),
      lng: longitude.toString(),
      radius: '10000',
      ts: Date.now().toString()
    })
  }

  async function handleLocateMe() {
    setGeoErrorReason(null)
    setGeoErrorIsWebView(false)
    setGeoState('loading')

    const res = await requestUserPosition()
    if (!res.ok) {
      setGeoState('error')
      setGeoErrorReason(res.reason)
      setGeoErrorIsWebView(Boolean(res.isWebView))
      return
    }

    if (!isWithinCountryBounds(res.latitude, res.longitude, userCountry)) {
      setGeoState('error')
      setGeoErrorReason('out_of_country')
      return
    }

    const z = findNearestGeoZone(res.latitude, res.longitude, userCountry)
    submitAroundZone(res.latitude, res.longitude, z)
  }

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        /* ── Search bar block ── */
        .sc-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          width: 100%;
        }
        .sc-filters-container {
          width: 100%;
          background: transparent;
        }
        .sc-input-wrap {
          flex: 1;
          min-width: 0;
          position: relative;
        }
        .sc-input-wrap svg.sc-search-icon {
          position: absolute;
          left: 14px;
          top: 50%;
          transform: translateY(-50%);
          pointer-events: none;
          color: var(--muted-foreground);
        }
        .sc-input {
          width: 100%;
          height: 44px;
          padding: 0 54px 0 42px;
          border: 1px solid var(--border);
          border-radius: 8px;
          background: var(--card);
          color: var(--foreground);
          font-size: 13.5px;
          font-family: inherit;
          outline: none;
          box-sizing: border-box;
          transition: border-color 150ms ease, box-shadow 150ms ease;
          box-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
        }
        .sc-kbd {
          position: absolute;
          right: 12px;
          top: 50%;
          transform: translateY(-50%);
          display: inline-flex;
          align-items: center;
          padding: 2px 6px;
          font-size: 11px;
          font-weight: 600;
          color: var(--muted-foreground);
          background: var(--muted);
          border: 1px solid var(--border);
          border-radius: 4px;
          pointer-events: none;
          line-height: 1.2;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }
        .sc-input::placeholder {
          color: var(--muted-foreground);
          opacity: 0.8;
        }
        .sc-input:focus {
          border-color: #2F5BEA;
          box-shadow: 0 0 0 3px rgba(47, 91, 234, 0.15);
        }
        .sc-submit-btn {
          height: 44px;
          padding: 0 18px;
          border-radius: 8px;
          background: #2F5BEA;
          color: #fff;
          border: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 150ms ease, transform 100ms ease;
          box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05);
        }
        .sc-submit-btn:hover {
          background: #1e40af;
        }
        .sc-submit-btn:active {
          transform: scale(0.98);
        }
        .sc-submit-btn svg {
          width: 15px;
          height: 15px;
          stroke: currentColor;
        }
        .sc-submit-btn svg {
          width: 18px;
          height: 18px;
          stroke: currentColor;
        }

        /* ── Pill row ── */
        .sc-pills-row {
          display: flex;
          align-items: center;
          gap: 12px;
          overflow: hidden;
          width: 100%;
          min-width: 0;
        }
        .sc-pills-scroll {
          flex: 1;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          padding-bottom: 4px;
          margin-right: 6px;
          width: 100%;
          min-width: 0;
        }
        .sc-pills-scroll::-webkit-scrollbar { display: none; }
        .sc-pills-scroll {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .sc-pills {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 4px 0;
          min-width: 100%;
        }
        .sc-pill {
          display: inline-flex; align-items: center; gap: 6px;
          height: 32px; padding: 0 12px;
          border-radius: 9999px;
          border: 1px solid var(--border);
          background: var(--card);
          color: var(--foreground);
          font-size: 12px; font-weight: 500;
          cursor: pointer; font-family: inherit;
          transition: all 150ms ease; white-space: nowrap;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
        }
        .sc-pill:hover {
          border-color: var(--primary, #2F5BEA);
          color: var(--primary, #2F5BEA);
          background: var(--secondary);
        }
        .sc-pill.active {
          border-color: var(--primary, #2F5BEA);
          background: var(--primary, #2F5BEA);
          color: #fff;
          font-weight: 600;
          box-shadow: 0 2px 8px rgba(47, 91, 234, 0.28);
        }
        .sc-pill-counter {
          font-size: 11px;
          opacity: 0.75;
          font-weight: 600;
        }
        .sc-pill.active .sc-pill-counter {
          opacity: 0.95;
          color: #fff;
        }
        /* ── Bouton Accueil & pilules icône seule ── */
        .sc-pill-icon {
          width: 32px;
          padding: 0;
          justify-content: center;
          flex-shrink: 0;
        }
        .sc-home-btn {
          display: inline-flex; align-items: center; justify-content: center;
          width: 32px; height: 32px; padding: 0;
          border-radius: 9999px;
          border: 1px solid var(--border);
          background: var(--card);
          color: var(--muted-foreground);
          cursor: pointer; font-family: inherit;
          transition: all 150ms ease;
          flex-shrink: 0;
          box-shadow: 0 1px 2px rgba(16, 24, 40, 0.03);
        }
        .sc-home-btn:hover {
          border-color: var(--primary, #2F5BEA);
          color: var(--primary, #2F5BEA);
          background: var(--secondary);
        }
        .sc-pills-divider {
          width: 1px;
          height: 18px;
          background: var(--border);
          flex-shrink: 0;
          margin: 0 1px;
        }
        .sc-adv-btn:hover { color: var(--color-primary); }
        .sc-adv-chevron { transition: transform 200ms ease; }
        .sc-adv-chevron.open { transform: rotate(180deg); }

        /* ── Advanced panel ── */
        .sc-adv-panel {
          display: flex; flex-direction: column; gap: 10px;
          padding: 14px 16px;
          border-radius: 10px;
          background: var(--bg2);
          border: 1.5px solid var(--bd);
          animation: sc-fadein 160ms ease;
        }
        @keyframes sc-fadein {
          from { opacity: 0; transform: translateY(-4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .sc-adv-row {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 10px;
        }
        .sc-adv-field label {
          display: block; font-size: 11px; font-weight: 600;
          color: var(--tx2);
          text-transform: uppercase; letter-spacing: .05em;
          margin-bottom: 4px;
        }
        .sc-adv-select {
          width: 100%; height: 36px; padding: 0 10px;
          border: 1.5px solid var(--bd);
          border-radius: 8px;
          background: var(--bg);
          color: var(--tx);
          font-size: 12.5px; font-family: inherit;
          outline: none; cursor: pointer;
          transition: border-color 150ms ease;
        }
        .sc-adv-select:focus { border-color: var(--color-primary); }
        .sc-adv-select:disabled { opacity: 0.5; cursor: not-allowed; }
        .sc-adv-select option { background: var(--bg2); color: var(--tx); }
        .sc-geo-btn {
          height: 36px; padding: 0 14px;
          border-radius: 8px; font-size: 12px; font-weight: 600;
          cursor: pointer; font-family: inherit;
          background: rgba(0,85,255,0.07);
          border: 1.5px solid rgba(0,85,255,0.25);
          color: var(--color-primary);
          display: flex; align-items: center; justify-content: center; gap: 5px;
          transition: all 150ms ease; white-space: nowrap; width: 100%;
        }
        .sc-geo-btn:hover { background: rgba(0,85,255,0.13); }
        .sc-geo-btn.done { background: rgba(0,85,255,0.13); border-color: rgba(0,85,255,0.5); }
        .sc-geo-btn:disabled { opacity: 0.6; cursor: not-allowed; }

        /* ── Active chips ── */
        .sc-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
        .sc-chip {
          display: inline-flex; align-items: center; gap: 5px;
          height: 26px; padding: 0 10px; border-radius: 9999px;
          font-size: 11.5px; line-height: 1;
          background: var(--color-primary);
          border: 1px solid var(--color-primary);
          color: #fff; font-weight: 600;
        }
        .sc-chip button {
          background: none; border: none; cursor: pointer;
          padding: 2px; color: inherit; font-size: 11px; line-height: 1;
          display: inline-flex; align-items: center; justify-content: center;
          opacity: 0.75; border-radius: 9999px;
        }
        .sc-chip button:hover { opacity: 1; }
        .sc-reset-btn {
          display: inline-flex; align-items: center; gap: 4px;
          height: 26px; padding: 0 10px; border-radius: 9999px;
          background: transparent;
          border: 1px solid var(--bd);
          color: var(--tx2);
          font-size: 11.5px; font-weight: 600; cursor: pointer;
          font-family: inherit; transition: all 150ms ease;
        }
        .sc-reset-btn:hover { background: rgba(0,0,0,0.04); }

        /* ── Geo feedback badge ── */
        .sc-geo-msg {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 12px; padding: 5px 12px; border-radius: 8px;
        }

        @media (max-width: 640px) {
          .sc-submit-btn { flex: 0 0 46px; width: 46px; min-width: 46px; }
          .sc-adv-row { grid-template-columns: 1fr 1fr; }
          .sc-adv-row .sc-adv-geo-col { grid-column: 1 / -1; }
        }
        @media (max-width: 420px) {
          .sc-adv-row { grid-template-columns: 1fr; }
        }
        /* City field animation */
        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(-4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .sc-city-field {
          animation: fadeSlideIn 200ms ease;
        }
      `
        }}
      />

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="sc-filters-container">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* ── Block 1: Search bar ── */}
            <div className="sc-bar">
              <div className="sc-input-wrap">
                <Search className="sc-search-icon" size={15} />
                <input
                  id="main-search-input"
                  className="sc-input"
                  placeholder={t('search.placeholder')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <kbd className="sc-kbd">⌘K</kbd>
              </div>
              <button type="submit" className="sc-submit-btn" aria-label="Lancer la recherche">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </button>
            </div>

            {/* ── Block 2: Quick-sector pills + advanced toggle ── */}
            <div className="sc-pills-row">
              <div className="sc-pills-scroll">
                <div className="sc-pills">
                  {/* Bouton Accueil – réinitialise à la page d'accueil de recherche */}
                  {onHome && (
                    <button
                      type="button"
                      data-compact-btn="true"
                      className="sc-home-btn rounded-full"
                      onClick={onHome}
                      aria-label={t('search.goHome' as any) || 'Accueil'}
                      title={t('search.goHome' as any) || 'Accueil'}
                    >
                      <Home size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    data-compact-btn="true"
                    className={`sc-pill sc-pill-icon rounded-full${geoState === 'done' ? ' active' : ''}`}
                    onClick={() => void handleLocateMe()}
                    disabled={geoState === 'loading'}
                    aria-label={geoState === 'loading' ? t('sidebar.detecting') : t('search.aroundMe')}
                    title={geoState === 'loading' ? t('sidebar.detecting') : t('search.aroundMe')}
                  >
                    {geoState === 'loading' ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <LocateFixed size={15} />
                    )}
                  </button>
                  <span className="sc-pills-divider" aria-hidden="true" />
                  {QUICK_SECTORS.map((s) => {
                    const pillCount = s.key ? (shortcutCounts?.pills?.[s.key] ?? 0) : 0
                    return (
                      <button
                        key={s.value}
                        type="button"
                        data-compact-btn="true"
                        className={`sc-pill rounded-full${sector === s.value ? ' active' : ''}`}
                        onClick={() => applyQuickSector(s.value)}
                      >
                        {s.icon && <s.icon size={14} style={{ flexShrink: 0 }} />}
                        {t(s.labelKey as any)}
                        {pillCount > 0 && <span className="sc-pill-counter"> · {pillCount}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {geoErrorReason && (() => {
              const help = getGeolocationHelpCopy(geoErrorReason, lang, {
                isWebView: geoErrorIsWebView
              })
              return (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-foreground">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        <AlertTriangle size={13} className="shrink-0" />
                        <span>{help.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{help.description}</p>
                    </div>
                    <button
                      type="button"
                      data-compact-btn="true"
                      onClick={() => setGeoErrorReason(null)}
                      aria-label={lang === 'en' ? 'Close' : 'Fermer'}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {getPrimaryGeoZonesForCountry(userCountry, 4).map((zone) => (
                      <button
                        key={`${zone.country}-${zone.city}`}
                        type="button"
                        data-compact-btn="true"
                        onClick={() => submitAroundZone(zone.lat, zone.lng, zone)}
                        className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-card px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                      >
                        <MapPin size={11} />
                        <span>{zone.city}</span>
                      </button>
                    ))}
                    {help.allowRetry && (
                      <button
                        type="button"
                        data-compact-btn="true"
                        onClick={() => void handleLocateMe()}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary/80 cursor-pointer"
                      >
                        <RefreshCw size={11} />
                        <span>{lang === 'en' ? 'Retry' : 'Réessayer'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* ── Active filter chips – only shown when there are visible chips (not just sector) ── */}
            {!!(query || region || city) && (
              <div className="sc-chips">
                {query && (
                  <ActiveChip
                    label={`"${query}"`}
                    onRemove={() => {
                      setQuery('')
                      submit({ query: undefined })
                    }}
                  />
                )}
                {region && (
                  <ActiveChip
                    label={
                      REGION_KEYS[region] ? t(`regions.${REGION_KEYS[region]}` as any) : region
                    }
                    onRemove={() => {
                      setRegion('')
                      setCity('')
                      submit({ region: undefined, city: undefined })
                    }}
                  />
                )}
                {city && (
                  <ActiveChip
                    label={city}
                    onRemove={() => {
                      setCity('')
                      submit({ city: undefined })
                    }}
                  />
                )}
                <button
                  type="button"
                  data-compact-btn="true"
                  className="sc-reset-btn rounded-full"
                  onClick={handleReset}
                >
                  {t('search.clearAll')}
                </button>
              </div>
            )}
          </div>
        </div>
      </form>
    </>
  )
}

function ActiveChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="sc-chip">
      {label}
      <button
        type="button"
        data-compact-btn="true"
        onClick={onRemove}
        aria-label={`Retirer ${label}`}
        className="rounded-full"
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        <X size={11} strokeWidth={2.5} />
      </button>
    </span>
  )
}
