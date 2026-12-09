'use client'

import { useState, useEffect, useMemo } from 'react'
import { Badge, ConfirmDialog, CardActionsMenu } from '@/components/ui/index'
import { Button } from '@/components/ui/Button'
import { useDeletePipelineItem } from '@/features/pipeline/hooks/useDeletePipelineItem'
import { useUpdatePipelineItem } from '@/features/pipeline/hooks/useUpdatePipelineItem'
import { getWhatsAppUrl } from '@/utils/whatsapp'
import { WhatsAppActionMenu } from './WhatsAppActionMenu'
import { MarkAsLostModal } from './MarkAsLostModal'
import { PipelineActivityTimeline } from './PipelineActivityTimeline'
import { LOSS_REASONS } from '@sales-companion/shared'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from '@/providers/I18nProvider'
import {
  Building2,
  MapPin,
  Phone,
  Mail,
  User,
  Calendar,
  AlertTriangle,
  X,
  Edit3,
  Save,
  RotateCcw,
  CheckCircle,
  ChevronRight,
  ChevronLeft,
  MessageSquare,
  LayoutGrid,
  List,
  TrendingUp,
  Handshake,
  Check,
  Clock,
  CheckCircle2,
  XCircle,
  Navigation
} from 'lucide-react'
import { getPipelineAging } from '@/lib/pipelineAging'
import { getItemLineCount } from '@/lib/pipeline-metrics'
import { getOrgDateKey, isPendingMigrationDeal } from '@/lib/monthly-cycle'
import { PipelineCardBadges } from './PipelineCardBadges'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'

import { UserPipelineKanban } from './UserPipelineKanban'
import { DeadlineBadge } from '@/components/ui/DeadlineBadge'

type PipelineItem = {
  id: string
  companyName: string
  status: string
  companyCity?: string | null
  companyQuarter?: string | null
  companyRegion?: string | null
  quarter?: string | null
  region?: string | null
  country?: string | null
  companyCountry?: string | null
  companySector?: string | null
  companyPhone?: string | null
  companyEmail?: string | null
  phone?: string | null
  email?: string | null
  note?: string | null
  notes?: string | null
  nextAction?: string | null
  nextDate?: string | null
  nextFollowUp?: string | null
  amount?: number | null
  lineCount?: number | null
  currency?: string | null
  assignedByName?: string | null
  managerUid?: string | null
  sourceId?: string | null
  transferDeadline?: string | null
  assignmentDeadline?: string | null
  firstActionAt?: string | null
  lossReason?: string | null
  lossNotes?: string | null
  lostAt?: string | null
  reactivationDate?: string | null
  lastVisitLocation?: {
    latitude: number
    longitude: number
    accuracy?: number | null
    address?: string | null
    visitedAt?: string | null
  } | null
  previousAssignees?: {
    userId: string
    memberName: string
    assignedAt: string
  }[]
  createdAt?: any
  updatedAt?: any
  assignedAt?: any
  enteredAt?: any
}

