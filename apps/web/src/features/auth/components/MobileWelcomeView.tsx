'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Globe, LogIn } from 'lucide-react'
import { getCountryName } from '@sales-companion/shared'
import { ScIcon } from '@/components/ui/ScIcon'
import { BrandedSplash } from '@/components/feedback/BrandedSplash'
import { routes } from '@/constants/routes'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { useTranslation } from '@/providers/I18nProvider'
import { resolveCountryLandmark } from '@/lib/country-landmarks'
import { notifyNativeAppReady, syncNativeSystemTheme } from '@/lib/native-bridge'

export function MobileWelcomeView() {
  const { user, loading } = useCurrentUser()
  const { lang, setLang } = useTranslation()
  const router = useRouter()
  const isEn = lang === 'en'

  // Fallback immédiat sur le Cameroun puis mise à jour selon le pays IP détecté
  const [landmark, setLandmark] = useState(() => resolveCountryLandmark('CM'))

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === 'support_agent' ? routes.crm : routes.search)
      return
    }
    if (!loading && !user) {
      notifyNativeAppReady()
    }
  }, [user, loading, router])

  useEffect(() => {
    // Cette vue reste toujours sur fond sombre (#0B0F17) : forcer les icônes blanches
    syncNativeSystemTheme(true)
    return () => {
      const isDark = document.documentElement.classList.contains('dark')
      syncNativeSystemTheme(isDark)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/geo/country', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ country?: string }>) : null))
      .then((data) => {
        if (!active || !data?.country) return
        setLandmark(resolveCountryLandmark(data.country))
      })
      .catch(() => {
        // Conserve le fallback Cameroun en cas de perte réseau / hors-ligne
      })
    return () => {
      active = false
    }
  }, [])

  const countryLabel = getCountryName(landmark.countryCode, lang)

  if (!loading && user) {
    return <BrandedSplash fullScreen />
  }

  return (
    <main
      className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#0B0F17] px-5 text-[#F8FAFC]"
      style={{
        paddingTop: 'calc(24px + var(--sc-safe-top, 0px))',
        paddingBottom: 'calc(24px + var(--sc-safe-bottom, 0px))'
      }}
    >
      {/* Image monument du pays de connexion (ou Cameroun par défaut) en arrière-plan */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 select-none">
        <Image
          src={landmark.imageUrl}
          alt=""
          fill
          unoptimized
          priority
          sizes="100vw"
          className="object-cover object-center opacity-35 transition-opacity duration-700"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,15,23,0.72) 0%, rgba(11,15,23,0.56) 45%, rgba(11,15,23,0.94) 100%)'
          }}
        />
      </div>

      {/* Barre supérieure discrète : pays détecté + langue */}
      <header className="relative z-10 flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#121826] px-3 py-1.5 text-xs font-medium text-[#F8FAFC]">
          <Globe size={13} className="text-[#1B7A3E] shrink-0" />
          <span>{countryLabel}</span>
        </div>

        <button
          type="button"
          data-compact-btn="true"
          onClick={() => setLang(isEn ? 'fr' : 'en')}
          className="inline-flex items-center justify-center rounded-full border border-white/15 bg-[#121826] px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-[#2F5BEA] cursor-pointer"
          aria-label={isEn ? 'Switch language to French' : 'Passer en anglais'}
        >
          {isEn ? 'FR' : 'EN'}
        </button>
      </header>

      {/* Bloc central : Logo officiel + Message de bienvenue */}
      <section className="relative z-10 mx-auto flex w-full max-w-sm flex-col items-center text-center">
        <ScIcon size={56} className="mb-5" />

        <p className="font-heading text-lg font-semibold tracking-tight text-white">
          Sales Companion <span className="text-[#1B7A3E]">2.0</span>
        </p>

        <h1 className="mt-3 font-heading text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl">
          {isEn ? 'Welcome to Sales Companion 2.0' : 'Bienvenue sur Sales Companion 2.0'}
        </h1>

        <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#94A3B8]">
          {isEn
            ? 'Find verified companies and manage your sales pipeline on the go.'
            : 'Prospectez des entreprises vérifiées et pilotez votre pipeline commercial sur le terrain.'}
        </p>
      </section>

      {/* Zone d'actions en bas (accessible au pouce) */}
      <footer className="relative z-10 mx-auto flex w-full max-w-sm flex-col items-center gap-3 pb-2">
        <Link
          href={routes.login}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#2F5BEA] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(47,91,234,0.35)] transition-all hover:bg-[#2549c4] active:scale-[0.98]"
        >
          <LogIn size={18} />
          <span>{isEn ? 'Sign in' : 'Se connecter'}</span>
        </Link>

        <Link
          href={routes.register}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:text-white"
        >
          <span>{isEn ? 'New here? Create an account' : 'Pas encore de compte ? Créer un compte'}</span>
        </Link>
      </footer>
    </main>
  )
}
