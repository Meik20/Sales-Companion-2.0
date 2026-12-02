import { COUNTRY_NAMES, type CountryCode } from '@sales-companion/shared'

export const DEFAULT_LANDMARK_COUNTRY: CountryCode = 'CM'

export const COUNTRY_LANDMARK_IMAGES: Record<CountryCode, string> = {
  CM: '/images/landmarks/cm-reunification-monument.webp',
  SN: '/images/landmarks/sn-renaissance.webp',
  CI: '/images/landmarks/ci-pont-hkb.webp',
  BJ: '/images/landmarks/bj-amazone.webp',
  TG: '/images/landmarks/tg-independance.webp',
  CF: '/images/landmarks/cf-colombe-monument.webp',
  TD: '/images/landmarks/td-place-nation.webp'
}

/**
 * Résout l'image monument officielle associée au pays de connexion.
 * Si le pays est absent ou non supporté, retourne systématiquement le Cameroun par défaut.
 */
export function resolveCountryLandmark(countryCode?: string | null): {
  countryCode: CountryCode
  imageUrl: string
} {
  const normalized = (countryCode || '').trim().toUpperCase() as CountryCode
  if (normalized && COUNTRY_NAMES[normalized] && COUNTRY_LANDMARK_IMAGES[normalized]) {
    return {
      countryCode: normalized,
      imageUrl: COUNTRY_LANDMARK_IMAGES[normalized]
    }
  }
  return {
    countryCode: DEFAULT_LANDMARK_COUNTRY,
    imageUrl: COUNTRY_LANDMARK_IMAGES[DEFAULT_LANDMARK_COUNTRY]
  }
}
