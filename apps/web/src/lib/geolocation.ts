/**
 * Utilitaire client centralisé pour l'acquisition GPS ("Autour de moi").
 * Déclenche `getCurrentPosition` de manière synchrone dès le tap utilisateur,
 * gère le repli réseau en intérieur et diagnostique les WebViews Android APK.
 */

export type GeolocationFailureReason = 'unsupported' | 'denied' | 'unavailable' | 'out_of_country'

export type GeolocationResult =
  | {
      ok: true
      latitude: number
      longitude: number
      accuracy?: number
    }
  | {
      ok: false
      reason: Exclude<GeolocationFailureReason, 'out_of_country'>
      permissionState?: PermissionState
      isWebView?: boolean
    }

export function isAndroidWebViewRuntime(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (!ua) return false
  return /\bwv\b/i.test(ua) || (/Android/i.test(ua) && /Version\/[\d.]+/i.test(ua) && !/EdgA|SamsungBrowser|OPR/i.test(ua))
}

function getCurrentPositionAsync(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options)
  })
}

async function readGeolocationPermissionState(): Promise<PermissionState | undefined> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return undefined
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName })
    return status.state
  } catch {
    return undefined
  }
}

export async function requestUserPosition(): Promise<GeolocationResult> {
  const isWebView = isAndroidWebViewRuntime()

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, reason: 'unsupported', isWebView }
  }

  // 1. Appel synchrone immédiat pour préserver le contexte de geste utilisateur
  // (Edge / Chrome / Safari mobile). Tolère un fix récent (< 60s).
  try {
    const pos = await getCurrentPositionAsync({
      enableHighAccuracy: true,
      timeout: 6000,
      maximumAge: 60_000
    })
    return {
      ok: true,
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy
    }
  } catch (err) {
    const code = (err as GeolocationPositionError | null)?.code
    if (code === 1) {
      const permissionState = await readGeolocationPermissionState()
      return {
        ok: false,
        reason: 'denied',
        permissionState: permissionState ?? 'denied',
        isWebView
      }
    }
  }

  // 2. Repli immédiat en précision réseau (Wi-Fi / antenne cellulaire), utile en intérieur
  try {
    const pos = await getCurrentPositionAsync({
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 120_000
    })
    return {
      ok: true,
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy
    }
  } catch (err) {
    const code = (err as GeolocationPositionError | null)?.code
    const permissionState = await readGeolocationPermissionState()
    if (code === 1 || permissionState === 'denied') {
      return {
        ok: false,
        reason: 'denied',
        permissionState: permissionState ?? 'denied',
        isWebView
      }
    }
    return { ok: false, reason: 'unavailable', permissionState, isWebView }
  }
}

export function getGeolocationHelpCopy(
  reason: GeolocationFailureReason,
  lang: string,
  options?: { isWebView?: boolean }
): { title: string; description: string; allowRetry: boolean } {
  const isEn = lang === 'en'
  const isWebView = Boolean(options?.isWebView)

  if (reason === 'denied') {
    if (isWebView) {
      return {
        title: isEn ? 'GPS blocked in this app build' : 'GPS bloqué dans cette version de l’application',
        description: isEn
          ? 'This Android app build lacks native GPS permission. Open salescompanion2-0.com in Chrome/Edge or pick a city hub below:'
          : 'Cette build Android n’inclut pas l’autorisation GPS native. Ouvrez salescompanion2-0.com dans Chrome/Edge ou choisissez un pôle :',
        allowRetry: false
      }
    }
    return {
      title: isEn ? 'Location permission blocked' : 'Localisation bloquée',
      description: isEn
        ? 'Allow Location in your browser site settings (lock icon next to the URL) and turn on device GPS, or pick a hub below:'
        : 'Autorisez la localisation dans les paramètres du site (icône à côté de l’URL) et activez le GPS du téléphone, ou choisissez un pôle :',
      allowRetry: true
    }
  }

  if (reason === 'out_of_country') {
    return {
      title: isEn ? 'Position outside active country' : 'Position hors du pays actif',
      description: isEn
        ? 'Your current GPS coordinates are outside this country. Pick a local hub below:'
        : 'Votre GPS est hors de ce pays. Choisissez un pôle ci-dessous :',
      allowRetry: true
    }
  }

  if (reason === 'unsupported') {
    return {
      title: isEn ? 'Geolocation unsupported' : 'Géolocalisation indisponible',
      description: isEn
        ? 'Geolocation is not supported in this context. Pick a local hub below:'
        : 'La géolocalisation n’est pas disponible dans cet environnement. Choisissez un pôle :',
      allowRetry: false
    }
  }

  return {
    title: isEn ? 'GPS signal unavailable' : 'Signal GPS indisponible',
    description: isEn
      ? 'Could not lock your position. Retry or pick a local hub:'
      : 'Impossible de fixer votre position. Réessayez ou choisissez un pôle :',
    allowRetry: true
  }
}
