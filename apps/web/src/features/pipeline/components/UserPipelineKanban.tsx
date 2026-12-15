'use client'

import { useState, useEffect } from 'react'
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'
import { useTranslation } from '@/providers/I18nProvider'
import {
  Building2,
  MapPin,
  GripVertical,
  TrendingUp,
  Handshake,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Target,
  Trophy,
  XCircle
} from 'lucide-react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { getDealSeverityScore } from '@/lib/pipelineAging'
import { getItemLineCount } from '@/lib/pipeline-metrics'
import { PipelineCardBadges } from './PipelineCardBadges'
import { formatCompactAmount, formatFullAmount } from '@/lib/formatters'
import { useProspectingCountryDetails } from '@/hooks/useProspectingCountry'
import { isPendingMigrationDeal } from '@/lib/monthly-cycle'
import { useMobileStageScroll } from '../hooks/useMobileStageScroll'

type PipelineItem = {
  id: string
  companyName: string
  status: string
  companyCity?: string | null
  companyQuarter?: string | null
  companyRegion?: string | null
  quarter?: string | null
  region?: string | null
  companySector?: string | null
  companyPhone?: string | null
  companyEmail?: string | null
  phone?: string | null
  email?: string | null
  note?: string | null
  notes?: string | null
  amount?: number | null
  currency?: string | null
  assignedByName?: string | null
  managerUid?: string | null
  nextFollowUp?: string | null
  previousAssignees?: any[]
  transferDeadline?: string | null
  assignmentDeadline?: string | null
  firstActionAt?: string | null
  lastVisitLocation?: {
    latitude: number
    longitude: number
    accuracy?: number | null
    address?: string | null
    visitedAt?: string | null
  } | null
  createdAt?: any
  updatedAt?: any
  assignedAt?: any
  enteredAt?: any
  concludedAt?: any
}

