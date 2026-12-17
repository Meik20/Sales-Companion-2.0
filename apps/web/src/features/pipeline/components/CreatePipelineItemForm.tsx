'use client'

import { useMemo, useState, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { getErrorMessage } from '@/lib/errors'
import { useCreatePipelineItem } from '../hooks/useCreatePipelineItem'
import { ProspectConflictModal, type ProspectConflictInfo } from '@/features/search/components/ProspectConflictModal'
import { useTranslation } from '@/providers/I18nProvider'
import {
  FileText,
  Navigation,
  MapPin,
  Loader2,
  CheckCircle2,
  X,
  Building2,
  Phone,
  Mail,
  Map,
  Briefcase,
  Zap,
  Hash,
  Banknote,
  Plus
} from 'lucide-react'
import { getGeography } from '@sales-companion/shared'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'
import type { InputHTMLAttributes, ReactNode } from 'react'

type CompactFieldProps = {
  label: string
  required?: boolean
  children: ReactNode
}

function CompactField({ label, required, children }: CompactFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11.5px] font-medium text-muted-foreground leading-none flex items-center gap-0.5">
        <span>{label}</span>
        {required ? <span className="text-red-500">*</span> : null}
      </label>
      {children}
    </div>
  )
}

type CompactInputProps = InputHTMLAttributes<HTMLInputElement> & {
  icon?: ReactNode
}

function CompactInput({ icon, className = '', ...props }: CompactInputProps) {
  return (
    <div className="relative flex items-center">
      {icon ? (
        <span className="pointer-events-none absolute left-2.5 text-muted-foreground/70 flex items-center">
          {icon}
        </span>
      ) : null}
      <input
        className={`h-9 w-full rounded-lg border border-border bg-secondary/40 text-[13px] text-foreground placeholder:text-muted-foreground/60 outline-none transition-all duration-150 focus:bg-card focus:border-primary focus:ring-2 focus:ring-primary/15 ${
          icon ? 'pl-8 pr-2.5' : 'px-2.5'
        } ${className}`}
        {...props}
      />
    </div>
  )
}

type Props = {
  onSuccess?: () => void
}

