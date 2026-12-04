'use client'

import { ScIcon } from '@/components/ui/ScIcon'

type BrandedSplashProps = {
  /** Plein écran pour l'initialisation / transitions, ou compact pour un bloc interne */
  fullScreen?: boolean
  /** Libellé d'état métier optionnel (ex: activation en cours). Par défaut, aucun texte générique. */
  statusLabel?: string
  /** Affiche le logotype texte sous l'emblème */
  showWordmark?: boolean
}

/**
 * Écran de chargement de marque épuré et natif (sans texte générique « Chargement... »).
 * Respecte la Charte Graphique Sales Companion 2.0 : ScIcon + Outfit Semi-Bold 600 + #1B7A3E / #2F5BEA.
 */
export function BrandedSplash({
  fullScreen = true,
  statusLabel,
  showWordmark = true
}: BrandedSplashProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={statusLabel || 'Sales Companion 2.0'}
      className={
        fullScreen
          ? 'relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-background px-6 text-foreground select-none'
          : 'flex w-full flex-col items-center justify-center py-12 px-4 text-foreground select-none'
      }
      style={
        fullScreen
          ? {
              paddingTop: 'var(--sc-safe-top, 0px)',
              paddingBottom: 'var(--sc-safe-bottom, 0px)'
            }
          : undefined
      }
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes scSplashPulse {
              0%, 100% { transform: scale(1); opacity: 1; }
              50% { transform: scale(1.035); opacity: 0.92; }
            }
            @keyframes scProgressSlide {
              0% { transform: translateX(-100%); }
              50% { transform: translateX(40%); }
              100% { transform: translateX(220%); }
            }
          `
        }}
      />

      {fullScreen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, rgba(27, 122, 62, 0.08) 0%, rgba(47, 91, 234, 0.04) 32%, transparent 68%)'
          }}
        />
      )}

      <div className="relative z-10 flex flex-col items-center">
        {/* Emblème officiel posé directement sans encadré (Charte §2) */}
        <ScIcon
          size={fullScreen ? 56 : 44}
          style={{ animation: 'scSplashPulse 2s ease-in-out infinite' }}
        />

        {/* Titrage conforme Charte §2.1 : Outfit Semi-Bold (600) + 2.0 en #1B7A3E solide */}
        {showWordmark && (
          <p className="mt-4 mb-0 font-heading text-[18px] font-semibold tracking-tight text-foreground">
            Sales Companion <span className="text-[#1B7A3E]">2.0</span>
          </p>
        )}

        {/* Barre de progression fluide ultra-fine (sans texte générique) */}
        <div
          aria-hidden="true"
          className="mt-4 h-[3px] w-28 overflow-hidden rounded-full bg-border/80"
        >
          <div
            className="h-full w-12 rounded-full"
            style={{
              background: 'linear-gradient(90deg, #1B7A3E 0%, #2F5BEA 100%)',
              animation: 'scProgressSlide 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite'
            }}
          />
        </div>

        {statusLabel ? (
          <p className="mt-3 mb-0 text-[12.5px] font-medium text-muted-foreground text-center">
            {statusLabel}
          </p>
        ) : (
          <span className="sr-only">Sales Companion 2.0</span>
        )}
      </div>
    </div>
  )
}
