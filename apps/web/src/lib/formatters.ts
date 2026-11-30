/**
 * Utilitaires de formatage de l'application Sales Companion.
 */

/**
 * Raccourcit les montants pour les vues mobiles et compactes avec des lettres (K, M, B).
 * Exemples :
 * - 200 000 => "200 K"
 * - 2 000 000 => "2 M"
 * - 234 900 => "235 K"
 * - 1 500 000 => "1,5 M" (fr) / "1.5 M" (en)
 * - 500 => "500"
 */
export function formatCompactAmount(
  val: number | null | undefined,
  locale: string = 'fr'
): string {
  if (val == null || isNaN(val)) return '0'
  const abs = Math.abs(val)
  const sign = val < 0 ? '-' : ''

  if (abs >= 1_000_000_000) {
    const n = abs / 1_000_000_000
    const formatted = n >= 100 ? Math.round(n) : n.toFixed(1)
    const clean = String(formatted).replace(/\.0$/, '').replace('.', locale === 'fr' ? ',' : '.')
    return `${sign}${clean} B`
  }

  if (abs >= 1_000_000) {
    const n = abs / 1_000_000
    const formatted = n >= 100 ? Math.round(n) : n.toFixed(1)
    const clean = String(formatted).replace(/\.0$/, '').replace('.', locale === 'fr' ? ',' : '.')
    return `${sign}${clean} M`
  }

  if (abs >= 1_000) {
    const n = abs / 1_000
    const formatted = n >= 100 ? Math.round(n) : n.toFixed(1)
    const clean = String(formatted).replace(/\.0$/, '').replace('.', locale === 'fr' ? ',' : '.')
    return `${sign}${clean} K`
  }

  return `${sign}${Math.round(abs)}`
}

/**
 * Formate un montant complet selon la locale.
 */
export function formatFullAmount(
  val: number | null | undefined,
  locale: string = 'fr'
): string {
  if (val == null || isNaN(val)) return '0'
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'fr-FR').format(val)
}

/**
 * Formate un montant complet lisible avec sa devise d'organisation (ex: "29 900 XAF", "29 900 FCFA").
 */
export function formatCurrencyAmount(
  val: number | null | undefined,
  locale: string = 'fr',
  currency: string | null | undefined = 'XAF'
): string {
  if (val == null || isNaN(val)) return `0 ${currency || 'XAF'}`
  const formatted = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'fr-FR').format(Math.round(val))
  return `${formatted} ${currency || 'XAF'}`
}

/**
 * Formate une date courte localisée via Intl.DateTimeFormat (ex: "13 nov." en FR, "Nov 13" en EN).
 */
export function formatShortDate(
  dateInput: unknown,
  locale: string = 'fr'
): string {
  if (!dateInput) return ''
  let date: Date | null = null
  if (dateInput instanceof Date) {
    date = dateInput
  } else if (typeof dateInput === 'string' || typeof dateInput === 'number') {
    date = new Date(dateInput)
  } else if (typeof dateInput === 'object') {
    const obj = dateInput as { seconds?: number; _seconds?: number; toDate?: () => Date }
    if (typeof obj.toDate === 'function') {
      date = obj.toDate()
    } else if (typeof obj.seconds === 'number') {
      date = new Date(obj.seconds * 1000)
    } else if (typeof obj._seconds === 'number') {
      date = new Date(obj._seconds * 1000)
    }
  }
  if (!date || isNaN(date.getTime())) {
    return typeof dateInput === 'string' ? dateInput : ''
  }
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'fr-FR', {
    day: 'numeric',
    month: 'short'
  }).format(date)
}