export function CreatePipelineItemForm({ onSuccess }: Props) {
  const { t, lang } = useTranslation()
  const isEn = lang === 'en'
  const { user } = useCurrentUser()
  const { code: countryCode, examplePhone, currency } = useProspectingCountryDetails()

  const geography = useMemo(() => getGeography(countryCode), [countryCode])
  const STATUS_OPTIONS = [
    { value: 'prospection', label: t('pipeline.prospection') },
    { value: 'negociation', label: t('pipeline.negotiation') },
    { value: 'conclue', label: t('pipeline.closed') }
  ]
  const mutation = useCreatePipelineItem()

  const [companyName, setCompanyName] = useState('')
  const [companyPhone, setCompanyPhone] = useState('')
  const [companyEmail, setCompanyEmail] = useState('')
  const [companyRegion, setCompanyRegion] = useState('')
  const [companyCity, setCompanyCity] = useState('')
  const [companyQuarter, setCompanyQuarter] = useState('')
  const [companySector, setCompanySector] = useState('')
  const [amount, setAmount] = useState('')
  const [lineCount, setLineCount] = useState('1')
  const [note, setNote] = useState('')
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [nextAction, setNextAction] = useState('')
  const [status, setStatus] = useState<'prospection' | 'negociation' | 'conclue'>('prospection')
  const [error, setError] = useState<string | null>(null)
  const [conflictData, setConflictData] = useState<ProspectConflictInfo | null>(null)

  // Géolocalisation certifiée sur site (Check-in GPS terrain)
  const [location, setLocation] = useState<{
    latitude: number
    longitude: number
    accuracy?: number
  } | null>(null)
  const [isLocating, setIsLocating] = useState(false)
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null)
  const [geoError, setGeoError] = useState<string | null>(null)

  // Seuils de qualité GPS (en mètres)
  const GPS_ACCEPT_THRESHOLD = 100   // ≤100m : on accepte immédiatement
  const GPS_MAX_THRESHOLD    = 500   // >500m au timeout : on refuse (IP-only)
  const GPS_TIMEOUT_MS       = 20000 // 20s max

  const watchIdRef = useRef<number | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bestPosRef = useRef<GeolocationPosition | null>(null)

  function stopWatch() {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }

  function acceptPosition(pos: GeolocationPosition) {
    stopWatch()
    setIsLocating(false)
    setLiveAccuracy(null)
    setLocation({
      latitude: Number(pos.coords.latitude.toFixed(6)),
      longitude: Number(pos.coords.longitude.toFixed(6)),
      accuracy: Math.round(pos.coords.accuracy)
    })
  }

  function handleGetLocation() {
    setGeoError(null)
    setLiveAccuracy(null)
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGeoError(
        isEn
          ? 'Geolocation is not supported on this device.'
          : 'Votre appareil ne supporte pas la géolocalisation.'
      )
      return
    }

    stopWatch()
    setIsLocating(true)
    bestPosRef.current = null

    // watchPosition : mise à jour progressive jusqu'à une précision suffisante
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveAccuracy(Math.round(pos.coords.accuracy))

        // Mémorise la meilleure position vue jusqu'ici
        if (
          bestPosRef.current === null ||
          pos.coords.accuracy < bestPosRef.current.coords.accuracy
        ) {
          bestPosRef.current = pos
        }

        // Acceptation immédiate si précision suffisante
        if (pos.coords.accuracy <= GPS_ACCEPT_THRESHOLD) {
          acceptPosition(pos)
        }
      },
      (err) => {
        stopWatch()
        setIsLocating(false)
        setLiveAccuracy(null)
        let msg: string
        if (err.code === 1) {
          msg = isEn
            ? 'GPS access denied. Please allow location in your browser settings.'
            : 'Accès GPS refusé. Autorisez la localisation dans les paramètres de votre navigateur.'
        } else if (err.code === 2) {
          msg = isEn
            ? 'GPS position unavailable. Try moving to an open area.'
            : 'Position GPS indisponible. Déplacez-vous vers un espace ouvert.'
        } else if (err.code === 3) {
          msg = isEn
            ? 'GPS acquisition timed out. Please try again.'
            : 'Délai GPS dépassé. Veuillez réessayer.'
        } else {
          msg = isEn ? 'Could not acquire GPS position.' : 'Position GPS non acquise.'
        }
        setGeoError(msg)
      },
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 0 }
    )

    // Timeout global : on accepte la meilleure position si ≤500m, sinon on refuse
    timeoutRef.current = setTimeout(() => {
      stopWatch()
      setIsLocating(false)
      setLiveAccuracy(null)
      const best = bestPosRef.current
      if (best && best.coords.accuracy <= GPS_MAX_THRESHOLD) {
        acceptPosition(best)
      } else {
        setGeoError(
          isEn
            ? `GPS signal too imprecise (±${best ? Math.round(best.coords.accuracy) : '?'}m). Move to an open area and try again.`
            : `Signal GPS trop imprécis (±${best ? Math.round(best.coords.accuracy) : '?'}m). Déplacez-vous et réessayez.`
        )
      }
    }, GPS_TIMEOUT_MS)
  }

  // Villes dynamiques selon la région sélectionnée ou toute la liste
  const availableCities = useMemo(() => {
    if (companyRegion && geography?.citiesByRegion?.[companyRegion]) {
      return geography.citiesByRegion[companyRegion]
    }
    const set = new Set<string>()
    if (geography?.citiesByRegion) {
      Object.values(geography.citiesByRegion).forEach((cities) => {
        cities.forEach((c) => set.add(c))
      })
    }
    return Array.from(set).sort()
  }, [geography, companyRegion])

  // Placeholders contextuels selon le pays actif
  const regionPlaceholder = useMemo(() => {
    if (geography?.regions && geography.regions.length >= 2) {
      return `${geography.regions[0]}, ${geography.regions[1]}…`
    }
    return t('pipeline.placeholderRegion') || 'Littoral, Centre…'
  }, [geography, t])

  const cityPlaceholder = useMemo(() => {
    if (availableCities && availableCities.length >= 2) {
      return `${availableCities[0]}, ${availableCities[1]}…`
    }
    return t('pipeline.placeholderCity') || 'Douala, Yaoundé…'
  }, [availableCities, t])

  const quarterPlaceholder = useMemo(() => {
    switch (countryCode) {
      case 'SN':
        return 'Almadies, Plateau, Médina…'
      case 'CI':
        return 'Plateau, Cocody, Marcory…'
      case 'BJ':
        return 'Ganhi, Haie Vive, Cadjehoun…'
      case 'TG':
        return 'Bè, Déckon, Nyékonakpoé…'
      case 'TD':
        return 'N’Djamena, Chagoua, Moursal…'
      case 'CF':
        return 'Kilomètre 5, Lakouanga, Sica…'
      case 'CM':
      default:
        return 'Akwa, Bonanjo, Bastos…'
    }
  }, [countryCode])

  async function submitPipelineItem(allowAdditionalOffer = false) {
    if (!user) {
      setError(t('auth.accessImpossible'))
      return
    }
    if (!companyName.trim()) {
      setError(t('pipeline.errorNameRequired'))
      return
    }

    setError(null)
    try {
      const parsedAmount = amount.trim() ? parseFloat(amount.replace(/\s+/g, '')) : undefined
      const parsedLineCount = Math.max(1, Math.round(Number(lineCount) || 1))
      const isManager = user.role === 'manager' || (!user.role && !user.managerUid)

      await mutation.mutateAsync({
        userId: user.uid,
        managerUid: user.role === 'member' ? (user.managerUid ?? null) : user.uid,
        // Un manager ne saurait être lui-même le destinataire : le prospect est créé non assigné (null)
        assignedTo: isManager ? null : user.uid,
        memberName: isManager ? null : (user.name || user.email),
        memberAccessId: isManager ? null : (user.accessId ?? null),
        companyId: null,
        companyName: companyName.trim(),
        companyPhone: companyPhone.trim() || undefined,
        companyEmail: companyEmail.trim() || undefined,
        companyRegion: companyRegion.trim() || undefined,
        companyCity: companyCity.trim() || undefined,
        companyQuarter: companyQuarter.trim() || undefined,
        companySector: companySector.trim() || undefined,
        country: countryCode,
        status,
        amount: parsedAmount && !isNaN(parsedAmount) ? parsedAmount : undefined,
        lineCount: parsedLineCount,
        currency: currency || 'FCFA',
        note: note.trim() || undefined,
        nextAction: status === 'conclue' ? undefined : (nextAction.trim() || undefined),
        nextDate: null,
        allowAdditionalOffer,
        lastVisitLocation: location
          ? {
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy,
              visitedAt: new Date().toISOString()
            }
          : undefined,
        createdAt: null,
        updatedAt: null
      })
      setConflictData(null)
      setCompanyName('')
      setCompanyPhone('')
      setCompanyEmail('')
      setCompanyRegion('')
      setCompanyCity('')
      setCompanyQuarter('')
      setCompanySector('')
      setAmount('')
      setLineCount('1')
      setNote('')
      if (noteTextareaRef.current) {
        noteTextareaRef.current.style.height = 'auto'
      }
      setNextAction('')
      setStatus('prospection')
      setLocation(null)
      setGeoError(null)
      onSuccess?.()
    } catch (err: any) {
      if (err?.code === 'PROSPECT_ALREADY_EXISTS_IN_SEGMENT' && err.conflict) {
        setConflictData(err.conflict)
      } else {
        setError(getErrorMessage(err))
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    void submitPipelineItem(false)
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-3.5"
    >
      {/* ── 1. ENTREPRISE & COORDONNÉES ── */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-5">
          <CompactField label={t('pipeline.company')} required>
            <CompactInput
              icon={<Building2 size={13} />}
              placeholder={t('pipeline.placeholderCompanyName')}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </CompactField>
        </div>

        <div className="sm:col-span-3">
          <CompactField label={t('pipeline.phone') || 'Téléphone'}>
            <CompactInput
              type="tel"
              icon={<Phone size={13} />}
              placeholder={examplePhone ? `Ex: ${examplePhone}` : (t('pipeline.placeholderPhone') || 'Ex: 699 00 00 00')}
              value={companyPhone}
              onChange={(e) => setCompanyPhone(e.target.value)}
            />
          </CompactField>
        </div>

        <div className="sm:col-span-4">
          <CompactField label={t('pipeline.email') || 'Email'}>
            <CompactInput
              type="email"
              icon={<Mail size={13} />}
              placeholder={t('pipeline.placeholderEmail') || 'contact@entreprise.com'}
              value={companyEmail}
              onChange={(e) => setCompanyEmail(e.target.value)}
            />
          </CompactField>
        </div>
      </div>

      {/* ── 2. LOCALISATION & SECTEUR D'ACTIVITÉ ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <CompactField label={t('pipeline.region') || 'Région'}>
          <CompactInput
            list="pipeline-regions-datalist"
            icon={<Map size={13} />}
            placeholder={regionPlaceholder}
            value={companyRegion}
            onChange={(e) => setCompanyRegion(e.target.value)}
          />
          <datalist id="pipeline-regions-datalist">
            {geography?.regions?.map((reg) => (
              <option key={reg} value={reg} />
            ))}
          </datalist>
        </CompactField>

        <CompactField label={t('pipeline.city') || 'Ville'}>
          <CompactInput
            list="pipeline-cities-datalist"
            icon={<MapPin size={13} />}
            placeholder={cityPlaceholder}
            value={companyCity}
            onChange={(e) => setCompanyCity(e.target.value)}
          />
          <datalist id="pipeline-cities-datalist">
            {availableCities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </CompactField>

        <CompactField label={t('pipeline.quarter') || 'Quartier'}>
          <CompactInput
            placeholder={quarterPlaceholder}
            value={companyQuarter}
            onChange={(e) => setCompanyQuarter(e.target.value)}
          />
        </CompactField>

        <CompactField label={t('pipeline.sector') || 'Secteur'}>
          <CompactInput
            icon={<Briefcase size={13} />}
            placeholder={t('pipeline.placeholderSector') || 'BTP, Commerce…'}
            value={companySector}
            onChange={(e) => setCompanySector(e.target.value)}
          />
        </CompactField>
      </div>

      {/* ── 2b. CHECK-IN GPS TERRAIN (optionnel) ── */}
      <div
        className={`flex items-center justify-between gap-3 flex-wrap rounded-lg border px-3 py-2 transition-colors ${
          location
            ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
            : 'border-border bg-secondary/40'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
              location
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-border bg-card text-muted-foreground'
            }`}
          >
            <Navigation size={13} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[11.5px] font-semibold ${
                  location ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
                }`}
              >
                {isEn ? 'On-site GPS check-in' : 'Check-in GPS terrain'}
              </span>
              {location ? (
                <span className="text-[11.5px] text-muted-foreground font-mono">
                  {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
                  {location.accuracy ? (
                    <span
                      className={`ml-1.5 font-semibold ${
                        location.accuracy <= 50
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : location.accuracy <= 150
                            ? 'text-amber-500'
                            : 'text-muted-foreground'
                      }`}
                    >
                      ±{location.accuracy}m
                    </span>
                  ) : null}
                </span>
              ) : isLocating && liveAccuracy !== null ? (
                <span className="text-[11.5px] text-amber-500">
                  {isEn ? 'Improving precision…' : 'Précision…'}{' '}
                  <span className="font-semibold">±{liveAccuracy}m</span>
                </span>
              ) : (
                <span className="text-[11.5px] text-muted-foreground">
                  · {isEn ? 'Certify on-site visit' : 'Certifiez votre présence sur site'}
                </span>
              )}
            </div>
            {geoError ? (
              <div className="text-[11px] text-red-500 mt-0.5">{geoError}</div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(location || isLocating) && (
            <button
              type="button"
              onClick={() => {
                stopWatch()
                setLocation(null)
                setIsLocating(false)
                setGeoError(null)
                setLiveAccuracy(null)
              }}
              title={
                isLocating
                  ? isEn
                    ? 'Cancel GPS acquisition'
                    : "Annuler l'acquisition GPS"
                  : isEn
                    ? 'Remove GPS check-in'
                    : 'Retirer le check-in GPS'
              }
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            disabled={isLocating}
            onClick={handleGetLocation}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
              location
                ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                : isLocating
                  ? 'bg-primary/60 text-primary-foreground cursor-not-allowed'
                  : 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm'
            }`}
          >
            {isLocating ? (
              <Loader2 size={12} className="animate-spin" />
            ) : location ? (
              <CheckCircle2 size={12} />
            ) : (
              <MapPin size={12} />
            )}
            <span>
              {isLocating
                ? (isEn ? 'Acquiring…' : 'Acquisition…')
                : location
                  ? (isEn ? 'Update GPS' : 'Actualiser')
                  : (isEn ? 'GPS Check-in' : 'Check-in GPS')}
            </span>
          </button>
        </div>
      </div>

      {/* ── 3. STATUT, ACTION & MONTANT ── */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className={status === 'conclue' ? 'sm:col-span-5' : 'sm:col-span-4'}>
          <CompactField label={t('pipeline.status')}>
            <div className="h-9 rounded-lg border border-border bg-secondary/60 p-0.5 grid grid-cols-3 gap-0.5">
              {STATUS_OPTIONS.map((opt) => {
                const isActive = status === opt.value
                const isClosed = opt.value === 'conclue'
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatus(opt.value as typeof status)}
                    className={`h-full rounded-md px-2 text-[12px] font-medium transition-all duration-150 cursor-pointer truncate ${
                      isActive
                        ? isClosed
                          ? 'bg-card text-emerald-700 dark:text-emerald-400 shadow-sm border border-emerald-500/30 font-semibold'
                          : 'bg-card text-primary shadow-sm border border-border/80 font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </CompactField>
        </div>

        {status !== 'conclue' && (
          <div className="sm:col-span-3">
            <CompactField label={t('pipeline.nextAction')}>
              <CompactInput
                icon={<Zap size={13} />}
                placeholder={t('pipeline.placeholderNextAction')}
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
              />
            </CompactField>
          </div>
        )}

        <div className={status === 'conclue' ? 'sm:col-span-3' : 'sm:col-span-2'}>
          <CompactField
            label={
              status === 'conclue'
                ? isEn
                  ? 'Closed lines'
                  : 'Lignes conclues'
                : isEn
                  ? 'Lines'
                  : 'Lignes'
            }
          >
            <CompactInput
              type="number"
              min={1}
              step={1}
              icon={<Hash size={13} />}
              placeholder="1"
              value={lineCount}
              onChange={(e) => setLineCount(e.target.value)}
            />
          </CompactField>
        </div>

        <div className={status === 'conclue' ? 'sm:col-span-4' : 'sm:col-span-3'}>
          <CompactField
            label={
              status === 'conclue'
                ? isEn
                  ? `Closed (${currency || 'FCFA'})`
                  : `Montant conclu (${currency || 'FCFA'})`
                : t('pipeline.estimatedValue') || `Valeur estimée (${currency || 'FCFA'})`
            }
          >
            <CompactInput
              type="number"
              icon={<Banknote size={13} />}
              placeholder="Ex: 500000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </CompactField>
        </div>
      </div>

      {/* ── 4. NOTES COMMERCIALES / NATURE DE L'OFFRE (si Conclue) ── */}
      <div className="flex flex-col gap-1">
        <label className="text-[11.5px] font-medium text-muted-foreground leading-none flex items-center gap-1.5">
          <FileText size={12} className="shrink-0 text-muted-foreground/80" />
          <span>
            {status === 'conclue'
              ? isEn
                ? 'Offer nature'
                : "Nature de l'offre"
              : t('pipeline.notesLabel')}
          </span>
          <span className="font-normal text-muted-foreground/70 truncate">
            –{' '}
            {status === 'conclue'
              ? isEn
                ? 'sold products, services, plan...'
                : 'produit, service, forfait ou offre conclue...'
              : t('pipeline.notesHint')}
          </span>
        </label>
        <textarea
          ref={noteTextareaRef}
          placeholder={
            status === 'conclue'
              ? isEn
                ? 'Specify the closed offer, subscribed plan, services or items sold...'
                : "Précisez la nature de l'offre conclue, le forfait, les produits ou services vendus..."
              : t('pipeline.placeholderNotes')
          }
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            const el = e.currentTarget
            el.style.height = 'auto'
            el.style.height = `${Math.min(el.scrollHeight, 160)}px`
          }}
          rows={2}
          className="w-full rounded-lg border border-border bg-secondary/40 px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/60 outline-none resize-none overflow-y-auto leading-relaxed transition-all duration-150 focus:bg-card focus:border-primary focus:ring-2 focus:ring-primary/15 min-h-[60px] max-h-[160px]"
        />
      </div>

      {/* ── FOOTER ACTION ── */}
      <div className="flex items-center justify-between gap-3 pt-1 border-t border-border/60">
        <div className="min-w-0">
          {error ? <p className="text-[12.5px] text-red-500 m-0">{error}</p> : null}
        </div>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={mutation.isPending}
          className="h-9 px-4 text-[13px] font-medium shrink-0"
        >
          <Plus size={14} />
          {t('pipeline.addBtn')}
        </Button>
      </div>

      <ProspectConflictModal
        conflict={conflictData}
        onClose={() => setConflictData(null)}
        onConfirmAdditionalOffer={
          conflictData?.isSameUser ? () => void submitPipelineItem(true) : undefined
        }
        isSubmittingAdditionalOffer={mutation.isPending}
      />
    </form>
  )
}
