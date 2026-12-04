'use client'

type BrandedSplashProps = {
  /** Plein écran pour l'initialisation / transitions, ou compact pour un bloc interne */
  fullScreen?: boolean
  /** Libellé d'état métier optionnel (ex: finalisation de l'activation). Par défaut, aucun texte. */
  statusLabel?: string
  /** Conservé pour compatibilité d'API ; ignoré afin de ne jamais afficher d'icône ni logo au chargement. */
  showWordmark?: boolean
}

/**
 * Vue de chargement plein écran / bloc épurée, sans icône ni logo (Skeleton App Shell + barre de progression).
 * Respecte la Charte Graphique Sales Companion 2.0 : #1B7A3E / #2F5BEA et surfaces claires/sombres natives.
 */
export function BrandedSplash({
  fullScreen = true,
  statusLabel
}: BrandedSplashProps) {
  if (!fullScreen) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={statusLabel || 'Sales Companion 2.0'}
        className="w-full max-w-md mx-auto py-8 px-4 space-y-4 animate-pulse select-none"
      >
        <div className="h-5 w-44 rounded-full bg-secondary" />
        <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-5">
          <div className="h-3.5 w-32 rounded-full bg-secondary" />
          <div className="h-10 w-full rounded-xl bg-secondary/75" />
          <div className="h-3.5 w-28 rounded-full bg-secondary" />
          <div className="h-10 w-full rounded-xl bg-secondary/75" />
          <div className="pt-2">
            <div className="h-11 w-full rounded-xl bg-secondary" />
          </div>
        </div>
        {statusLabel ? (
          <p className="text-center text-[12.5px] font-medium text-muted-foreground">{statusLabel}</p>
        ) : (
          <span className="sr-only">Sales Companion 2.0</span>
        )}
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={statusLabel || 'Sales Companion 2.0'}
      className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground select-none"
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes scTopProgress {
              0% { transform: translateX(-100%); }
              50% { transform: translateX(35%); }
              100% { transform: translateX(240%); }
            }
          `
        }}
      />

      {/* Barre de progression ultra-fine collée sous la barre d'état */}
      <div
        aria-hidden="true"
        className="fixed left-0 right-0 z-50 h-[2.5px] overflow-hidden bg-border/40"
        style={{ top: 'var(--sc-safe-top, 0px)' }}
      >
        <div
          className="h-full w-2/5 rounded-full"
          style={{
            background: 'linear-gradient(90deg, #1B7A3E 0%, #2F5BEA 100%)',
            animation: 'scTopProgress 1.3s cubic-bezier(0.4, 0, 0.2, 1) infinite'
          }}
        />
      </div>

      {statusLabel ? (
        <div
          className="flex flex-1 flex-col items-center justify-center px-6 text-center"
          style={{
            paddingTop: 'var(--sc-safe-top, 0px)',
            paddingBottom: 'var(--sc-safe-bottom, 0px)'
          }}
        >
          <div className="w-full max-w-xs space-y-3 animate-pulse">
            <div className="mx-auto h-3 w-40 rounded-full bg-secondary" />
            <div className="mx-auto h-2.5 w-28 rounded-full bg-secondary/70" />
          </div>
          <p className="mt-4 text-[13px] font-medium text-muted-foreground">{statusLabel}</p>
        </div>
      ) : (
        <>
          {/* Squelette d'en-tête Edge-to-Edge */}
          <div
            className="shrink-0 border-b border-border/70 bg-card px-4 animate-pulse"
            style={{ paddingTop: 'var(--sc-safe-top, 0px)' }}
          >
            <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-secondary lg:hidden" />
                <div className="h-4 w-36 rounded-full bg-secondary" />
              </div>
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full bg-secondary" />
                <div className="h-8 w-8 rounded-full bg-secondary" />
              </div>
            </div>
          </div>

          {/* Squelette de contenu principal (barre de recherche + pilules + cartes) */}
          <div
            className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 lg:p-7 animate-pulse"
            style={{ paddingBottom: 'calc(76px + var(--sc-safe-bottom, 0px))' }}
          >
            <div className="space-y-4">
              {/* Barre de recherche fantôme */}
              <div className="flex gap-2">
                <div className="h-11 flex-1 rounded-xl border border-border/60 bg-card" />
                <div className="h-11 w-12 rounded-xl bg-secondary" />
              </div>

              {/* Pilules de filtres fantômes */}
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="h-8 w-8 shrink-0 rounded-full bg-secondary" />
                <div className="h-8 w-8 shrink-0 rounded-full bg-secondary" />
                <div className="h-8 w-20 shrink-0 rounded-full bg-secondary" />
                <div className="h-8 w-28 shrink-0 rounded-full bg-secondary/80" />
                <div className="h-8 w-24 shrink-0 rounded-full bg-secondary/60" />
              </div>

              {/* Grille de cartes fantômes */}
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-border/60 bg-card p-4 space-y-2.5"
                    style={{ animationDelay: `${idx * 70}ms` }}
                  >
                    <div className="h-4 w-2/3 rounded-full bg-secondary" />
                    <div className="h-3 w-1/2 rounded-full bg-secondary/75" />
                    <div className="pt-1 flex items-center justify-between">
                      <div className="h-6 w-24 rounded-lg bg-secondary/80" />
                      <div className="h-4 w-4 rounded-full bg-secondary/60" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Squelette barre de navigation mobile en bas */}
          <div
            className="fixed bottom-0 left-0 right-0 flex items-center justify-around border-t border-border/70 bg-card px-3 pt-2.5 lg:hidden animate-pulse"
            style={{ paddingBottom: 'calc(10px + var(--sc-safe-bottom, 0px))' }}
          >
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex flex-col items-center gap-1.5">
                <div className="h-5 w-5 rounded-md bg-secondary" />
                <div className="h-2 w-9 rounded-full bg-secondary/75" />
              </div>
            ))}
          </div>
        </>
      )}

      <span className="sr-only">Sales Companion 2.0</span>
    </div>
  )
}
