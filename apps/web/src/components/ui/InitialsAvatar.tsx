'use client'

import React from 'react'
import { Crown } from 'lucide-react'

const TONE_CLASSES = [
  'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30'
]

function getInitials(name?: string | null, email?: string | null): string {
  const clean = (name || '').trim()
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${parts[0]![0] || ''}${parts[parts.length - 1]![0] || ''}`.toUpperCase()
    }
    return clean.slice(0, 2).toUpperCase()
  }
  const mail = (email || '').trim()
  return mail ? mail.slice(0, 2).toUpperCase() : 'SC'
}

function getToneIndex(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return hash % TONE_CLASSES.length
}

export interface InitialsAvatarProps {
  name?: string | null
  email?: string | null
  size?: 'sm' | 'md' | 'lg'
  variant?: 'default' | 'coordinator' | 'support'
  className?: string
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-9 w-9 text-[12px]',
  lg: 'h-10 w-10 text-[13px]'
}

export function InitialsAvatar({
  name,
  email,
  size = 'md',
  variant = 'default',
  className = ''
}: InitialsAvatarProps) {
  const initials = getInitials(name, email)
  const seed = `${name || ''}:${email || ''}`
  const toneClass =
    variant === 'coordinator'
      ? 'bg-primary text-primary-foreground border-primary'
      : variant === 'support'
        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
        : TONE_CLASSES[getToneIndex(seed)]

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-heading font-semibold tracking-tight select-none ${SIZE_CLASSES[size]} ${toneClass} ${className}`}
      aria-hidden="true"
    >
      {variant === 'coordinator' ? <Crown size={size === 'sm' ? 14 : 16} /> : initials}
    </div>
  )
}