type Props = {
  items: PipelineItem[]
  onStatusChange: (id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') => void
  onItemClick: (item: PipelineItem) => void
  activeStage?: 'prospection' | 'negociation' | 'conclue' | 'perdue' | null
  currency?: string | null
  countryCode?: string | null
}

const COLUMNS = [
  {
    id: 'prospection',
    labelKey: 'pipeline.prospection',
    label: 'Prospection',
    color: '#60a5fa',
    gradient: 'linear-gradient(135deg, rgba(96,165,250,0.15) 0%, rgba(59,130,246,0.08) 100%)',
    border: 'rgba(96,165,250,0.25)',
    accent: '#60a5fa',
    icon: TrendingUp,
    emptyIcon: Target,
    emptyKey: 'pipeline.emptyProspection',
    emptyText: 'Aucune opportunité en cours'
  },
  {
    id: 'negociation',
    labelKey: 'pipeline.negotiation',
    label: 'Négociation',
    color: '#fb923c',
    gradient: 'linear-gradient(135deg, rgba(251,146,60,0.15) 0%, rgba(249,115,22,0.08) 100%)',
    border: 'rgba(251,146,60,0.25)',
    accent: '#fb923c',
    icon: Handshake,
    emptyIcon: Handshake,
    emptyKey: 'pipeline.emptyNegotiation',
    emptyText: 'Aucune négociation active'
  },
  {
    id: 'conclue',
    labelKey: 'pipeline.closed',
    label: 'Conclus',
    color: '#0284c7',
    gradient: 'linear-gradient(135deg, rgba(2,132,199,0.15) 0%, rgba(2,132,199,0.08) 100%)',
    border: 'rgba(2,132,199,0.25)',
    accent: '#0284c7',
    icon: CheckCircle2,
    emptyIcon: Trophy,
    emptyKey: 'pipeline.emptyConcluded',
    emptyText: 'Aucune vente conclue'
  },
  {
    id: 'perdue',
    labelKey: 'pipeline.lost',
    label: 'Perdues',
    color: '#ef4444',
    gradient: 'linear-gradient(135deg, rgba(239,68,68,0.15) 0%, rgba(220,38,38,0.08) 100%)',
    border: 'rgba(239,68,68,0.25)',
    accent: '#ef4444',
    icon: XCircle,
    emptyIcon: XCircle,
    emptyKey: 'pipeline.emptyLost',
    emptyText: 'Aucune affaire perdue'
  }
]

const normalizeStatus = (status: string) => {
  if (['prospection', 'prospect'].includes(status)) return 'prospection'
  if (['negociation', 'negotiation'].includes(status)) return 'negociation'
  if (['conclue', 'conclusion'].includes(status)) return 'conclue'
  if (['perdue', 'perdu', 'lost', 'abandon', 'abandonne', 'abandonnee'].includes(status)) return 'perdue'
  return 'prospection'
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

// ── Card component (shared between mobile & desktop) ─────────────────────────
function KanbanCard({
  item,
  col,
  onItemClick,
  onStatusChange,
  isMobile,
  dragHandleProps,
  draggableProps,
  innerRef,
  isDragging,
  currency: orgCurrency,
  countryCode: orgCountryCode
}: {
  item: PipelineItem
  col: (typeof COLUMNS)[0]
  onItemClick: (item: PipelineItem) => void
  onStatusChange: (id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') => void
  isMobile: boolean
  dragHandleProps?: any
  draggableProps?: any
  innerRef?: any
  isDragging?: boolean
  currency?: string | null
  countryCode?: string | null
}) {
  const { t, lang } = useTranslation()
  const { currency: fallbackCurrency, code: fallbackCountryCode } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const countryCode = orgCountryCode || fallbackCountryCode
  const otherCols = COLUMNS.filter((c) => c.id !== col.id)
  return (
    <div
      ref={innerRef}
      {...(draggableProps || {})}
      onClick={() => onItemClick(item)}
      className="transition-all duration-200 ease-smooth hover:-translate-y-0.5 hover:shadow-elevation-2"
      style={{
        marginBottom: 10,
        background: isDragging ? 'var(--secondary)' : 'var(--card)',
        border: `1px solid ${isDragging ? col.accent : 'var(--border, rgba(255,255,255,0.08))'}`,
        borderLeft: `3.5px solid ${col.accent}`,
        borderRadius: 12,
        boxShadow: isDragging
          ? `var(--shadow-elevation-4), 0 0 0 1px ${col.accent}44`
          : 'var(--shadow-elevation-1)',
        cursor: 'pointer',
        overflow: 'hidden',
        ...(draggableProps?.style || {})
      }}
    >
      <div style={{ display: 'flex', alignItems: 'stretch' }}>
        {/* Drag handle – desktop only */}
        {!isMobile && (
          <div
            {...(dragHandleProps || {})}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 24,
              flexShrink: 0,
              cursor: 'grab',
              color: 'var(--muted-foreground, #64748b)',
              opacity: 0.45,
              paddingLeft: 6
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={14} />
          </div>
        )}

        {/* Card body */}
        <div style={{ flex: 1, padding: isMobile ? '12px 12px 10px 12px' : '14px 14px 14px 8px' }}>
          {/* Avatar + name */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: `${col.accent}18`,
                border: `1px solid ${col.accent}30`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 800,
                color: col.accent,
                flexShrink: 0,
                fontFamily: 'var(--font-heading, sans-serif)',
                letterSpacing: '0.02em'
              }}
            >
              {getInitials(item.companyName)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: 'var(--foreground, #f1f5f9)',
                  lineHeight: 1.3,
                  letterSpacing: '-0.015em',
                  fontFamily: 'var(--font-heading, sans-serif)',
                  wordBreak: 'break-word'
                }}
              >
                {item.companyName}
              </div>
              {item.companySector && (
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--muted-foreground, #94a3b8)',
                    marginTop: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  <Building2 size={10} style={{ opacity: 0.7 }} />
                  {item.companySector}
                </div>
              )}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
            {item.companyCity && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} aria-hidden="true" />
                {[item.companyQuarter || item.quarter, item.companyCity].filter(Boolean).join(', ')}
              </span>
            )}
            <PipelineCardBadges
              item={{ ...item, pendingMigration: isPendingMigrationDeal(item) }}
              lang={lang}
              currency={currency}
              countryCode={countryCode}
            />
            {getItemLineCount(item as { lineCount?: unknown }) > 1 && (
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
                {getItemLineCount(item as { lineCount?: unknown })} {lang === 'en' ? 'lines' : 'lignes'}
              </span>
            )}
          </div>

          {/* Mobile: quick move pills compacts et sémantiques */}
          {isMobile && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
                marginTop: 10,
                paddingTop: 8,
                borderTop: '1px solid var(--border, rgba(255,255,255,0.06))'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {otherCols.map((targetCol) => {
                const TargetIcon = targetCol.icon
                const isLost = targetCol.id === 'perdue'
                return (
                  <button
                    key={targetCol.id}
                    type="button"
                    data-compact-btn="true"
                    onClick={(e) => {
                      e.stopPropagation()
                      onStatusChange(
                        item.id,
                        targetCol.id as 'prospection' | 'negociation' | 'conclue' | 'perdue'
                      )
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      minHeight: 28,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: targetCol.accent,
                      background: isLost ? 'rgba(239, 68, 68, 0.08)' : `${targetCol.accent}14`,
                      border: isLost ? '1px solid rgba(239, 68, 68, 0.25)' : `1px solid ${targetCol.accent}35`,
                      borderRadius: 999,
                      padding: '4px 10px',
                      marginLeft: isLost ? 'auto' : undefined,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      transition: 'all 150ms ease'
                    }}
                  >
                    <TargetIcon size={12} strokeWidth={2.2} className="shrink-0" />
                    <span>{t(targetCol.labelKey) || targetCol.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Mobile Tab View ────────────────────────────────────────────────────────────
function MobileKanban({
  columns,
  onStatusChange,
  onItemClick,
  t,
  activeStage,
  currency: orgCurrency,
  countryCode: orgCountryCode
}: {
  columns: Record<string, PipelineItem[]>
  onStatusChange: (id: string, status: 'prospection' | 'negociation' | 'conclue' | 'perdue') => void
  onItemClick: (item: PipelineItem) => void
  t: (key: string) => string
  activeStage?: 'prospection' | 'negociation' | 'conclue' | 'perdue' | null
  currency?: string | null
  countryCode?: string | null
}) {
  const [activeTab, setActiveTab] = useState<'prospection' | 'negociation' | 'conclue' | 'perdue'>(
    (activeStage as any) || 'prospection'
  )
  const [mobilePages, setMobilePages] = useState<Record<string, number>>({})
  const [touchStart, setTouchStart] = useState<number | null>(null)
  const { stickyAnchorRef, tabListRef, switchStage } = useMobileStageScroll(
    activeTab,
    (next) => setActiveTab(next as 'prospection' | 'negociation' | 'conclue' | 'perdue'),
    true
  )

  const visibleColumns = COLUMNS.filter((c) => c.id !== 'perdue' || (columns.perdue?.length ?? 0) > 0)

  useEffect(() => {
    if (activeStage && ['prospection', 'negociation', 'conclue', 'perdue'].includes(activeStage)) {
      if (activeStage === 'perdue' && (columns.perdue?.length ?? 0) === 0) {
        setActiveTab('prospection')
      } else {
        setActiveTab(activeStage)
      }
    }
  }, [activeStage, columns.perdue?.length])

  useEffect(() => {
    if (activeTab === 'perdue' && (columns.perdue?.length ?? 0) === 0) {
      setActiveTab('prospection')
    }
  }, [activeTab, columns.perdue?.length])

  const colIndex = Math.max(0, visibleColumns.findIndex((c) => c.id === activeTab))
  const activeCol = (visibleColumns[colIndex] ?? visibleColumns[0])!
  const prevIndex = (colIndex - 1 + visibleColumns.length) % visibleColumns.length
  const nextIndex = (colIndex + 1) % visibleColumns.length
  const prevCol = (visibleColumns[prevIndex] ?? visibleColumns[0])!
  const nextCol = (visibleColumns[nextIndex] ?? visibleColumns[0])!

  const colItems = columns[activeTab] || []
  const PAGE_SIZE = 10
  const totalPages = Math.max(1, Math.ceil(colItems.length / PAGE_SIZE))
  const currentPage = Math.min(mobilePages[activeTab] || 1, totalPages)
  const paginatedColItems = colItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.targetTouches[0]
    if (touch) setTouchStart(touch.clientX)
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStart === null) return
    const touch = e.changedTouches[0]
    if (!touch) return
    const touchEnd = touch.clientX
    const diff = touchStart - touchEnd
    if (diff > 50) {
      switchStage(nextCol.id)
    } else if (diff < -50) {
      switchStage(prevCol.id)
    }
    setTouchStart(null)
  }

  const { currency: fallbackCurrency, code: fallbackCountryCode } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const countryCode = orgCountryCode || fallbackCountryCode
  const { lang } = useTranslation()
  const colAmount = colItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0)
  const colLines = colItems.reduce((acc, it) => acc + getItemLineCount(it as { lineCount?: unknown }), 0)

  return (
    <div className="pipeline-kanban-column" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {/* Ancre 0px pour restaurer la position indépendante de chaque colonne sur mobile */}
      <div ref={stickyAnchorRef} aria-hidden="true" style={{ height: 0 }} />

      {/* En-tête sticky unique sur mobile : bandeau opaque plein-bord sans fuite au-dessus ni sur les côtés */}
      <div
        className="pipeline-kanban-column-header"
        style={{
          position: 'sticky',
          top: -12,
          zIndex: 15,
          display: 'flex',
          flexDirection: 'column',
          marginTop: -12,
          marginLeft: -16,
          marginRight: -16,
          padding: '20px 16px 8px',
          marginBottom: 8,
          backgroundColor: 'var(--card, #121826)',
          opacity: 1,
          borderRadius: 0,
          borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)'
        }}
      >
        <div
          ref={tabListRef}
          className="pipeline-tabs-scroll"
          role="tablist"
          aria-label={lang === 'en' ? 'Pipeline stages' : 'Étapes du pipeline'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch'
          }}
        >
          {visibleColumns.map((c) => {
            const isSelected = c.id === activeTab
            const count = columns[c.id]?.length ?? 0
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-compact-btn="true"
                onClick={() => switchStage(c.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  minHeight: 34,
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: isSelected ? 700 : 600,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                  border: isSelected
                    ? `1px solid ${c.accent}`
                    : '1px solid var(--border, rgba(255,255,255,0.12))',
                  backgroundColor: isSelected
                    ? `${c.accent}22`
                    : 'var(--card, #121826)',
                  color: isSelected
                    ? 'var(--foreground, #f8fafc)'
                    : 'var(--muted-foreground, #94a3b8)',
                  transition: 'all 150ms ease'
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '999px',
                    backgroundColor: c.accent,
                    flexShrink: 0
                  }}
                />
                <span>{t(c.labelKey) || c.label}</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: 999,
                    backgroundColor: isSelected ? c.accent : 'var(--secondary, #1a2234)',
                    color: isSelected ? '#ffffff' : 'var(--foreground, #f8fafc)'
                  }}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Cards area with touch swipe */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          background: 'var(--card)',
          border: `1px solid ${activeCol.border}`,
          borderRadius: 12,
          padding: 12,
          minHeight: 200
        }}
      >
        {(colAmount > 0 || colLines > colItems.length) && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginBottom: 8 }}>
            {colLines > colItems.length && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: activeCol.color,
                  background: `${activeCol.accent}15`,
                  border: `1px solid ${activeCol.accent}33`,
                  borderRadius: 6,
                  padding: '2px 7px',
                  whiteSpace: 'nowrap'
                }}
              >
                {colLines} {lang === 'en' ? 'lines' : 'lig.'}
              </span>
            )}
            {colAmount > 0 && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: activeCol.color,
                  background: `${activeCol.accent}15`,
                  border: `1px solid ${activeCol.accent}33`,
                  borderRadius: 6,
                  padding: '2px 7px',
                  whiteSpace: 'nowrap'
                }}
                title={`${formatFullAmount(colAmount, lang)} ${currency || ''}`}
              >
                {formatCompactAmount(colAmount, lang)} {currency || ''}
              </span>
            )}
          </div>
        )}
        {paginatedColItems.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '32px 16px',
              opacity: 0.5,
              border: `1.5px dashed ${activeCol.accent}44`,
              borderRadius: 12
            }}
          >
            {(() => {
              const EmptyIcon = activeCol.emptyIcon
              return <EmptyIcon size={32} color={activeCol.accent} strokeWidth={1.5} />
            })()}
            <span
              style={{ fontSize: 13, fontWeight: 600, color: activeCol.color, textAlign: 'center' }}
            >
              {t((activeCol as any).emptyKey) || activeCol.emptyText}
            </span>
            <span
              style={{
                fontSize: 11,
                color: 'var(--muted-foreground, #64748b)',
                textAlign: 'center'
              }}
            >
              {t('pipeline.kanbanMoveHint') ||
                'Utilisez les boutons sur les cartes pour déplacer vos opportunités'}
            </span>
          </div>
        ) : (
          paginatedColItems.map((item) => (
            <KanbanCard
              key={item.id}
              item={item}
              col={activeCol}
              onItemClick={onItemClick}
              onStatusChange={onStatusChange}
              isMobile={true}
              currency={currency}
              countryCode={countryCode}
            />
          ))
        )}

        {totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 12,
              padding: '8px 10px',
              borderRadius: 8,
              background: 'var(--secondary)',
              border: '1px solid var(--border)'
            }}
          >
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() =>
                setMobilePages((prev) => ({
                  ...prev,
                  [activeTab]: Math.max(1, currentPage - 1)
                }))
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 8px',
                fontSize: 11,
                fontWeight: 600,
                borderRadius: 6,
                background: 'transparent',
                color: currentPage <= 1 ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                border: '1px solid var(--border, rgba(255,255,255,0.1))',
                cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                opacity: currentPage <= 1 ? 0.45 : 1
              }}
            >
              <ChevronLeft size={13} />
            </button>
            <span style={{ fontSize: 11, color: 'var(--muted-foreground, #94a3b8)', fontWeight: 600 }}>
              Page {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() =>
                setMobilePages((prev) => ({
                  ...prev,
                  [activeTab]: Math.min(totalPages, currentPage + 1)
                }))
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 8px',
                fontSize: 11,
                fontWeight: 600,
                borderRadius: 6,
                background: 'transparent',
                color: currentPage >= totalPages ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                border: '1px solid var(--border, rgba(255,255,255,0.1))',
                cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                opacity: currentPage >= totalPages ? 0.45 : 1
              }}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main export ────────────────────────────────────────────────────────────────
