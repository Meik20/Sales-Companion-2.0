/**
 * Utilitaire client centralisé pour l'acquisition GPS ("Autour de moi").
 * Unifie la gestion des permissions, le repli réseau en intérieur et les erreurs OS/PWA.
 */

export type GeolocationFailureReason = 'unsupported' | 'denied' | 'unavailable'

export type GeolocationResult =
  | {
      ok: true
      latitude: number
      longitude: number
      accuracy?: number
    }
  | {
      ok: false
      reason: GeolocationFailureReason
      permissionState?: PermissionState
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
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, reason: 'unsupported' }
  }

  const permissionState = await readGeolocationPermissionState()

  // 1. Tentative rapide haute précision (tolère un fix récent < 60s pour éviter les blocages à froid)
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
      return { ok: false, reason: 'denied', permissionState: permissionState ?? 'denied' }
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
    if (code === 1 || permissionState === 'denied') {
      return { ok: false, reason: 'denied', permissionState: permissionState ?? 'denied' }
    }
    return { ok: false, reason: 'unavailable', permissionState }
  }
}
