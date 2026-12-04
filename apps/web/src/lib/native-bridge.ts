'use client'

export type NativeSafeAreaInsets = {
  top?: number
  bottom?: number
}

interface AndroidNativeBridge {
  setSystemTheme?: (isDark: boolean) => void
  onAppReady?: () => void
  getSafeAreaInsets?: () => string | NativeSafeAreaInsets | null
}

declare global {
  interface Window {
    AndroidNative?: AndroidNativeBridge
    AndroidBridge?: AndroidNativeBridge
    __SC_SAFE_AREA__?: NativeSafeAreaInsets
    __setScSafeArea?: (
      topOrInsets: number | NativeSafeAreaInsets,
      bottom?: number
    ) => void
  }
}

function clampInsetPx(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(120, Math.round(value * 10) / 10))
}

function parseInsetsPayload(
  raw: string | NativeSafeAreaInsets | null | undefined
): NativeSafeAreaInsets | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object') {
        return parsed as NativeSafeAreaInsets
      }
    } catch {
      return null
    }
    return null
  }
  return raw
}

function getAndroidBridge(): AndroidNativeBridge | undefined {
  if (typeof window === 'undefined') return undefined
  return window.AndroidNative ?? window.AndroidBridge
}

/**
 * Applique les marges système (status bar & barre de navigation) en variables CSS globales
 * sur :root afin que la WebView Android Edge-to-Edge reste parfaitement alignée.
 */
export function applySafeAreaInsets(topPx?: number, bottomPx?: number): void {
  if (typeof document === 'undefined') return
  const rootStyle = document.documentElement.style
  const safeTop = clampInsetPx(topPx)
  const safeBottom = clampInsetPx(bottomPx)

  if (safeTop !== null) {
    rootStyle.setProperty('--sc-safe-top', `${safeTop}px`)
  }
  if (safeBottom !== null) {
    rootStyle.setProperty('--sc-safe-bottom', `${safeBottom}px`)
  }
}

/**
 * Initialise le pont Edge-to-Edge côté navigateur pour recevoir les insets
 * injectés par Android (`__setScSafeArea`, `__SC_SAFE_AREA__` ou `getSafeAreaInsets`).
 */
export function initNativeSafeAreaBridge(): void {
  if (typeof window === 'undefined') return

  window.__setScSafeArea = (topOrInsets, bottom) => {
    if (typeof topOrInsets === 'number') {
      window.__SC_SAFE_AREA__ = { top: topOrInsets, bottom }
      applySafeAreaInsets(topOrInsets, bottom)
      return
    }
    if (topOrInsets && typeof topOrInsets === 'object') {
      window.__SC_SAFE_AREA__ = topOrInsets
      applySafeAreaInsets(topOrInsets.top, topOrInsets.bottom)
    }
  }

  const cached = parseInsetsPayload(window.__SC_SAFE_AREA__)
  if (cached) {
    applySafeAreaInsets(cached.top, cached.bottom)
    return
  }

  try {
    const raw = getAndroidBridge()?.getSafeAreaInsets?.()
    const bridgeInsets = parseInsetsPayload(raw)
    if (bridgeInsets) {
      window.__SC_SAFE_AREA__ = bridgeInsets
      applySafeAreaInsets(bridgeInsets.top, bridgeInsets.bottom)
    }
  } catch {
    // Pont natif absent ou non encore prêt
  }
}

/**
 * Synchronise l'apparence des icônes système Android (claires sur fond sombre, sombres sur fond clair).
 */
export function syncNativeSystemTheme(isDark: boolean): void {
  try {
    getAndroidBridge()?.setSystemTheme?.(isDark)
  } catch {
    // Ignore hors contexte WebView Android
  }
}

/**
 * Signale à la coque Android native que l'interface Web interactive est prête à être affichée,
 * permettant de masquer le SplashScreen natif sans double écran de chargement.
 */
export function notifyNativeAppReady(): void {
  try {
    getAndroidBridge()?.onAppReady?.()
  } catch {
    // Ignore hors contexte WebView Android
  }
}
