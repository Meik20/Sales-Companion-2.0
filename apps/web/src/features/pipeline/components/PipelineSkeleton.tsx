'use client'

/**
 * Squelette de chargement du Pipeline (barre de stats 48 px + colonnes Kanban).
 * Remplace les spinners génériques pour éviter les sauts de mise en page.
 */
export function PipelineSkeleton({ columns = 3 }: { columns?: number }) {
  return (
    <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Chargement du pipeline">
      {/* Barre de stats compacte 48 px */}
      <div
        className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-3.5 py-2"
        style={{ minHeight: 48 }}
      >
        <div className="h-3.5 w-24 rounded bg-secondary" />
        <div className="h-3.5 w-28 rounded bg-secondary" />
        <div className="h-3.5 w-20 rounded bg-secondary" />
        <div className="h-3.5 w-20 rounded bg-secondary" />
      </div>

      {/* Colonnes Kanban */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          columns >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'
        }`}
      >
        {Array.from({ length: columns }).map((_, colIdx) => (
          <div
            key={colIdx}
            className="flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card/60 p-3.5"
          >
            {/* Header colonne */}
            <div className="flex items-center justify-between pb-2 border-b border-border/50">
              <div className="h-4 w-28 rounded bg-secondary" />
              <div className="h-5 w-8 rounded-md bg-secondary" />
            </div>

            {/* Cartes squelettes */}
            {Array.from({ length: 3 }).map((__, cardIdx) => (
              <div
                key={cardIdx}
                className="rounded-xl border border-border/60 bg-card p-3 space-y-2"
              >
                <div className="h-4 w-3/4 rounded bg-secondary" />
                <div className="h-3 w-1/2 rounded bg-secondary/80" />
                <div className="flex items-center gap-2 pt-1">
                  <div className="h-5 w-20 rounded-md bg-secondary" />
                  <div className="h-5 w-16 rounded-md bg-secondary/80" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
