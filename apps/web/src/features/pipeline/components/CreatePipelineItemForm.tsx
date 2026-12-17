'use client'

import { useMemo, useState, useRef } from 'react'
import { FormField } from '@/components/forms/FormField'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { getErrorMessage } from '@/lib/errors'
import { useCreatePipelineItem } from '../hooks/useCreatePipelineItem'
import { ProspectConflictModal, type ProspectConflictInfo } from '@/features/search/components/ProspectConflictModal'
import { useTranslation } from '@/providers/I18nProvider'
import { FileText, Navigation, MapPin, Loader2, CheckCircle2, X } from 'lucide-react'
import { getGeography } from '@sales-companion/shared'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'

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
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {/* ── 1. ENTREPRISE & COORDONNÉES ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12
        }}
      >
        <FormField label={t('pipeline.company')} required>
          <Input
            placeholder={t('pipeline.placeholderCompanyName')}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
        </FormField>

        <FormField label={t('pipeline.phone') || 'Téléphone'}>
          <Input
            type="tel"
            placeholder={examplePhone ? `Ex: ${examplePhone}` : (t('pipeline.placeholderPhone') || 'Ex: 699 00 00 00')}
            value={companyPhone}
            onChange={(e) => setCompanyPhone(e.target.value)}
          />
        </FormField>

        <FormField label={t('pipeline.email') || 'Email'}>
          <Input
            type="email"
            placeholder={t('pipeline.placeholderEmail') || 'contact@entreprise.com'}
            value={companyEmail}
            onChange={(e) => setCompanyEmail(e.target.value)}
          />
        </FormField>
      </div>

      {/* ── 2. LOCALISATION & SECTEUR D'ACTIVITÉ ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12
        }}
      >
        <FormField label={t('pipeline.region') || 'Région'}>
          <Input
            list="pipeline-regions-datalist"
            placeholder={regionPlaceholder}
            value={companyRegion}
            onChange={(e) => setCompanyRegion(e.target.value)}
          />
          <datalist id="pipeline-regions-datalist">
            {geography?.regions?.map((reg) => (
              <option key={reg} value={reg} />
            ))}
          </datalist>
        </FormField>

        <FormField label={t('pipeline.city') || 'Ville'}>
          <Input
            list="pipeline-cities-datalist"
            placeholder={cityPlaceholder}
            value={companyCity}
            onChange={(e) => setCompanyCity(e.target.value)}
          />
          <datalist id="pipeline-cities-datalist">
            {availableCities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </FormField>

        <FormField label={t('pipeline.quarter') || 'Quartier'}>
          <Input
            placeholder={quarterPlaceholder}
            value={companyQuarter}
            onChange={(e) => setCompanyQuarter(e.target.value)}
          />
        </FormField>

        <FormField label={t('pipeline.sector') || 'Secteur'}>
          <Input
            placeholder={t('pipeline.placeholderSector') || 'BTP, Commerce…'}
            value={companySector}
            onChange={(e) => setCompanySector(e.target.value)}
          />
        </FormField>
      </div>

      {/* ── 2b. CHECK-IN GPS TERRAIN (optionnel) ── */}
      <div
        style={{
          background: location
            ? 'rgba(16, 185, 129, 0.06)'
            : 'var(--secondary)',
          border: `1px solid ${location ? 'rgba(16, 185, 129, 0.35)' : 'var(--border)'}`,
          borderRadius: 12,
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Navigation
            size={15}
            style={{
              color: location ? '#10b981' : 'var(--muted-foreground)',
              flexShrink: 0
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '.06em',
                color: location ? '#10b981' : 'var(--foreground)',
                marginBottom: 2
              }}
            >
              {isEn ? 'On-site GPS check-in' : 'Check-in GPS terrain'}
            </div>
            {location ? (
              <div style={{ fontSize: 11.5, color: 'var(--foreground, #f1f5f9)' }}>
                <strong>{isEn ? 'Certified:' : 'Certifié :'}</strong>{' '}
                {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
                {location.accuracy ? (
                  <span
                    style={{
                      marginLeft: 4,
                      fontWeight: 600,
                      color: location.accuracy <= 50 ? '#10b981' : location.accuracy <= 150 ? '#f59e0b' : '#94a3b8'
                    }}
                  >
                    ±{location.accuracy}m
                  </span>
                ) : null}
              </div>
            ) : isLocating && liveAccuracy !== null ? (
              <div style={{ fontSize: 11.5, color: '#f59e0b' }}>
                {isEn ? 'Improving precision…' : 'Amélioration de la précision…'}{' '}
                <span style={{ fontWeight: 700 }}>±{liveAccuracy}m</span>
                {liveAccuracy > 500 && (
                  <span style={{ marginLeft: 5, opacity: 0.7, fontSize: 10.5 }}>
                    ({isEn ? 'searching GPS signal' : 'recherche signal GPS'})
                  </span>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--muted-foreground, #94a3b8)' }}>
                {isEn
                  ? "Certify your on-site visit at this prospect's location"
                  : 'Certifiez votre présence sur site chez ce prospect'}
              </div>
            )}
            {geoError && (
              <div style={{ fontSize: 11, color: '#f87171', marginTop: 3 }}>{geoError}</div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {location && (
            <button
              type="button"
              onClick={() => { stopWatch(); setLocation(null); setGeoError(null); setLiveAccuracy(null) }}
              title={isEn ? 'Remove GPS check-in' : 'Retirer le check-in GPS'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 26,
                height: 26,
                borderRadius: 6,
                border: '1px solid rgba(239, 68, 68, 0.3)',
                background: 'rgba(239, 68, 68, 0.08)',
                color: '#f87171',
                cursor: 'pointer'
              }}
            >
              <X size={12} />
            </button>
          )}
          {/* Bouton Annuler pendant l'acquisition */}
          {isLocating && (
            <button
              type="button"
              onClick={() => { stopWatch(); setIsLocating(false); setLiveAccuracy(null) }}
              title={isEn ? 'Cancel GPS acquisition' : "Annuler l'acquisition GPS"}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 26,
                height: 26,
                borderRadius: 6,
                border: '1px solid rgba(239, 68, 68, 0.3)',
                background: 'rgba(239, 68, 68, 0.08)',
                color: '#f87171',
                cursor: 'pointer'
              }}
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            disabled={isLocating}
            onClick={handleGetLocation}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 12px',
              borderRadius: 7,
              border: 'none',
              background: location
                ? 'rgba(16, 185, 129, 0.15)'
                : isLocating ? 'rgba(47, 91, 234, 0.5)' : 'var(--primary, #2F5BEA)',
              color: location ? '#10b981' : '#ffffff',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: isLocating ? 'not-allowed' : 'pointer',
              opacity: isLocating ? 0.85 : 1,
              whiteSpace: 'nowrap'
            }}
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
                  ? (isEn ? 'Update GPS' : 'Actualiser GPS')
                  : (isEn ? 'GPS Check-in' : 'Check-in GPS')}
            </span>
          </button>
        </div>
      </div>

      {/* ── 3. STATUT, ACTION & MONTANT ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12
        }}
      >
        <FormField label={t('pipeline.status')}>
          <div style={{ display: 'flex', gap: 8 }}>
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatus(opt.value as typeof status)}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: `1px solid ${status === opt.value ? 'rgba(47, 91, 234, 0.5)' : 'var(--border)'}`,
                  background: status === opt.value ? 'rgba(47, 91, 234, 0.1)' : 'transparent',
                  color: status === opt.value ? 'var(--primary, #2F5BEA)' : 'var(--muted-foreground)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 200ms ease'
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </FormField>

        {status !== 'conclue' && (
          <FormField label={t('pipeline.nextAction')}>
            <Input
              placeholder={t('pipeline.placeholderNextAction')}
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
            />
          </FormField>
        )}

        <FormField
          label={
            status === 'conclue'
              ? isEn
                ? 'Closed lines'
                : 'Nombre de lignes conclues'
              : isEn
                ? 'Number of lines'
                : 'Nombre de lignes'
          }
        >
          <Input
            type="number"
            min={1}
            step={1}
            placeholder="1"
            value={lineCount}
            onChange={(e) => setLineCount(e.target.value)}
          />
        </FormField>

        <FormField
          label={
            status === 'conclue'
              ? isEn
                ? `Closed amount (${currency || 'FCFA'})`
                : `Montant conclu (${currency || 'FCFA'})`
              : t('pipeline.estimatedValue') || `Montant estimé (${currency || 'FCFA'})`
          }
        >
          <Input
            type="number"
            placeholder="Ex: 500000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </FormField>
      </div>

      {/* ── 4. NOTES COMMERCIALES / NATURE DE L'OFFRE (si Conclue) ── */}
      <div
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '12px 14px'
        }}
      >
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '.07em',
            color: 'var(--muted-foreground)',
            marginBottom: 8
          }}
        >
          <FileText size={13} style={{ flexShrink: 0 }} />
          {status === 'conclue'
            ? isEn
              ? 'Offer nature'
              : "Nature de l'offre"
            : t('pipeline.notesLabel')}
          <span
            style={{
              fontWeight: 400,
              color: 'var(--muted-foreground)',
              opacity: 0.75,
              textTransform: 'none',
              letterSpacing: 0
            }}
          >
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
            el.style.height = `${Math.min(el.scrollHeight, 180)}px`
          }}
          rows={1}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: 'var(--secondary)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: '9px 12px',
            fontSize: 13,
            color: 'var(--foreground)',
            resize: 'none',
            overflowY: 'auto',
            outline: 'none',
            fontFamily: 'inherit',
            lineHeight: 1.5,
            transition: 'border-color 200ms ease',
            minHeight: 42,
            maxHeight: 180
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--primary, #2F5BEA)'
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)'
          }}
        />
      </div>

      {error ? <p style={{ fontSize: 13, color: '#f87171', margin: 0 }}>{error}</p> : null}

      <div>
        <Button type="submit" variant="primary" size="md" loading={mutation.isPending}>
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
