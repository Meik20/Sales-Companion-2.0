'use client'

import { Download } from 'lucide-react'
import { useTranslation } from '@/providers/I18nProvider'
import { ANDROID_APK_FILENAME, ANDROID_APK_URL, openAppInstallModal } from './AppInstallModal'
import { isMobileRuntime } from '@/lib/runtime'

/**
 * Bouton discret d'installation / téléchargement de l'application officielle.
 * Sur Android, pointe directement vers l'APK officiel (/downloads/sc-2-0.apk).
 */
export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { lang } = useTranslation()
  const isEn = lang === 'en'

  if (typeof window !== 'undefined') {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window.navigator as any).standalone === true
    if (isStandalone) return null
  }

  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '')

  if (isAndroid) {
    return (
      <a
        href={ANDROID_APK_URL}
        download={ANDROID_APK_FILENAME}
        title={isEn ? 'Download official Android APK' : "Télécharger l'application Android officielle (APK)"}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-all duration-150 hover:bg-primary/20 active:scale-95"
        style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}
      >
        <Download size={13} className="shrink-0 text-primary" />
        <span className={compact ? 'hidden md:inline' : 'inline'}>
          {isEn ? 'Download APK' : 'Télécharger APK'}
        </span>
      </a>
    )
  }

  if (!isMobileRuntime()) return null

  return (
    <button
      type="button"
      onClick={() => openAppInstallModal('ios')}
      title={isEn ? 'Install Sales Companion app' : "Installer l'application Sales Companion"}
      className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-all duration-150 hover:bg-primary/20 active:scale-95"
      style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}
    >
      <Download size={13} className="shrink-0 text-primary" />
      <span className={compact ? 'hidden md:inline' : 'inline'}>
        {isEn ? 'Install App' : "Installer l'app"}
      </span>
    </button>
  )
}
