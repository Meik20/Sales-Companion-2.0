'use client'

import React, { useState, useRef, useEffect } from 'react'
import { LoadingState } from '@/components/feedback/index'
import {
  Phone,
  MapPin,
  MessageSquare,
  Mail,
  FileText,
  Calendar,
  Send,
  Loader2,
  Clock,
  User,
  Plus,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ArrowRight,
  Banknote,
  Edit3,
  AlertTriangle,
  Navigation,
  Check,
  X
} from 'lucide-react'
import type { PipelineActivityType, PipelineActivityItem } from '@sales-companion/shared'
import {
  usePipelineActivities,
  useAddPipelineActivity,
  type ActivityLocation
} from '@/features/pipeline/hooks/usePipelineActivities'
import { useTranslation } from '@/providers/I18nProvider'
import { useToast } from '@/hooks/useToast'
import { formatCompactAmount } from '@/lib/formatters'
import { getItemLineCount } from '@/lib/pipeline-metrics'

interface PipelineActivityTimelineProps {
  pipelineItemId: string
  companyName: string
  readOnly?: boolean
  amount?: number | null
  lineCount?: number | null
  currency?: string | null
  agingWarning?: string | null
  nextFollowUp?: string | null
  notes?: string | null
  onUpdateAmount?: (amount: number | null) => Promise<void>
  onUpdateLineCount?: (lineCount: number) => Promise<void>
}

const ACTIVITY_TYPES: {
  id: PipelineActivityType
  labelFr: string
  labelEn: string
  icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>
  color: string
  bgColor: string
}[] = [
  {
    id: 'call',
    labelFr: 'Appel',
    labelEn: 'Call',
    icon: Phone,
    color: '#3b82f6',
    bgColor: 'rgba(59, 130, 246, 0.12)'
  },
  {
    id: 'visit',
    labelFr: 'Visite terrain',
    labelEn: 'Field Visit',
    icon: MapPin,
    color: '#10b981',
    bgColor: 'rgba(16, 185, 129, 0.12)'
  },
  {
    id: 'whatsapp',
    labelFr: 'WhatsApp',
    labelEn: 'WhatsApp',
    icon: MessageSquare,
    color: '#22c55e',
    bgColor: 'rgba(34, 197, 94, 0.12)'
  },
  {
    id: 'email',
    labelFr: 'Email',
    labelEn: 'Email',
    icon: Mail,
    color: '#8b5cf6',
    bgColor: 'rgba(139, 92, 246, 0.12)'
  },
  {
    id: 'note',
    labelFr: 'Note interne',
    labelEn: 'Note',
    icon: FileText,
    color: '#f59e0b',
    bgColor: 'rgba(245, 158, 11, 0.12)'
  }
]

const COMMON_OUTCOMES: { id: string; labelFr: string; labelEn: string }[] = [
  { id: 'reached', labelFr: 'Échange positif / Intéressé', labelEn: 'Positive discussion' },
  { id: 'meeting_scheduled', labelFr: 'RDV fixé', labelEn: 'Meeting scheduled' },
  { id: 'quote_requested', labelFr: 'Devis demandé', labelEn: 'Quote requested' },
  { id: 'no_answer', labelFr: 'Sans réponse / Injoignable', labelEn: 'No answer' },
  { id: 'decision_maker_absent', labelFr: 'Décideur absent', labelEn: 'Decision-maker absent' }
]