export function UserPipelineKanban({
  items,
  onStatusChange,
  onItemClick,
  activeStage,
  currency: orgCurrency,
  countryCode: orgCountryCode
}: Props) {
  const { t, lang } = useTranslation()
  const { currency: fallbackCurrency, code: fallbackCountryCode } = useProspectingCountryDetails()
  const currency = orgCurrency || fallbackCurrency
  const countryCode = orgCountryCode || fallbackCountryCode
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [columns, setColumns] = useState<Record<string, PipelineItem[]>>({
    prospection: [],
    negociation: [],
    conclue: [],
    perdue: []
  })
  const [columnPages, setColumnPages] = useState<Record<string, number>>({})
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
    const newCols: Record<string, PipelineItem[]> = {
      prospection: [],
      negociation: [],
      conclue: [],
      perdue: []
    }
    items.forEach((item) => {
      const status = normalizeStatus(item.status)
      if (newCols[status]) newCols[status].push(item)
    })
    for (const key of Object.keys(newCols)) {
      newCols[key]!.sort(
        (a, b) =>
          getDealSeverityScore(b, new Date(), countryCode) -
          getDealSeverityScore(a, new Date(), countryCode)
      )
    }
    setColumns(newCols)
  }, [items, countryCode])

  if (!isMounted) return <div style={{ minHeight: 400 }} />

  // ── Mobile view: tabs ──────────────────────────────────────────────────────
  if (!isDesktop) {
    return (
      <MobileKanban
        columns={columns}
        onStatusChange={onStatusChange}
        onItemClick={onItemClick}
        t={t}
        activeStage={activeStage}
        currency={currency}
        countryCode={countryCode}
      />
    )
  }

  // ── Desktop view: drag-and-drop Kanban ────────────────────────────────────
  const onDragEnd = (result: DropResult) => {
    const { source, destination, draggableId } = result
    if (!destination) return
    if (source.droppableId === destination.droppableId && source.index === destination.index) return

    const KANBAN_PAGE_SIZE = 25
    const startColId = source.droppableId
    const finishColId = destination.droppableId
    const srcPage = columnPages[startColId] || 1
    const destPage = columnPages[finishColId] || 1
    const realSourceIndex = (srcPage - 1) * KANBAN_PAGE_SIZE + source.index
    const realDestIndex = (destPage - 1) * KANBAN_PAGE_SIZE + destination.index

    const startItems = Array.from(columns[startColId] || [])
    const finishItems =
      startColId === finishColId ? startItems : Array.from(columns[finishColId] || [])
    const [movedItem] = startItems.splice(realSourceIndex, 1)
    if (!movedItem) return

    if (startColId === finishColId) {
      startItems.splice(realDestIndex, 0, movedItem)
      setColumns({ ...columns, [startColId]: startItems })
    } else {
      const updatedMovedItem = { ...movedItem, status: finishColId }
      finishItems.splice(realDestIndex, 0, updatedMovedItem)
      setColumns({ ...columns, [startColId]: startItems, [finishColId]: finishItems })
      onStatusChange(draggableId, finishColId as 'prospection' | 'negociation' | 'conclue' | 'perdue')
    }
  }

  const visibleColumns = COLUMNS.filter((c) => c.id !== 'perdue' || (columns.perdue?.length ?? 0) > 0)

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div
        className="pipeline-kanban-scroll-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${visibleColumns.length}, minmax(260px, 1fr))`,
          gap: 16,
          overflowX: 'auto',
          paddingBottom: 8,
          ['--kanban-cols' as string]: visibleColumns.length
        }}
      >
        {visibleColumns.map((col) => {
          const colItems = columns[col.id] || []
          const colAmount = colItems.reduce((acc, it) => acc + (Number(it.amount) || 0), 0)
          const colLines = colItems.reduce((acc, it) => acc + getItemLineCount(it as { lineCount?: unknown }), 0)
          const ColIcon = col.icon
          const KANBAN_PAGE_SIZE = 25
          const totalPages = Math.max(1, Math.ceil(colItems.length / KANBAN_PAGE_SIZE))
          const currentPage = Math.min(columnPages[col.id] || 1, totalPages)
          const paginatedColItems = colItems.slice(
            (currentPage - 1) * KANBAN_PAGE_SIZE,
            currentPage * KANBAN_PAGE_SIZE
          )

          const isStageHighlighted = activeStage === col.id

          return (
            <div
              key={col.id}
              className="pipeline-kanban-column flex flex-col rounded-2xl border border-border/80 shadow-elevation-1 transition-all duration-200"
              style={{
                background: 'var(--secondary, rgba(0,0,0,0.02))',
                display: 'flex',
                flexDirection: 'column',
                borderColor: isStageHighlighted ? col.accent : undefined,
                boxShadow: isStageHighlighted ? `0 0 0 1px ${col.accent}55` : undefined
              }}
            >
              {/* Header sticky interne: il reste accroché à sa propre colonne */}
              <div
                className="pipeline-kanban-column-header"
                style={{
                  zIndex: 10,
                  padding: '14px 18px',
                  backgroundColor: 'var(--card)',
                  backgroundImage: col.gradient,
                  borderBottom: `1px solid ${col.border}`,
                  borderRadius: '15px 15px 0 0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexShrink: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      background: `${col.accent}22`,
                      border: `1px solid ${col.accent}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <ColIcon size={16} color={col.accent} strokeWidth={2.5} />
                  </div>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: col.color,
                      letterSpacing: '-0.015em',
                      fontFamily: 'var(--font-heading, sans-serif)'
                    }}
                  >
                    {t(col.labelKey)}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {colLines > colItems.length && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: col.color,
                        background: `${col.accent}15`,
                        border: `1px solid ${col.accent}33`,
                        borderRadius: 6,
                        padding: '2px 7px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {colLines} {lang === 'en' ? 'lines' : 'lig.'}
                    </span>
                  )}
                  {(colAmount > 0 || col.id === 'conclue') && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: col.color,
                        background: `${col.accent}15`,
                        border: `1px solid ${col.accent}33`,
                        borderRadius: 6,
                        padding: '2px 7px',
                        whiteSpace: 'nowrap'
                      }}
                      title={`${formatFullAmount(colAmount, lang)} ${currency || ''}`}
                    >
                      {formatCompactAmount(colAmount, lang)} {currency || ''}
                    </span>
                  )}
                  {totalPages > 1 && (
                    <span style={{ fontSize: 11, color: col.color, fontWeight: 700, opacity: 0.85 }}>
                      {currentPage}/{totalPages}
                    </span>
                  )}
                  <div
                    style={{
                      minWidth: 26,
                      height: 26,
                      borderRadius: 8,
                      background: `${col.accent}22`,
                      border: `1px solid ${col.accent}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      fontWeight: 800,
                      color: col.accent,
                      padding: '0 6px'
                    }}
                  >
                    {colItems.length}
                  </div>
                </div>
              </div>

              {/* Droppable – Flux vertical unifié avec la page */}
              <Droppable droppableId={col.id}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    style={{
                      padding: 14,
                      flex: '1 1 auto',
                      minHeight: 180,
                      transition: 'background-color 0.2s ease',
                      backgroundColor: snapshot.isDraggingOver ? `${col.accent}08` : 'transparent',
                      borderRadius: totalPages > 1 ? '0' : '0 0 20px 20px'
                    }}
                  >
                    {paginatedColItems.length === 0 ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: '32px 16px',
                          opacity: 0.45,
                          borderRadius: 14,
                          border: `1.5px dashed ${col.accent}44`,
                          marginTop: 4
                        }}
                      >
                        {(() => {
                          const EmptyIcon = col.emptyIcon
                          return <EmptyIcon size={28} color={col.accent} strokeWidth={1.5} />
                        })()}
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: col.color,
                            textAlign: 'center'
                          }}
                        >
                          {t((col as any).emptyKey) || col.emptyText}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--muted-foreground, #64748b)',
                            textAlign: 'center'
                          }}
                        >
                          {t('pipeline.dragProspectHere') || 'Glissez une opportunité ici'}
                        </span>
                      </div>
                    ) : (
                      paginatedColItems.map((item, index) => (
                        <Draggable key={item.id} draggableId={item.id} index={index}>
                          {(provided, snapshot) => (
                            <KanbanCard
                              item={item}
                              col={col}
                              onItemClick={onItemClick}
                              onStatusChange={onStatusChange}
                              isMobile={false}
                              currency={currency}
                              countryCode={countryCode}
                              dragHandleProps={provided.dragHandleProps}
                              draggableProps={provided.draggableProps}
                              innerRef={provided.innerRef}
                              isDragging={snapshot.isDragging}
                            />
                          )}
                        </Draggable>
                      ))
                    )}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>

              {/* Column pagination footer – Fixe au bas de la colonne */}
              {totalPages > 1 && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 0,
                    zIndex: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderTop: `1px solid ${col.border}`,
                    backgroundColor: 'var(--card, #121826)',
                    opacity: 1,
                    flexShrink: 0
                  }}
                >
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() =>
                      setColumnPages((prev) => ({
                        ...prev,
                        [col.id]: Math.max(1, currentPage - 1)
                      }))
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 8px',
                      fontSize: 11,
                      fontWeight: 600,
                      borderRadius: 6,
                      background: 'transparent',
                      color: currentPage <= 1 ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                      border: '1px solid var(--border, rgba(255,255,255,0.1))',
                      cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                      opacity: currentPage <= 1 ? 0.45 : 1
                    }}
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <span style={{ fontSize: 11, color: 'var(--muted-foreground, #94a3b8)', fontWeight: 600 }}>
                    Page {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setColumnPages((prev) => ({
                        ...prev,
                        [col.id]: Math.min(totalPages, currentPage + 1)
                      }))
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 8px',
                      fontSize: 11,
                      fontWeight: 600,
                      borderRadius: 6,
                      background: 'transparent',
                      color: currentPage >= totalPages ? 'var(--muted-foreground, #64748b)' : 'var(--foreground, #f1f5f9)',
                      border: '1px solid var(--border, rgba(255,255,255,0.1))',
                      cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                      opacity: currentPage >= totalPages ? 0.45 : 1
                    }}
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </DragDropContext>
  )
}