type Props = {
  items: PipelineItem[]
  onStatusChange?: (id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') => void
  activeStage?: 'prospection' | 'negociation' | 'conclue' | 'perdue' | null
  currency?: string | null
  countryCode?: string | null
}

const statusVariant: Record<string, 'info' | 'warning' | 'success' | 'danger'> = {
  prospection: 'info',
  prospect: 'info',
  negociation: 'warning',
  negotiation: 'warning',
  conclue: 'success',
  conclusion: 'success',
  perdue: 'danger',
  lost: 'danger'
}

// ── Contact Detail Modal ────────────────────────────────────────────────
// ── Contact Detail Modal ────────────────────────────────────────────────
function ProspectModal({
  item: initialItem,
  onClose,
  onStatusChange,
  statusLabel,
  onItemUpdate,
  currency: orgCurrency,
  countryCode
}: {
  item: PipelineItem
  onClose: () => void
  onStatusChange?: (id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') => void
  statusLabel: Record<string, string>
  onItemUpdate?: (updated: PipelineItem) => void
  currency?: string | null
  countryCode?: string | null
}) {
  const { t, lang } = useTranslation()
  const { currency: fallbackCurrency } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const updateMutation = useUpdatePipelineItem()
  const { pushToast } = useToast()

  const [item, setItem] = useState(initialItem)

  useEffect(() => {
    setItem(initialItem)
  }, [initialItem])

  const [noteText, setNoteText] = useState(item.notes ?? item.note ?? '')
  const [amountVal, setAmountVal] = useState<string>(item.amount != null ? String(item.amount) : '')
  const [followUpVal, setFollowUpVal] = useState<string>(item.nextFollowUp ?? item.nextDate ?? '')
  const [noteSaving, setNoteSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [showLostModal, setShowLostModal] = useState(false)

  useEffect(() => {
    setNoteText(item.notes ?? item.note ?? '')
    setAmountVal(item.amount != null ? String(item.amount) : '')
    setFollowUpVal(item.nextFollowUp ?? item.nextDate ?? '')
  }, [item])

  async function handleSaveNote() {
    setNoteSaving(true)
    try {
      const parsedAmount = amountVal.trim() ? parseFloat(amountVal.replace(/\s+/g, '')) : null
      const validAmount = parsedAmount && !isNaN(parsedAmount) ? parsedAmount : null
      await updateMutation.mutateAsync({
        id: item.id,
        data: {
          notes: noteText,
          amount: validAmount,
          nextFollowUp: followUpVal.trim() || null
        }
      })
      const updated: PipelineItem = {
        ...item,
        notes: noteText,
        note: noteText,
        amount: validAmount ?? undefined,
        nextFollowUp: followUpVal.trim() || undefined,
        nextDate: followUpVal.trim() || undefined
      }
      setItem(updated)
      onItemUpdate?.(updated)
      pushToast({
        type: 'success',
        title: t('pipeline.notesSaved') || 'Modifications enregistrées'
      })
      setIsEditing(false)
    } catch {
      pushToast({ type: 'error', title: t('pipeline.notesSaveError') })
    } finally {
      setNoteSaving(false)
    }
  }

  const originalNote = item.notes ?? item.note ?? ''
  const originalAmount = item.amount != null ? String(item.amount) : ''
  const originalFollowUp = item.nextFollowUp ?? item.nextDate ?? ''
  const isChanged =
    noteText !== originalNote || amountVal !== originalAmount || followUpVal !== originalFollowUp

  const filteredPreviousAssignees = (item.previousAssignees || []).filter((pa) => {
    if (item.managerUid && pa.userId === item.managerUid) return false
    if (item.assignedByName && pa.memberName === item.assignedByName) return false
    return true
  })

  const isOverdue = Boolean(
    (item.nextFollowUp || item.nextDate) &&
    (item.nextFollowUp || item.nextDate)! < getOrgDateKey(countryCode) &&
    item.status !== 'conclue' &&
    item.status !== 'conclusion'
  )

  const isConclue = item.status === 'conclue' || item.status === 'conclusion'
  const aging = getPipelineAging(
    item.createdAt || item.enteredAt,
    item.status,
    item.assignedAt,
    item.updatedAt,
    lang,
    countryCode
  )

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 999,
          background: 'rgba(0,0,0,0.55)',
          backdropFilter: 'blur(4px)'
        }}
      />

      {/* Modal */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px 16px',
          pointerEvents: 'none'
        }}
      >
        <div
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            width: '100%',
            maxWidth: 520,
            padding: 28,
            pointerEvents: 'auto',
            boxShadow: '0 24px 64px rgba(0,0,0,0.35)',
            maxHeight: '90vh',
            overflowY: 'auto'
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: 24
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2
                className="font-heading"
                style={{
                  margin: 0,
                  fontSize: 20,
                  fontWeight: 700,
                  color: 'var(--foreground)',
                  lineHeight: 1.2,
                  letterSpacing: '-0.02em'
                }}
              >
                {item.companyName}
              </h2>
              <div
                style={{
                  marginTop: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap'
                }}
              >
                <Badge variant={statusVariant[item.status] ?? 'default'}>
                  {statusLabel[item.status] ?? item.status}
                </Badge>
                <div
                  title={`${lang === 'en' ? 'Entry date:' : "Date d'entrée :"} ${aging.enteredDateFormatted} (${aging.relativeTimeFormatted})`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '2px 8px',
                    borderRadius: 20,
                    fontSize: 13,
                    fontWeight: 700,
                    background: aging.bgColor,
                    color: aging.color,
                    border: `1px solid ${aging.borderColor}`
                  }}
                >
                  <Clock size={11} />
                  <span>{aging.badgeText}</span>
                </div>
                {aging.warningMessage && (
                  <div
                    title={aging.warningMessage}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 8px',
                      borderRadius: 20,
                      fontSize: 13,
                      fontWeight: 700,
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#ef4444',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      cursor: 'help'
                    }}
                  >
                    <AlertTriangle size={12} style={{ color: '#ef4444' }} />
                    <span>{aging.daysInPipeline}j</span>
                  </div>
                )}
                {item.assignmentDeadline && (
                  <DeadlineBadge
                    deadline={item.assignmentDeadline}
                    status={item.status}
                    firstActionAt={item.firstActionAt}
                  />
                )}
                <span style={{ fontSize: 11, color: 'var(--muted-foreground, #64748b)' }}>
                  {lang === 'en' ? 'Entered on' : 'Entré le'} {aging.enteredDateFormatted}
                </span>
                {((item as any).pendingMigration === true || isPendingMigrationDeal(item)) && (
                  <div
                    title={
                      lang === 'en'
                        ? 'This deal was closed last month and will be automatically archived to the clients database on the 3rd of this month at 23:59.'
                        : 'Cette affaire a été conclue le mois dernier et sera automatiquement archivée dans la base clients le 3 de ce mois à 23h59.'
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 8px',
                      borderRadius: 20,
                      fontSize: 11,
                      fontWeight: 700,
                      background: 'rgba(217, 119, 6, 0.12)',
                      color: '#d97706',
                      border: '1px solid rgba(217, 119, 6, 0.35)'
                    }}
                  >
                    <Clock size={11} />
                    <span>{lang === 'en' ? 'Pending migration J+3' : 'Migration J+3 en attente'}</span>
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                background: 'var(--secondary)',
                border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                cursor: 'pointer',
                color: 'var(--muted-foreground, #94a3b8)',
                padding: 8,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease',
                marginLeft: 16
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.05)'
                e.currentTarget.style.color = 'var(--foreground, #f1f5f9)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'var(--secondary)'
                e.currentTarget.style.color = 'var(--muted-foreground, #94a3b8)'
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Contact Info */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              background: 'var(--secondary)',
              borderRadius: 10,
              padding: '10px 14px',
              marginBottom: 14,
              border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
              boxShadow: 'inset 0 0 20px rgba(0,0,0,0.1)'
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '.1em',
                color: 'var(--muted-foreground, #94a3b8)',
                marginBottom: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <User size={11} strokeWidth={3} />
              {t('pipeline.contactInfo')}
            </div>

            {item.companySector && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--foreground, #f1f5f9)',
                  fontWeight: 500,
                  background: 'rgba(96, 165, 250, 0.08)',
                  padding: '5px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(96, 165, 250, 0.15)',
                  lineHeight: 1.4,
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center'
                }}
              >
                <Building2 size={13} style={{ color: '#60a5fa', flexShrink: 0 }} />
                <span>{item.companySector}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 2 }}>
              {(item.companyQuarter || item.quarter) && (
                <InfoRow
                  icon={<MapPin size={15} />}
                  label={t('pipeline.quarter') || 'Quartier'}
                  value={(item.companyQuarter || item.quarter)!}
                />
              )}

              {item.companyCity && (
                <InfoRow
                  icon={<MapPin size={15} />}
                  label={t('pipeline.city')}
                  value={item.companyCity}
                />
              )}

              {(item.companyRegion || item.region) && (
                <InfoRow
                  icon={<MapPin size={15} />}
                  label={t('pipeline.region') || 'Région'}
                  value={(item.companyRegion || item.region)!}
                />
              )}

              <InfoRow
                icon={<Phone size={15} />}
                label={t('pipeline.phone')}
                value={
                  item.companyPhone ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <a
                        href={`tel:${item.companyPhone}`}
                        style={{ color: '#60a5fa', textDecoration: 'none', fontWeight: 600 }}
                      >
                        {item.companyPhone}
                      </a>
                      <WhatsAppActionMenu
                        phone={item.companyPhone}
                        companyName={item.companyName}
                        contactName={item.companyCity}
                        countryCode={item.country || item.companyCountry}
                      />
                    </div>
                  ) : (
                    <span
                      style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}
                    >
                      {t('pipeline.notSpecified')}
                    </span>
                  )
                }
              />

              <InfoRow
                icon={<Mail size={15} />}
                label={t('pipeline.email')}
                value={
                  item.companyEmail ? (
                    <a
                      href={`mailto:${item.companyEmail}`}
                      style={{
                        color: '#60a5fa',
                        textDecoration: 'none',
                        fontWeight: 600,
                        wordBreak: 'break-all',
                        lineHeight: 1.4
                      }}
                    >
                      {item.companyEmail}
                    </a>
                  ) : (
                    <span
                      style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}
                    >
                      {t('pipeline.notSpecified')}
                    </span>
                  )
                }
              />

              {/* Action itinéraire GPS */}
              <div style={{ marginTop: 4, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <a
                  href={item.lastVisitLocation
                    ? `https://www.google.com/maps/dir/?api=1&destination=${item.lastVisitLocation.latitude},${item.lastVisitLocation.longitude}`
                    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([item.companyName, item.companyQuarter || item.quarter, item.companyCity].filter(Boolean).join(', '))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 10px',
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#10b981',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    textDecoration: 'none',
                    transition: 'all 150ms ease'
                  }}
                >
                  <Navigation size={12} />
                  <span>
                    {item.lastVisitLocation
                      ? (lang === 'en' ? 'Open GPS Location' : 'Ouvrir position GPS certifiée')
                      : (lang === 'en' ? 'Navigate (Google Maps)' : 'Itinéraire GPS (Google Maps)')}
                  </span>
                  {item.lastVisitLocation?.accuracy && (
                    <span style={{ fontSize: 9.5, opacity: 0.8 }}>(±{item.lastVisitLocation.accuracy}m)</span>
                  )}
                </a>
              </div>
            </div>
          </div>

          {/* Assigné par */}
          {item.assignedByName && (
            <div
              style={{
                fontSize: 12,
                color: 'var(--muted-foreground, #94a3b8)',
                marginBottom: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 4px'
              }}
            >
              <User size={14} style={{ opacity: 0.6 }} />
              <span>
                {t('pipeline.assignedBy')} :{' '}
                <strong style={{ color: 'var(--foreground, #f1f5f9)' }}>
                  {item.assignedByName}
                </strong>
              </span>
            </div>
          )}

          {/* Déjà visité / assigné (excluant le Manager) */}
          {filteredPreviousAssignees.length > 0 && (
            <div
              style={{
                background: 'rgba(239,68,68,0.05)',
                border: '1px solid rgba(239,68,68,0.15)',
                borderRadius: 12,
                padding: '14px 16px',
                marginBottom: 20,
                fontSize: 13,
                color: '#f87171',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong style={{ display: 'block', marginBottom: 4 }}>
                  {t('pipeline.attention') || 'Attention :'}
                </strong>
                {t('pipeline.previouslyVisitedBy') ||
                  'Cette opportunité a déjà été visitée/assignée précédemment à :'}
                <ul style={{ margin: '8px 0 0 0', paddingLeft: 16, fontSize: 12, opacity: 0.9 }}>
                  {filteredPreviousAssignees.map((pa, idx) => (
                    <li key={idx} style={{ marginBottom: 4 }}>
                      <strong>{pa.memberName}</strong> (le{' '}
                      {new Date(pa.assignedAt).toLocaleDateString()})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Lost Deal Intelligence Banner */}
          {(item.status === 'perdue' || item.status === 'lost') && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                marginBottom: 16
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  color: '#ef4444',
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  marginBottom: 6
                }}
              >
                <XCircle size={14} />
                <span>{lang === 'en' ? 'Lost Deal Intelligence' : 'Analyse de l’échec'}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--foreground, #f8fafc)', fontWeight: 600 }}>
                {LOSS_REASONS.find((r) => r.id === item.lossReason)?.[lang === 'en' ? 'labelEn' : 'labelFr'] || item.lossReason || (lang === 'en' ? 'Reason not specified' : 'Motif non précisé')}
              </div>
              {item.lossNotes && (
                <p style={{ fontSize: 12, color: 'var(--muted-foreground, #94a3b8)', marginTop: 4, fontStyle: 'italic' }}>
                  "{item.lossNotes}"
                </p>
              )}
              {item.reactivationDate && (
                <div style={{ fontSize: 11.5, color: '#60a5fa', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={12} />
                  <span>{lang === 'en' ? 'Reactivation scheduled:' : 'Relance prévue :'} {item.reactivationDate}</span>
                </div>
              )}
            </div>
          )}

          {/* Timeline d'activités & Journal terrain (Intègre la valeur de l'offre et l'alerte de durée) */}
          <PipelineActivityTimeline
            pipelineItemId={item.id}
            companyName={item.companyName}
            readOnly={false}
            amount={item.amount}
            lineCount={item.lineCount}
            currency={currency}
            agingWarning={aging.warningMessage}
            nextFollowUp={item.nextFollowUp ?? item.nextDate}
            notes={item.notes ?? item.note}
            onUpdateAmount={async (newAmount) => {
              await updateMutation.mutateAsync({
                id: item.id,
                data: { amount: newAmount }
              })
              const updated: PipelineItem = { ...item, amount: newAmount ?? undefined }
              setItem(updated)
              setAmountVal(newAmount != null ? String(newAmount) : '')
              onItemUpdate?.(updated)
              pushToast({
                type: 'success',
                title: lang === 'en' ? 'Offer value updated' : "Valeur de l'offre mise à jour"
              })
            }}
            onUpdateLineCount={async (newLineCount) => {
              await updateMutation.mutateAsync({
                id: item.id,
                data: { lineCount: newLineCount }
              })
              const updated: PipelineItem = { ...item, lineCount: newLineCount }
              setItem(updated)
              onItemUpdate?.(updated)
              pushToast({
                type: 'success',
                title: lang === 'en' ? 'Number of lines updated' : 'Nombre de lignes mis à jour'
              })
            }}
          />

          {/* Actions de statut hiérarchisées : progression en grille équilibrée + action destructive isolée en bas sur mobile */}
          {onStatusChange && (() => {
            const st = (item.status || '').toLowerCase().trim()
            const showProspection = st !== 'prospection' && st !== 'prospect'
            const showNegociation = st !== 'negociation' && st !== 'negotiation'
            const showConclue = st !== 'conclue' && st !== 'conclusion'
            const showLost = st !== 'perdue' && st !== 'lost'
            const stageActionCount =
              Number(showProspection) + Number(showNegociation) + Number(showConclue)

            return (
              <div className="mt-6 pt-4 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                {/* Action destructive : pleine largeur et isolée en bas sur mobile, discrète à gauche sur desktop */}
                <div className="w-full sm:w-auto">
                  {showLost && (
                    <button
                      type="button"
                      data-compact-btn="true"
                      onClick={() => setShowLostModal(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer transition-all duration-150 hover:bg-red-500/18 hover:border-red-500/55 active:scale-[0.98]"
                    >
                      <XCircle size={14} className="shrink-0" />
                      <span>{lang === 'en' ? 'Mark as Lost' : 'Marquer comme perdue'}</span>
                    </button>
                  )}
                </div>

                {/* Progression du pipeline : boutons homogènes et alignés */}
                {stageActionCount > 0 && (
                  <div className="w-full sm:w-auto flex flex-col gap-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground sm:hidden">
                      {lang === 'en' ? 'Move stage' : 'Changer d’étape'}
                    </span>
                    <div
                      className={`grid gap-2 sm:flex sm:items-center ${
                        stageActionCount >= 2 ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {showProspection && (
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => {
                            onStatusChange(item.id, 'prospection')
                            onClose()
                          }}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[36px] px-3.5 py-2 rounded-xl border border-primary/35 bg-primary/10 text-primary text-xs font-semibold cursor-pointer transition-all duration-150 hover:bg-primary/20 hover:border-primary/55 active:scale-[0.98]"
                        >
                          <TrendingUp size={14} className="shrink-0" />
                          <span>{t('pipeline.prospection')}</span>
                        </button>
                      )}
                      {showNegociation && (
                        <button
                          type="button"
                          data-compact-btn="true"
                          onClick={() => {
                            onStatusChange(item.id, 'negociation')
                            onClose()
                          }}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[36px] px-3.5 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold cursor-pointer transition-all duration-150 hover:bg-amber-500/20 hover:border-amber-500/55 active:scale-[0.98]"
                        >
                          <Handshake size={14} className="shrink-0" />
                          <span>{t('pipeline.negotiation')}</span>
                        </button>
                      )}
                      {showConclue && (
                        <Button
                          size="sm"
                          variant="primary"
                          data-compact-btn="true"
                          onClick={() => {
                            onStatusChange(item.id, 'conclue')
                            onClose()
                          }}
                          className={`min-h-[42px] sm:min-h-[36px] px-4 rounded-xl font-semibold shadow-sm ${
                            stageActionCount === 3 ? 'col-span-2 sm:col-span-1' : ''
                          }`}
                        >
                          <Check size={14} className="shrink-0" />
                          <span>{t('pipeline.closed')}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      </div>

      <MarkAsLostModal
        open={showLostModal}
        item={item}
        onClose={() => setShowLostModal(false)}
        onSuccess={() => {
          setShowLostModal(false)
          onClose()
        }}
      />
    </>
  )
}

function InfoRow({
  icon,
  label,
  value
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
      <span
        style={{
          width: 22,
          height: 22,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--card)',
          borderRadius: 6,
          color: 'var(--muted-foreground, #94a3b8)',
          flexShrink: 0,
          border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`
        }}
      >
        {icon}
      </span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' }}>
        <span
          style={{
            color: 'var(--muted-foreground, #64748b)',
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            flexShrink: 0
          }}
        >
          {label}
        </span>
        <span style={{ color: 'var(--foreground, #f1f5f9)', fontWeight: 500, lineHeight: 1.3 }}>
          {value}
        </span>
      </div>
    </div>
  )
}

// ── Main List Component ────────────────────────────────────────────────
export function UserPipelineList({
  items,
  onStatusChange,
  activeStage,
  currency: orgCurrency,
  countryCode: orgCountryCode
}: Props) {
  const { t, lang } = useTranslation()
  const { currency: fallbackCurrency, code: prospectingCountryCode } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const countryCode = orgCountryCode || prospectingCountryCode
  const deleteMutation = useDeletePipelineItem()

  const statusLabel: Record<string, string> = {
    prospection: t('pipeline.prospection'),
    prospect: t('pipeline.prospection'),
    negociation: t('pipeline.negotiation'),
    negotiation: t('pipeline.negotiation'),
    conclue: t('pipeline.closed'),
    conclusion: t('pipeline.closed'),
    perdue: t('pipeline.lost') || (lang === 'en' ? 'Lost' : 'Perdue'),
    lost: t('pipeline.lost') || (lang === 'en' ? 'Lost' : 'Perdue')
  }
  const { pushToast } = useToast()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedItem, setSelectedItem] = useState<PipelineItem | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('kanban')
  const [itemToDelete, setItemToDelete] = useState<{ id: string; name: string } | null>(null)
  const [listPage, setListPage] = useState(1)
  const LIST_PAGE_SIZE = 10
  const totalListPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE))
  const currentListPage = Math.min(listPage, totalListPages)
  const paginatedListItems = items.slice(
    (currentListPage - 1) * LIST_PAGE_SIZE,
    currentListPage * LIST_PAGE_SIZE
  )

  async function confirmDelete() {
    if (!itemToDelete) return
    const id = itemToDelete.id
    setDeletingId(id)
    try {
      await deleteMutation.mutateAsync(id)
      pushToast({ type: 'success', title: t('pipeline.deleteSuccess') })
      setItemToDelete(null)
    } catch (err) {
      pushToast({
        type: 'error',
        title: t('pipeline.deleteError'),
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setDeletingId(null)
    }
  }

  if (!items.length) return null

  return (
    <>
      {/* Prospect Detail Modal */}
      {selectedItem && (
        <ProspectModal
          item={items.find((i) => i.id === selectedItem.id) ?? selectedItem}
          onClose={() => setSelectedItem(null)}
          onStatusChange={onStatusChange}
          statusLabel={statusLabel}
          onItemUpdate={(updated) => setSelectedItem(updated)}
          currency={currency}
          countryCode={countryCode}
        />
      )}

      {/* ── View Toggle ── */}
      <div className="flex justify-end mb-4">
        <div className="inline-flex items-center p-1 rounded-xl bg-secondary/60 border border-border/80 shadow-elevation-0">
          {(['kanban', 'list'] as const).map((mode) => {
            const isActive = viewMode === mode
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all duration-150 ease-standard select-none ${
                  isActive
                    ? 'bg-card text-foreground shadow-elevation-1 border border-border/40'
                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
                }`}
              >
                {mode === 'kanban' ? <LayoutGrid size={13} className={isActive ? 'text-primary' : ''} /> : <List size={13} className={isActive ? 'text-primary' : ''} />}
                <span>{mode === 'kanban' ? 'Kanban' : (t('pipeline.listView') || 'Liste')}</span>
              </button>
            )
          })}
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <UserPipelineKanban
          items={items}
          onStatusChange={onStatusChange!}
          onItemClick={setSelectedItem}
          activeStage={activeStage}
          currency={currency}
          countryCode={countryCode}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {paginatedListItems.map((item) => {
            const accentColor =
              item.status === 'prospection' || item.status === 'prospect'
                ? '#60a5fa'
                : item.status === 'negociation' || item.status === 'negotiation'
                  ? '#fb923c'
                  : '#0284c7'
            const initials = item.companyName
              .split(' ')
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase()

            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                style={{
                  background: 'var(--card)',
                  border: '1px solid var(--border)',
                  borderLeft: `3px solid ${accentColor}`,
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  cursor: 'pointer',
                  transition: 'all 200ms ease',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
                  overflow: 'hidden'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = `${accentColor}66`
                  e.currentTarget.style.background = 'var(--secondary)'
                  e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.08)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)'
                  e.currentTarget.style.borderLeftColor = accentColor
                  e.currentTarget.style.background = 'var(--card)'
                  e.currentTarget.style.boxShadow = '0 1px 4px rgba(0,0,0,0.05)'
                }}
              >
                {/* Initials avatar */}
                <div
                  className="font-heading"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: `${accentColor}18`,
                    border: `1px solid ${accentColor}30`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    color: accentColor,
                    flexShrink: 0,
                    marginLeft: 12
                  }}
                >
                  {initials}
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0, padding: '12px 0' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginBottom: 6,
                      flexWrap: 'wrap'
                    }}
                  >
                    <strong
                      className="font-heading"
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: 'var(--foreground)',
                        letterSpacing: '-0.01em'
                      }}
                    >
                      {item.companyName}
                    </strong>
                    <Badge variant={statusVariant[item.status] ?? 'default'}>
                      {statusLabel[item.status] ?? item.status}
                    </Badge>
                  </div>

                  {/* Chip row */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <PipelineCardBadges
                      item={{
                        ...item,
                        pendingMigration:
                          (item as any).pendingMigration === true || isPendingMigrationDeal(item)
                      }}
                      lang={lang}
                      currency={(item as any).currency || currency}
                      countryCode={countryCode}
                    />
                    {getItemLineCount(item) > 1 && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--primary, #2F5BEA)',
                          background: 'rgba(47, 91, 234, 0.1)',
                          border: '1px solid rgba(47, 91, 234, 0.25)',
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        {getItemLineCount(item)} {lang === 'en' ? 'lines' : 'lignes'}
                      </span>
                    )}
                    {item.companySector && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--muted-foreground, #94a3b8)',
                          background: 'var(--card)',
                          border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <Building2 size={10} style={{ opacity: 0.7 }} />
                        {item.companySector}
                      </span>
                    )}
                    {item.companyCity && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--muted-foreground, #94a3b8)',
                          background: 'var(--card)',
                          border: `1px solid ${'var(--border, rgba(255,255,255,0.1))'}`,
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <MapPin size={10} style={{ opacity: 0.7 }} />
                        {[item.companyQuarter || item.quarter, item.companyCity].filter(Boolean).join(', ') || item.companyCity}
                      </span>
                    )}
                    {item.companyPhone && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          color: '#2563eb',
                          background: 'rgba(37,99,235,0.08)',
                          border: '1px solid rgba(37,99,235,0.2)',
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <Phone size={10} />
                        {item.companyPhone}
                      </span>
                    )}
                    {(item.notes ?? item.note) && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          color: '#fbbf24',
                          background: 'rgba(251,191,36,0.08)',
                          border: '1px solid rgba(251,191,36,0.2)',
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <MessageSquare size={10} />
                        {t('pipeline.hasNotes')}
                      </span>
                    )}
                    {(item.status === 'perdue' || item.status === 'lost') && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 700,
                          color: '#ef4444',
                          background: 'rgba(239,68,68,0.12)',
                          border: '1px solid rgba(239,68,68,0.3)',
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <XCircle size={10} />
                        {LOSS_REASONS.find((r) => r.id === item.lossReason)?.[lang === 'en' ? 'labelEn' : 'labelFr'] || (lang === 'en' ? 'Lost' : 'Perdue')}
                      </span>
                    )}
                    {item.assignedByName && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'rgba(139,92,246,0.9)',
                          background: 'rgba(139,92,246,0.08)',
                          border: '1px solid rgba(139,92,246,0.2)',
                          borderRadius: 6,
                          padding: '2px 8px'
                        }}
                      >
                        <User size={10} />
                        {item.assignedByName}
                      </span>
                    )}
                    {item.assignmentDeadline && (
                      <DeadlineBadge
                        deadline={item.assignmentDeadline}
                        status={item.status}
                        firstActionAt={item.firstActionAt}
                      />
                    )}
                    {(() => {
                      const filtered = (item.previousAssignees || []).filter(
                        (pa) =>
                          !(item.managerUid && pa.userId === item.managerUid) &&
                          !(item.assignedByName && pa.memberName === item.assignedByName)
                      )
                      return filtered.length > 0 ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 600,
                            color: '#f87171',
                            background: 'rgba(239,68,68,0.08)',
                            border: '1px solid rgba(239,68,68,0.2)',
                            borderRadius: 6,
                            padding: '2px 8px'
                          }}
                        >
                          <AlertTriangle size={10} />
                          {t('pipeline.alreadyVisited') || 'Déjà visité'}
                        </span>
                      ) : null
                    })()}
                  </div>
                </div>

                {/* Arrow + Delete */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    paddingRight: 14,
                    flexShrink: 0
                  }}
                >
                  <ChevronRight
                    size={16}
                    style={{ color: 'var(--muted-foreground, #64748b)', opacity: 0.5 }}
                  />
                  <CardActionsMenu
                    onDelete={() => setItemToDelete({ id: item.id, name: item.companyName })}
                    itemName={item.companyName}
                    isDeleting={deletingId === item.id}
                    skipBuiltInConfirm
                    lang={lang}
                    deleteLabel={lang === 'en' ? 'Delete' : 'Supprimer'}
                  />
                </div>
              </div>
            )
          })}

          {totalListPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 14,
                padding: '10px 14px',
                borderRadius: 10,
                background: 'var(--secondary)',
                border: '1px solid var(--border, rgba(255,255,255,0.08))'
              }}
            >
              <button
                type="button"
                disabled={currentListPage <= 1}
                onClick={() => setListPage((p) => Math.max(1, p - 1))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  background: 'transparent',
                  color: currentListPage <= 1 ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                  border: '1px solid var(--border, rgba(255,255,255,0.1))',
                  cursor: currentListPage <= 1 ? 'not-allowed' : 'pointer',
                  opacity: currentListPage <= 1 ? 0.45 : 1
                }}
              >
                <ChevronLeft size={14} />
                <span>{lang === 'en' ? 'Previous' : 'Précédent'}</span>
              </button>
              <span style={{ fontSize: 12, color: 'var(--muted-foreground, #94a3b8)', fontWeight: 600 }}>
                Page {currentListPage} / {totalListPages}
              </span>
              <button
                type="button"
                disabled={currentListPage >= totalListPages}
                onClick={() => setListPage((p) => Math.min(totalListPages, p + 1))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  background: 'transparent',
                  color: currentListPage >= totalListPages ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                  border: '1px solid var(--border, rgba(255,255,255,0.1))',
                  cursor: currentListPage >= totalListPages ? 'not-allowed' : 'pointer',
                  opacity: currentListPage >= totalListPages ? 0.45 : 1
                }}
              >
                <span>{lang === 'en' ? 'Next' : 'Suivant'}</span>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        title={t('pipeline.confirmDeleteTitle')}
        description={t('pipeline.confirmDeleteDesc', {
          companyName: itemToDelete?.name || ''
        })}
        confirmText={lang === 'en' ? 'Delete' : 'Supprimer'}
        cancelText={lang === 'en' ? 'Cancel' : 'Annuler'}
        variant="danger"
        isLoading={Boolean(deletingId && itemToDelete && deletingId === itemToDelete.id)}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deletingId) setItemToDelete(null)
        }}
      />
    </>
  )
}