export function PipelineActivityTimeline({
  pipelineItemId,
  companyName,
  readOnly = false,
  amount,
  lineCount,
  currency,
  agingWarning,
  nextFollowUp,
  notes,
  onUpdateAmount,
  onUpdateLineCount
}: PipelineActivityTimelineProps) {
  const { lang, t } = useTranslation()
  const { pushToast } = useToast()
  const isEn = lang === 'en'

  const { data: activities = [], isLoading } = usePipelineActivities(pipelineItemId)
  const addMutation = useAddPipelineActivity(pipelineItemId)

  const [showForm, setShowForm] = useState(false)
  const [selectedType, setSelectedType] = useState<PipelineActivityType>('call')
  const [summary, setSummary] = useState('')
  const [outcome, setOutcome] = useState<string>('')
  const [nextFollowUpDate, setNextFollowUpDate] = useState('')
  const [location, setLocation] = useState<ActivityLocation | null>(null)
  const [isLocating, setIsLocating] = useState(false)

  // Montant d'offre local : synchronisé avec props mais mis à jour immédiatement en local
  const [currentAmount, setCurrentAmount] = useState<number | null | undefined>(amount)
  const [isEditingAmount, setIsEditingAmount] = useState(false)
  const [tempAmount, setTempAmount] = useState(amount != null ? String(amount) : '')
  const [savingAmount, setSavingAmount] = useState(false)

  useEffect(() => {
    setCurrentAmount(amount)
    setTempAmount(amount != null ? String(amount) : '')
  }, [amount])

  const normalizedLineCount = getItemLineCount({ lineCount })
  const [currentLineCount, setCurrentLineCount] = useState<number>(normalizedLineCount)
  const [isEditingLineCount, setIsEditingLineCount] = useState(false)
  const [tempLineCount, setTempLineCount] = useState(String(normalizedLineCount))
  const [savingLineCount, setSavingLineCount] = useState(false)

  useEffect(() => {
    const next = getItemLineCount({ lineCount })
    setCurrentLineCount(next)
    setTempLineCount(String(next))
  }, [lineCount])

  // Précision et seuils de qualité GPS
  const [liveAccuracyTimeline, setLiveAccuracyTimeline] = useState<number | null>(null)
  const GPS_ACCEPT_THRESHOLD = 100
  const GPS_MAX_THRESHOLD = 500
  const GPS_TIMEOUT_MS = 20000

  const watchIdTimelineRef = useRef<number | null>(null)
  const timeoutTimelineRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bestPosTimelineRef = useRef<GeolocationPosition | null>(null)

  function stopWatchTimeline() {
    if (watchIdTimelineRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdTimelineRef.current)
      watchIdTimelineRef.current = null
    }
    if (timeoutTimelineRef.current !== null) {
      clearTimeout(timeoutTimelineRef.current)
      timeoutTimelineRef.current = null
    }
  }

  function acceptPositionTimeline(pos: GeolocationPosition) {
    stopWatchTimeline()
    setIsLocating(false)
    setLiveAccuracyTimeline(null)
    const loc = {
      latitude: Number(pos.coords.latitude.toFixed(6)),
      longitude: Number(pos.coords.longitude.toFixed(6)),
      accuracy: Math.round(pos.coords.accuracy)
    }
    setLocation(loc)
    pushToast({
      type: 'success',
      title: isEn ? 'GPS check-in verified' : 'Check-in GPS certifié',
      description: `Lat: ${loc.latitude.toFixed(4)}, Lng: ${loc.longitude.toFixed(4)} (±${loc.accuracy}m)`
    })
  }

  const handleGetLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      pushToast({
        type: 'error',
        title: isEn ? 'Geolocation unavailable' : 'Géolocalisation indisponible',
        description: isEn
          ? 'Your device does not support geolocation.'
          : 'Votre appareil ne supporte pas la géolocalisation.'
      })
      return
    }

    stopWatchTimeline()
    setIsLocating(true)
    setLiveAccuracyTimeline(null)
    bestPosTimelineRef.current = null

    watchIdTimelineRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveAccuracyTimeline(Math.round(pos.coords.accuracy))
        if (
          bestPosTimelineRef.current === null ||
          pos.coords.accuracy < bestPosTimelineRef.current.coords.accuracy
        ) {
          bestPosTimelineRef.current = pos
        }
        if (pos.coords.accuracy <= GPS_ACCEPT_THRESHOLD) {
          acceptPositionTimeline(pos)
        }
      },
      (err) => {
        stopWatchTimeline()
        setIsLocating(false)
        setLiveAccuracyTimeline(null)
        let description: string
        if (err.code === 1) {
          description = isEn
            ? 'GPS access denied. Please allow location in your browser settings.'
            : 'Accès GPS refusé. Autorisez la localisation dans les paramètres de votre navigateur.'
        } else if (err.code === 2) {
          description = isEn
            ? 'GPS position unavailable. Try moving to an open area.'
            : 'Position GPS indisponible. Déplacez-vous vers un espace ouvert.'
        } else if (err.code === 3) {
          description = isEn
            ? 'GPS acquisition timed out. Please try again.'
            : 'Délai GPS dépassé. Veuillez réessayer.'
        } else {
          description = isEn ? 'Could not acquire GPS position.' : 'Position non acquise.'
        }
        pushToast({ type: 'error', title: isEn ? 'GPS error' : 'Erreur GPS', description })
      },
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 0 }
    )

    timeoutTimelineRef.current = setTimeout(() => {
      stopWatchTimeline()
      setIsLocating(false)
      setLiveAccuracyTimeline(null)
      const best = bestPosTimelineRef.current
      if (best && best.coords.accuracy <= GPS_MAX_THRESHOLD) {
        acceptPositionTimeline(best)
      } else {
        pushToast({
          type: 'error',
          title: isEn ? 'GPS signal too imprecise' : 'Signal GPS trop imprécis',
          description: isEn
            ? `Precision: ±${best ? Math.round(best.coords.accuracy) : '?'}m. Move to an open area and try again.`
            : `Précision : ±${best ? Math.round(best.coords.accuracy) : '?'}m. Déplacez-vous et réessayez.`
        })
      }
    }, GPS_TIMEOUT_MS)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!summary.trim()) {
      pushToast({
        type: 'error',
        title: isEn ? 'Summary required' : 'Compte-rendu requis'
      })
      return
    }

    try {
      await addMutation.mutateAsync({
        type: selectedType,
        summary: summary.trim(),
        outcome: outcome.trim() || null,
        nextFollowUpDate: nextFollowUpDate.trim() || null,
        location: location || null
      })

      pushToast({
        type: 'success',
        title: isEn ? 'Activity logged' : 'Interaction enregistrée'
      })

      setSummary('')
      setOutcome('')
      setNextFollowUpDate('')
      setLocation(null)
      setShowForm(false)
    } catch (err) {
      pushToast({
        type: 'error',
        title: isEn ? 'Error saving activity' : "Erreur d'enregistrement",
        description: err instanceof Error ? err.message : 'Erreur inconnue'
      })
    }
  }

  const getTypeMeta = (type: PipelineActivityType) => {
    return ACTIVITY_TYPES.find((t) => t.id === type) || ACTIVITY_TYPES[0]!
  }

  return (
    <div
      style={{
        background: 'var(--card)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: '12px 14px',
        marginTop: 14
      }}
    >
      {/* Header avec Titre, Alerte Durée au survol, Valeur de l'offre et Action */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
          flexWrap: 'wrap',
          gap: 8
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: 'rgba(47, 91, 234, 0.12)',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Clock size={13} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <h4
                style={{
                  margin: 0,
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--foreground, #f1f5f9)'
                }}
              >
                {isEn ? 'Activity Timeline & Field Log' : "Journal d'Activité & Historique Terrain"}
              </h4>
              {/* Symbole rouge de la note d'alerte avec infobulle au survol */}
              {agingWarning && (
                <div
                  title={agingWarning}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'help',
                    color: '#ef4444',
                    background: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    borderRadius: 6,
                    padding: '2px 7px',
                    gap: 4
                  }}
                >
                  <AlertTriangle size={13} style={{ color: '#ef4444' }} />
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#ef4444' }}>
                    {isEn ? 'Stagnant' : 'Alerte stagnation'}
                  </span>
                </div>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted-foreground, #94a3b8)' }}>
              {activities.length}{' '}
              {activities.length > 1
                ? isEn
                  ? 'interactions recorded'
                  : 'interactions enregistrées'
                : isEn
                  ? 'interaction recorded'
                  : 'interaction enregistrée'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* Valeur de l'offre intégrée */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: 6,
              padding: '3px 8px'
            }}
          >
            <Banknote size={12} style={{ color: '#10b981' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  color: '#6ee7b7',
                  letterSpacing: '0.04em'
                }}
              >
                {isEn ? 'Offer' : 'Offre'}
              </span>
              {!isEditingAmount ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: '#10b981' }}>
                    {currentAmount != null && currentAmount > 0
                      ? `${formatCompactAmount(currentAmount, lang)} ${currency || ''}`
                      : `0 ${currency || ''}`}
                  </span>
                  {!readOnly && onUpdateAmount && (
                    <button
                      type="button"
                      onClick={() => {
                        setTempAmount(currentAmount != null ? String(currentAmount) : '')
                        setIsEditingAmount(true)
                      }}
                      title={isEn ? 'Edit amount' : 'Modifier le montant'}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#6ee7b7',
                        cursor: 'pointer',
                        padding: 2,
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      <Edit3 size={11} />
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <input
                    type="number"
                    min="0"
                    step="5000"
                    value={tempAmount}
                    onChange={(e) => setTempAmount(e.target.value)}
                    placeholder="ex: 500000"
                    style={{
                      width: 90,
                      background: 'var(--secondary)',
                      border: '1px solid rgba(16, 185, 129, 0.5)',
                      borderRadius: 4,
                      padding: '2px 6px',
                      fontSize: 11,
                      color: '#10b981',
                      fontWeight: 700,
                      outline: 'none'
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingAmount}
                    onClick={async () => {
                      setSavingAmount(true)
                      try {
                        const val = tempAmount.trim() ? parseFloat(tempAmount) : null
                        await onUpdateAmount?.(val)
                        setCurrentAmount(val)
                        setIsEditingAmount(false)
                      } catch (saveErr) {
                        pushToast({
                          type: 'error',
                          title: isEn ? 'Save error' : "Erreur d'enregistrement",
                          description: saveErr instanceof Error ? saveErr.message : 'Erreur inconnue'
                        })
                      } finally {
                        setSavingAmount(false)
                      }
                    }}
                    style={{
                      background: '#10b981',
                      border: 'none',
                      borderRadius: 4,
                      color: '#fff',
                      padding: '2px 6px',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Check size={11} strokeWidth={3} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingAmount(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#94a3b8',
                      padding: '2px 4px',
                      fontSize: 10,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              )}
            </div>

            {/* Nombre de lignes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginLeft: 10, paddingLeft: 10, borderLeft: '1px solid rgba(16, 185, 129, 0.2)' }}>
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  color: '#6ee7b7',
                  letterSpacing: '0.04em'
                }}
              >
                {isEn ? 'Lines' : 'Lignes'}
              </span>
              {!isEditingLineCount ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: '#10b981' }}>
                    {currentLineCount}
                  </span>
                  {!readOnly && onUpdateLineCount && (
                    <button
                      type="button"
                      onClick={() => {
                        setTempLineCount(String(currentLineCount))
                        setIsEditingLineCount(true)
                      }}
                      title={isEn ? 'Edit number of lines' : 'Modifier le nombre de lignes'}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#6ee7b7',
                        cursor: 'pointer',
                        padding: 2,
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      <Edit3 size={11} />
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={tempLineCount}
                    onChange={(e) => setTempLineCount(e.target.value)}
                    style={{
                      width: 56,
                      background: 'var(--secondary)',
                      border: '1px solid rgba(16, 185, 129, 0.5)',
                      borderRadius: 4,
                      padding: '2px 6px',
                      fontSize: 11,
                      color: '#10b981',
                      fontWeight: 700,
                      outline: 'none'
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingLineCount}
                    onClick={async () => {
                      setSavingLineCount(true)
                      try {
                        const val = Math.max(1, Math.round(Number(tempLineCount) || 1))
                        await onUpdateLineCount?.(val)
                        setCurrentLineCount(val)
                        setIsEditingLineCount(false)
                      } catch (saveErr) {
                        pushToast({
                          type: 'error',
                          title: isEn ? 'Save error' : "Erreur d'enregistrement",
                          description: saveErr instanceof Error ? saveErr.message : 'Erreur inconnue'
                        })
                      } finally {
                        setSavingLineCount(false)
                      }
                    }}
                    style={{
                      background: '#10b981',
                      border: 'none',
                      borderRadius: 4,
                      color: '#fff',
                      padding: '2px 6px',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Check size={11} strokeWidth={3} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingLineCount(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#94a3b8',
                      padding: '2px 4px',
                      fontSize: 10,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bouton Noter une interaction (uniquement pour les commerciaux actifs, masqué pour SM et TM) */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowForm(!showForm)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid rgba(99, 102, 241, 0.3)',
                background: showForm ? 'rgba(99, 102, 241, 0.2)' : 'rgba(99, 102, 241, 0.1)',
                color: 'var(--primary, #818cf8)',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 150ms ease'
              }}
            >
              {showForm ? <ChevronUp size={13} /> : <Plus size={13} />}
              <span>
                {showForm
                  ? isEn
                    ? 'Close form'
                    : 'Fermer la saisie'
                  : isEn
                    ? '+ Log interaction'
                    : '+ Noter une interaction'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bandeau contextuel discret (prochaine relance / note initiale si existantes) */}
      {(nextFollowUp || notes) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid var(--border, rgba(255, 255, 255, 0.06))',
            marginBottom: 14,
            fontSize: 12
          }}
        >
          {nextFollowUp && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#f59e0b' }}>
              <Calendar size={13} />
              <span>
                {isEn ? 'Next follow-up:' : 'Prochaine relance :'}{' '}
                <strong>{nextFollowUp}</strong>
              </span>
            </div>
          )}
          {notes && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                color: 'var(--muted-foreground, #94a3b8)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 400
              }}
            >
              <FileText size={13} style={{ flexShrink: 0 }} />
              <span title={notes}>
                {isEn ? 'Note:' : 'Note :'}{' '}
                <em style={{ color: 'var(--foreground, #f1f5f9)' }}>{notes}</em>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Quick Add Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          style={{
            background: 'var(--secondary)',
            border: '1px solid var(--border, rgba(255,255,255,0.1))',
            borderRadius: 12,
            padding: 16,
            marginBottom: 18
          }}
        >
          <div style={{ marginBottom: 12 }}>
            <label
              style={{
                display: 'block',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--muted-foreground, #94a3b8)',
                marginBottom: 6
              }}
            >
              {isEn ? 'Interaction Type' : "Type d'interaction"}
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ACTIVITY_TYPES.map((tMeta) => {
                const IconComponent = tMeta.icon
                const isSelected = selectedType === tMeta.id
                return (
                  <button
                    key={tMeta.id}
                    type="button"
                    onClick={() => setSelectedType(tMeta.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 10px',
                      borderRadius: 8,
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: isSelected
                        ? `1.5px solid ${tMeta.color}`
                        : '1px solid var(--border, rgba(255,255,255,0.08))',
                      background: isSelected ? tMeta.bgColor : 'transparent',
                      color: isSelected ? tMeta.color : 'var(--muted-foreground, #94a3b8)',
                      transition: 'all 120ms ease'
                    }}
                  >
                    <IconComponent size={12} />
                    <span>{isEn ? tMeta.labelEn : tMeta.labelFr}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Field Mobility – GPS Check-in for visits */}
          {selectedType === 'visit' && (
            <div
              style={{
                marginBottom: 12,
                padding: '8px 12px',
                borderRadius: 8,
                background: location ? 'rgba(16, 185, 129, 0.08)' : 'rgba(59, 130, 246, 0.06)',
                border: location
                  ? '1px solid rgba(16, 185, 129, 0.3)'
                  : '1px dashed rgba(59, 130, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Navigation
                  size={14}
                  style={{ color: location ? '#10b981' : '#60a5fa' }}
                />
                <span style={{ fontSize: 11.5, color: 'var(--foreground, #f1f5f9)' }}>
                  {location ? (
                    <>
                      <strong>{isEn ? 'GPS Verified' : 'Check-in certifié'} :</strong>{' '}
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
                    </>
                  ) : isLocating && liveAccuracyTimeline !== null ? (
                    <span style={{ color: '#f59e0b' }}>
                      {isEn ? 'Improving…' : 'Amélioration…'}{' '}
                      <strong>±{liveAccuracyTimeline}m</strong>
                      {liveAccuracyTimeline > 500 && (
                        <span style={{ marginLeft: 4, opacity: 0.7, fontSize: 10.5 }}>
                          ({isEn ? 'searching GPS' : 'recherche GPS'})
                        </span>
                      )}
                    </span>
                  ) : (
                    <span>
                      {isEn
                        ? 'Field visit: verify your location on site'
                        : 'Visite terrain : certifiez votre passage sur place'}
                    </span>
                  )}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                {isLocating && (
                  <button
                    type="button"
                    onClick={() => { stopWatchTimeline(); setIsLocating(false); setLiveAccuracyTimeline(null) }}
                    title={isEn ? 'Cancel GPS' : 'Annuler GPS'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 24,
                      height: 24,
                      borderRadius: 5,
                      border: '1px solid rgba(239,68,68,0.3)',
                      background: 'rgba(239,68,68,0.08)',
                      color: '#f87171',
                      cursor: 'pointer'
                    }}
                  >
                    <X size={11} />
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
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: 'none',
                    background: location ? 'rgba(16, 185, 129, 0.2)' : isLocating ? 'rgba(59,130,246,0.3)' : '#3b82f6',
                    color: location ? '#10b981' : '#ffffff',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: isLocating ? 'not-allowed' : 'pointer',
                    opacity: isLocating ? 0.85 : 1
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
                        ? isEn ? 'Update GPS' : 'Actualiser GPS'
                        : isEn ? 'GPS Check-in' : 'Check-in GPS'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Quick Outcome pills */}
          <div style={{ marginBottom: 12 }}>
            <label
              style={{
                display: 'block',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--muted-foreground, #94a3b8)',
                marginBottom: 6
              }}
            >
              {isEn ? 'Result / Outcome (optional)' : 'Résultat / Issue (optionnel)'}
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {COMMON_OUTCOMES.map((o) => {
                const isSelected = outcome === (isEn ? o.labelEn : o.labelFr)
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() =>
                      setOutcome(isSelected ? '' : isEn ? o.labelEn : o.labelFr)
                    }
                    style={{
                      fontSize: 10.5,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: isSelected
                        ? '1px solid #10b981'
                        : '1px solid var(--border, rgba(255,255,255,0.08))',
                      background: isSelected ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.03)',
                      color: isSelected ? '#10b981' : 'var(--muted-foreground, #94a3b8)',
                      cursor: 'pointer'
                    }}
                  >
                    {isEn ? o.labelEn : o.labelFr}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Summary / Notes */}
          <div style={{ marginBottom: 12 }}>
            <label
              style={{
                display: 'block',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--muted-foreground, #94a3b8)',
                marginBottom: 6
              }}
            >
              {isEn ? 'Interaction Details & Discussion' : 'Compte-rendu & Éléments discutés *'}
            </label>
            <textarea
              required
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={
                isEn
                  ? 'Key discussion points, objections raised, prospect needs...'
                  : 'Points abordés, objections soulevées, attentes du prospect...'
              }
              style={{
                width: '100%',
                background: 'var(--card)',
                border: '1px solid var(--border, rgba(255,255,255,0.12))',
                borderRadius: 8,
                padding: '8px 12px',
                color: 'var(--foreground, #f1f5f9)',
                fontSize: 12.5,
                outline: 'none',
                resize: 'vertical',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Follow-up date + Submit */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={13} style={{ color: 'var(--muted-foreground, #94a3b8)' }} />
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                style={{
                  background: 'var(--card)',
                  border: '1px solid var(--border, rgba(255,255,255,0.12))',
                  borderRadius: 6,
                  padding: '4px 8px',
                  color: 'var(--foreground, #f1f5f9)',
                  fontSize: 11.5
                }}
                title={isEn ? 'Next follow-up date' : 'Date de prochaine relance'}
              />
              <span style={{ fontSize: 11, color: 'var(--muted-foreground, #94a3b8)' }}>
                {isEn ? 'Next follow-up' : 'Prochaine relance'}
              </span>
            </div>

            <button
              type="submit"
              disabled={addMutation.isPending}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 8,
                background: '#4f46e5',
                color: '#ffffff',
                border: 'none',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: addMutation.isPending ? 'not-allowed' : 'pointer',
                boxShadow: '0 2px 6px rgba(79, 70, 229, 0.35)'
              }}
            >
              {addMutation.isPending ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Send size={13} />
              )}
              <span>{isEn ? 'Save Interaction' : "Enregistrer l'interaction"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Timeline Stream */}
      {isLoading ? (
        <LoadingState />
      ) : activities.length === 0 ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            background: 'rgba(255,255,255,0.02)',
            borderRadius: 10,
            border: '1px dashed var(--border, rgba(255,255,255,0.1))'
          }}
        >
          <Clock size={22} style={{ color: 'var(--muted-foreground, #64748b)', margin: '0 auto 8px' }} />
          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground, #94a3b8)' }}>
            {isEn
              ? 'No interactions logged yet for this opportunity.'
              : "Aucune interaction enregistrée pour cette opportunité."}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--muted-foreground, #64748b)' }}>
            {isEn
              ? 'Click "+ Log interaction" above to record a call, visit, or note.'
              : 'Cliquez sur "+ Noter une interaction" ci-dessus pour consigner un appel, une visite ou un échange.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activities.map((act) => {
            const meta = getTypeMeta(act.type)
            const Icon = meta.icon
            const formattedDate = new Date(act.createdAt).toLocaleString(isEn ? 'en-US' : 'fr-FR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })

            return (
              <div
                key={act.id}
                style={{
                  display: 'flex',
                  gap: 12,
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--secondary)',
                  border: '1px solid var(--border, rgba(255,255,255,0.06))'
                }}
              >
                {/* Type Icon Badge */}
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    background: meta.bgColor,
                    color: meta.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                  title={isEn ? meta.labelEn : meta.labelFr}
                >
                  <Icon size={15} />
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 6,
                      marginBottom: 4
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: meta.bgColor,
                          color: meta.color
                        }}
                      >
                        {isEn ? meta.labelEn : meta.labelFr}
                      </span>
                      {act.outcome && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10b981',
                            border: '1px solid rgba(16, 185, 129, 0.25)'
                          }}
                        >
                          {act.outcome}
                        </span>
                      )}
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--foreground, #f1f5f9)' }}>
                        {act.performedByName}
                      </span>
                      {act.performedByRole && (
                        <span
                          style={{
                            fontSize: 9.5,
                            color: 'var(--muted-foreground, #64748b)',
                            textTransform: 'capitalize'
                          }}
                        >
                          ({act.performedByRole === 'team_manager' ? 'Superviseur' : act.performedByRole})
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 10.5, color: 'var(--muted-foreground, #64748b)' }}>
                      {formattedDate}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: '4px 0 0',
                      fontSize: 12.5,
                      color: 'var(--foreground, #e2e8f0)',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {act.summary}
                  </p>

                  {act.nextFollowUpDate && (
                    <div
                      style={{
                        marginTop: 6,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10.5,
                        color: '#f59e0b',
                        fontWeight: 600
                      }}
                    >
                      <Calendar size={10} />
                      <span>
                        {isEn ? 'Follow-up planned:' : 'Relance prévue :'}{' '}
                        {new Date(act.nextFollowUpDate).toLocaleDateString(isEn ? 'en-US' : 'fr-FR')}
                      </span>
                    </div>
                  )}

                  {(act as any).location && (
                    <div style={{ marginTop: 6 }}>
                      <a
                        href={`https://www.google.com/maps?q=${(act as any).location.latitude},${(act as any).location.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10.5,
                          color: '#10b981',
                          textDecoration: 'none',
                          background: 'rgba(16, 185, 129, 0.08)',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          padding: '2px 8px',
                          borderRadius: 6,
                          fontWeight: 600,
                          transition: 'all 150ms'
                        }}
                        title={isEn ? 'Open in Google Maps' : 'Ouvrir dans Google Maps'}
                      >
                        <Navigation size={10} />
                        <span>
                          {isEn ? 'Field GPS Check-in' : 'Check-in GPS certifié'}{' '}
                          <span style={{ opacity: 0.75, fontWeight: 400 }}>
                            ({(act as any).location.latitude.toFixed(4)}, {(act as any).location.longitude.toFixed(4)})
                          </span>
                        </span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

