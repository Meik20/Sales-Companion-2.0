import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  getGeolocationHelpCopy,
  isAndroidWebViewRuntime,
  requestUserPosition
} from '../geolocation'

describe('geolocation helper', () => {
  const originalGeolocation = navigator.geolocation
  const originalPermissions = navigator.permissions
  const originalUA = navigator.userAgent

  afterEach(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: originalGeolocation,
      configurable: true
    })
    Object.defineProperty(navigator, 'permissions', {
      value: originalPermissions,
      configurable: true
    })
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUA,
      configurable: true
    })
    vi.restoreAllMocks()
  })

  it('detects Android WebView vs Chrome/Edge Mobile accurately', () => {
    expect(
      isAndroidWebViewRuntime(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36'
      )
    ).toBe(true)

    expect(
      isAndroidWebViewRuntime(
        'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.0.0'
      )
    ).toBe(false)

    expect(
      isAndroidWebViewRuntime(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
      )
    ).toBe(false)
  })

  it('invokes getCurrentPosition synchronously on user tap before querying permissions', async () => {
    const querySpy = vi.fn().mockResolvedValue({ state: 'prompt' })
    const getCurrentPositionSpy = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 4.0511,
          longitude: 9.7679,
          accuracy: 20
        }
      } as GeolocationPosition)
    })

    Object.defineProperty(navigator, 'permissions', {
      value: { query: querySpy },
      configurable: true
    })
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: getCurrentPositionSpy },
      configurable: true
    })

    const promise = requestUserPosition()
    // Appel synchrone garanti avant tout microtask / await
    expect(getCurrentPositionSpy).toHaveBeenCalledTimes(1)
    expect(querySpy).not.toHaveBeenCalled()

    const res = await promise
    expect(res).toEqual({
      ok: true,
      latitude: 4.0511,
      longitude: 9.7679,
      accuracy: 20
    })
  })

  it('falls back to network accuracy when high-accuracy GPS times out', async () => {
    const getCurrentPositionSpy = vi
      .fn()
      .mockImplementationOnce((_success: PositionCallback, error: PositionErrorCallback) => {
        error({ code: 3, message: 'Timeout' } as GeolocationPositionError)
      })
      .mockImplementationOnce((success: PositionCallback) => {
        success({
          coords: {
            latitude: 3.848,
            longitude: 11.5021,
            accuracy: 150
          }
        } as GeolocationPosition)
      })

    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: getCurrentPositionSpy },
      configurable: true
    })

    const res = await requestUserPosition()
    expect(getCurrentPositionSpy).toHaveBeenCalledTimes(2)
    expect(res).toEqual({
      ok: true,
      latitude: 3.848,
      longitude: 11.5021,
      accuracy: 150
    })
  })

  it('flags WebView runtime when permission is denied inside Android APK WebView', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      configurable: true
    })
    Object.defineProperty(navigator, 'permissions', {
      value: { query: vi.fn().mockResolvedValue({ state: 'denied' }) },
      configurable: true
    })
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((_success: PositionCallback, error: PositionErrorCallback) => {
          error({ code: 1, message: 'User denied Geolocation' } as GeolocationPositionError)
        })
      },
      configurable: true
    })

    const res = await requestUserPosition()
    expect(res).toEqual({
      ok: false,
      reason: 'denied',
      permissionState: 'denied',
      isWebView: true
    })

    const webViewCopy = getGeolocationHelpCopy('denied', 'fr', { isWebView: true })
    expect(webViewCopy.allowRetry).toBe(false)
    expect(webViewCopy.description).toContain('Chrome/Edge')

    const browserCopy = getGeolocationHelpCopy('denied', 'fr', { isWebView: false })
    expect(browserCopy.allowRetry).toBe(true)
  })
})
