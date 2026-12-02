export const MOBILE_LOGOUT_STORAGE_KEY = 'sc_mobile_logout'

export function isMobileRuntime(): boolean {
  if (typeof navigator === 'undefined') return false

  const userAgent = navigator.userAgent || ''
  const isTouchMac = /Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1

  return (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent) || isTouchMac
  )
}

export function isMobileExperience(): boolean {
  if (typeof window === 'undefined') return false

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window.navigator as any).standalone === true ||
    window.location.search.includes('source=pwa')

  return isMobileRuntime() || window.innerWidth < 768 || isStandalone
}
