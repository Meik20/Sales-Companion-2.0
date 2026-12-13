'use client'

import React, { useState } from 'react'
import {
  Building2,
  Check,
  Mail,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  User,
  X
} from 'lucide-react'
import { WhatsAppActionMenu } from './WhatsAppActionMenu'

export interface PipelineContactItem {
  id: string
  companyName: string
  companySector?: string | null
  companyCity?: string | null
  companyRegion?: string | null
  region?: string | null
  companyQuarter?: string | null
  quarter?: string | null
  companyPhone?: string | null
  phone?: string | null
  companyEmail?: string | null
  email?: string | null
  country?: string | null
  companyCountry?: string | null
  lastVisitLocation?: {
    latitude: number
    longitude: number
    accuracy?: number | null
  } | null
}

type EditableField = 'phone' | 'email' | 'city' | 'quarter' | 'sector'

interface PipelineContactInfoCardProps {
  item: PipelineContactItem
  lang: 'fr' | 'en'
  readOnly?: boolean
  onSaveContact?: (updates: Record<string, string | null>) => Promise<void>
  extraRows?: React.ReactNode
  t: (key: string) => string
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function ContactRow({
  icon,
  label,
  value,
  canEdit,
  isEditing,
  onStartEdit,
  isEmpty,
  lang,
  editControls
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
  canEdit: boolean
  isEditing: boolean
  onStartEdit: () => void
  isEmpty: boolean
  lang: 'fr' | 'en'
  editControls?: React.ReactNode
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13 }}>
      <span
        style={{
          color: 'var(--muted-foreground, #64748b)',
          display: 'inline-flex',
          alignItems: 'center',
          marginTop: 2,
          flexShrink: 0
        }}
      >
        {icon}
      </span>
      <span
        style={{
          color: 'var(--muted-foreground, #64748b)',
          fontSize: 10.5,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '.06em',
          minWidth: 72,
          marginTop: 2,
          flexShrink: 0
        }}
      >
        {label}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        {isEditing ? (
          editControls
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ color: 'var(--foreground, #e2e8f0)', fontWeight: 500, minWidth: 0 }}>
              {value}
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={onStartEdit}
                title={
                  isEmpty
                    ? lang === 'en'
                      ? 'Complete missing information'
                      : 'Compléter cette information'
                    : lang === 'en'
                      ? 'Edit'
                      : 'Modifier'
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: isEmpty ? '2px 8px' : '2px 6px',
                  borderRadius: 6,
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: isEmpty ? 'rgba(47, 91, 234, 0.12)' : 'transparent',
                  color: isEmpty ? '#2F5BEA' : 'var(--muted-foreground, #94a3b8)',
                  border: isEmpty
                    ? '1px solid rgba(47, 91, 234, 0.28)'
                    : '1px solid var(--border, rgba(148, 163, 184, 0.25))',
                  transition: 'all 150ms ease'
                }}
              >
                {isEmpty ? (
                  <>
                    <Plus size={11} />
                    <span>{lang === 'en' ? 'Add' : 'Compléter'}</span>
                  </>
                ) : (
                  <Pencil size={11} />
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function PipelineContactInfoCard({
  item,
  lang,
  readOnly = false,
  onSaveContact,
  extraRows,
  t
}: PipelineContactInfoCardProps) {
  const [editingField, setEditingField] = useState<EditableField | null>(null)
  const [draftValue, setDraftValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const phoneValue = (item.companyPhone || item.phone || '').trim()
  const emailValue = (item.companyEmail || item.email || '').trim()
  const cityValue = (item.companyCity || '').trim()
  const quarterValue = (item.companyQuarter || item.quarter || '').trim()
  const regionValue = (item.companyRegion || item.region || '').trim()
  const sectorValue = (item.companySector || '').trim()

  const canEdit = !readOnly && Boolean(onSaveContact)

  const startEdit = (field: EditableField, currentValue: string) => {
    setErrorMsg(null)
    setDraftValue(currentValue)
    setEditingField(field)
  }

  const cancelEdit = () => {
    setEditingField(null)
    setDraftValue('')
    setErrorMsg(null)
  }

  const commitEdit = async (field: EditableField) => {
    if (!onSaveContact || saving) return
    const trimmed = draftValue.trim()

    if (field === 'email' && trimmed && !EMAIL_REGEX.test(trimmed)) {
      setErrorMsg(lang === 'en' ? 'Invalid email format.' : 'Format d’email invalide.')
      return
    }
    if (field === 'phone' && trimmed && trimmed.replace(/\D/g, '').length < 6) {
      setErrorMsg(
        lang === 'en'
          ? 'Phone number must contain at least 6 digits.'
          : 'Le numéro doit contenir au moins 6 chiffres.'
      )
      return
    }

    const payload: Record<string, string | null> = {}
    if (field === 'phone') {
      payload.companyPhone = trimmed || null
      payload.phone = trimmed || null
    } else if (field === 'email') {
      payload.companyEmail = trimmed || null
      payload.email = trimmed || null
    } else if (field === 'city') {
      payload.companyCity = trimmed || null
    } else if (field === 'quarter') {
      payload.companyQuarter = trimmed || null
      payload.quarter = trimmed || null
    } else if (field === 'sector') {
      payload.companySector = trimmed || null
    }

    setSaving(true)
    setErrorMsg(null)
    try {
      await onSaveContact(payload)
      setEditingField(null)
      setDraftValue('')
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Unable to save.'
            : 'Erreur lors de l’enregistrement.'
      )
    } finally {
      setSaving(false)
    }
  }

  const renderInlineEditor = (field: EditableField, placeholder: string, type: 'text' | 'email' | 'tel' = 'text') => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type={type}
          value={draftValue}
          onChange={(e) => setDraftValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void commitEdit(field)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancelEdit()
            }
          }}
          placeholder={placeholder}
          autoFocus
          disabled={saving}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '5px 9px',
            fontSize: 12.5,
            borderRadius: 8,
            border: '1px solid #2F5BEA',
            backgroundColor: 'var(--card)',
            color: 'var(--foreground)',
            outline: 'none'
          }}
        />
        <button
          type="button"
          onClick={() => void commitEdit(field)}
          disabled={saving}
          title={lang === 'en' ? 'Save' : 'Enregistrer'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            borderRadius: 8,
            border: 'none',
            background: '#1B7A3E',
            color: '#ffffff',
            cursor: saving ? 'wait' : 'pointer',
            flexShrink: 0
          }}
        >
          <Check size={14} />
        </button>
        <button
          type="button"
          onClick={cancelEdit}
          disabled={saving}
          title={lang === 'en' ? 'Cancel' : 'Annuler'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--muted-foreground)',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          <X size={14} />
        </button>
      </div>
      {errorMsg && (
        <span style={{ fontSize: 11, color: '#ef4444', fontWeight: 600 }}>{errorMsg}</span>
      )}
    </div>
  )

  return (
    <div
      style={{
        background: 'var(--secondary)',
        borderRadius: 12,
        padding: 16,
        marginBottom: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        border: '1px solid var(--border, rgba(255,255,255,0.1))',
        boxShadow: 'inset 0 0 20px rgba(0,0,0,0.06)'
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

      {sectorValue ? (
        editingField === 'sector' ? (
          renderInlineEditor(
            'sector',
            lang === 'en' ? 'Business sector...' : 'Secteur d’activité...'
          )
        ) : (
          <div
            style={{
              fontSize: 12,
              color: 'var(--foreground, #f1f5f9)',
              fontWeight: 500,
              background: 'rgba(96, 165, 250, 0.08)',
              padding: '5px 10px',
              borderRadius: 8,
              border: '1px solid rgba(96, 165, 250, 0.15)',
              lineHeight: 1.4,
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <Building2 size={13} style={{ color: '#60a5fa', flexShrink: 0 }} />
              <span>{sectorValue}</span>
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => startEdit('sector', sectorValue)}
                title={lang === 'en' ? 'Edit sector' : 'Modifier le secteur'}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--muted-foreground)',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'inline-flex',
                  alignItems: 'center'
                }}
              >
                <Pencil size={11} />
              </button>
            )}
          </div>
        )
      ) : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 2 }}>
        {(quarterValue || canEdit) && (
          <ContactRow
            icon={<MapPin size={15} />}
            label={t('pipeline.quarter') || 'Quartier'}
            value={
              quarterValue ? (
                quarterValue
              ) : (
                <span style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}>
                  {t('pipeline.notSpecified')}
                </span>
              )
            }
            canEdit={canEdit}
            isEditing={editingField === 'quarter'}
            onStartEdit={() => startEdit('quarter', quarterValue)}
            isEmpty={!quarterValue}
            lang={lang}
            editControls={renderInlineEditor(
              'quarter',
              lang === 'en' ? 'Quarter / Neighborhood...' : 'Quartier / Zone...'
            )}
          />
        )}

        {(cityValue || canEdit) && (
          <ContactRow
            icon={<MapPin size={15} />}
            label={t('pipeline.city')}
            value={
              cityValue ? (
                cityValue
              ) : (
                <span style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}>
                  {t('pipeline.notSpecified')}
                </span>
              )
            }
            canEdit={canEdit}
            isEditing={editingField === 'city'}
            onStartEdit={() => startEdit('city', cityValue)}
            isEmpty={!cityValue}
            lang={lang}
            editControls={renderInlineEditor(
              'city',
              lang === 'en' ? 'City...' : 'Ville...'
            )}
          />
        )}

        {regionValue && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <span style={{ color: 'var(--muted-foreground, #64748b)', display: 'inline-flex', alignItems: 'center' }}>
              <MapPin size={15} />
            </span>
            <span
              style={{
                color: 'var(--muted-foreground, #64748b)',
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '.06em',
                minWidth: 72
              }}
            >
              {t('pipeline.region') || 'Région'}
            </span>
            <span style={{ color: 'var(--foreground, #e2e8f0)', fontWeight: 500 }}>{regionValue}</span>
          </div>
        )}

        <ContactRow
          icon={<Phone size={15} />}
          label={t('pipeline.phone')}
          value={
            phoneValue ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <a
                  href={`tel:${phoneValue}`}
                  style={{ color: '#60a5fa', textDecoration: 'none', fontWeight: 600 }}
                >
                  {phoneValue}
                </a>
                <WhatsAppActionMenu
                  phone={phoneValue}
                  companyName={item.companyName}
                  contactName={cityValue || undefined}
                  countryCode={item.country || item.companyCountry || undefined}
                />
              </div>
            ) : (
              <span style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}>
                {t('pipeline.notSpecified')}
              </span>
            )
          }
          canEdit={canEdit}
          isEditing={editingField === 'phone'}
          onStartEdit={() => startEdit('phone', phoneValue)}
          isEmpty={!phoneValue}
          lang={lang}
          editControls={renderInlineEditor(
            'phone',
            lang === 'en' ? 'e.g. +237 6XX XXX XXX' : 'Ex : +237 6XX XXX XXX',
            'tel'
          )}
        />

        <ContactRow
          icon={<Mail size={15} />}
          label={t('pipeline.email')}
          value={
            emailValue ? (
              <a
                href={`mailto:${emailValue}`}
                style={{
                  color: '#60a5fa',
                  textDecoration: 'none',
                  fontWeight: 600,
                  wordBreak: 'break-all',
                  lineHeight: 1.4
                }}
              >
                {emailValue}
              </a>
            ) : (
              <span style={{ color: 'var(--muted-foreground, #64748b)', fontStyle: 'italic' }}>
                {t('pipeline.notSpecified')}
              </span>
            )
          }
          canEdit={canEdit}
          isEditing={editingField === 'email'}
          onStartEdit={() => startEdit('email', emailValue)}
          isEmpty={!emailValue}
          lang={lang}
          editControls={renderInlineEditor(
            'email',
            'contact@entreprise.com',
            'email'
          )}
        />

        {extraRows}

        {/* Action itinéraire GPS */}
        <div style={{ marginTop: 4, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <a
            href={
              item.lastVisitLocation
                ? `https://www.google.com/maps/dir/?api=1&destination=${item.lastVisitLocation.latitude},${item.lastVisitLocation.longitude}`
                : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                    [item.companyName, quarterValue, cityValue].filter(Boolean).join(', ')
                  )}`
            }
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
              color: '#1B7A3E',
              background: 'rgba(27, 122, 62, 0.12)',
              border: '1px solid rgba(27, 122, 62, 0.3)',
              textDecoration: 'none',
              transition: 'all 150ms ease'
            }}
          >
            <Navigation size={12} />
            <span>
              {item.lastVisitLocation
                ? lang === 'en'
                  ? 'Open GPS Location'
                  : 'Ouvrir position GPS certifiée'
                : lang === 'en'
                  ? 'Navigate (Google Maps)'
                  : 'Itinéraire GPS (Google Maps)'}
            </span>
            {item.lastVisitLocation?.accuracy && (
              <span style={{ fontSize: 9.5, opacity: 0.8 }}>(±{item.lastVisitLocation.accuracy}m)</span>
            )}
          </a>
        </div>
      </div>
    </div>
  )
}
