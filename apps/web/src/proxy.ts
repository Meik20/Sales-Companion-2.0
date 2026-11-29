import { NextRequest, NextResponse } from 'next/server'

// ── Legitimate search engine bots — NEVER block these ───────────────────────────
const ALLOWED_BOTS = [
  /googlebot/i,
  /google-inspectiontool/i,
  /adsbot-google/i,
  /bingbot/i,
  /slurp/i, // Yahoo
  /duckduckbot/i,
  /baiduspider/i,
  /yandexbot/i,
  /facebot/i,
  /ia_archiver/i
]

// ── Bot / Scraper User-Agent patterns (malicious) ─────────────────────────────────────────
const BOT_UA_PATTERNS = [
  // Generic crawlers & scrapers
  /crawl/i,
  /spider/i,
  /scraper/i,
  /python-requests/i,
  /node-fetch/i,
  /axios/i,
  /curl/i,
  /wget/i,
  /httpie/i,
  /go-http-client/i,
  /java\/\d/i,
  /ruby/i,
  /php/i,
  /perl/i,
  /libwww/i,
  /lwp/i,
  /mechanize/i,
  // Known scraping tools
  /scrapy/i,
  /selenium/i,
  /playwright/i,
  /puppeteer/i,
  /headless/i,
  /phantomjs/i,
  /jsdom/i,
  /cheerio/i,
  // SEO audit bots (commercial scrapers)
  /ahrefs/i,
  /semrush/i,
  /mj12bot/i,
  /dotbot/i,
  /dataforseo/i,
  /rogerbot/i,
  /exabot/i,
  /blexbot/i
]

// ── In-memory IP rate limiter (Edge-compatible, per-instance) ─────────────────
const ipStore = new Map<string, { count: number; resetAt: number }>()
const API_RATE_LIMIT = 200 // ← augmenté (était 60)
const API_RATE_WINDOW = 60_000 // 1 minute
const SEARCH_RATE_LIMIT = 30 // ← augmenté (était 10)
const SEARCH_RATE_WINDOW = 10_000 // 10 secondes

function getClientIp(req: NextRequest): string {
  // Priorité 1 : en-tête injecté par la plateforme Vercel (non falsifiable par le client)
  const vercelIp = req.headers.get('x-vercel-forwarded-for')
  if (vercelIp && vercelIp.trim()) {
    const first = vercelIp.split(',')[0]?.trim()
    if (first) return first
  }

  // Priorité 2 : dernier saut de x-forwarded-for (ajouté par le proxy de confiance)
  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const parts = xff
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length > 0) return parts[parts.length - 1] ?? 'unknown'
  }

  // Fallback : en-têtes plateforme (Cloudflare / Nginx amont)
  const cfIp = req.headers.get('cf-connecting-ip')
  if (cfIp && cfIp.trim()) return cfIp.trim()

  const realIp = req.headers.get('x-real-ip')
  if (realIp && realIp.trim()) return realIp.trim()

  return 'unknown'
}

function checkInMemoryRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()

  // Nettoyage périodique pour éviter toute fuite mémoire
  if (ipStore.size > 5000) {
    for (const [k, v] of ipStore.entries()) {
      if (now > v.resetAt) ipStore.delete(k)
    }
  }

  const entry = ipStore.get(key)

  if (!entry || now > entry.resetAt) {
    ipStore.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }

  if (entry.count >= limit) return false

  entry.count++
  return true
}

const SENSITIVE_PATH_PREFIXES = [
  '/api/auth/',
  '/api/team/activate',
  '/api/team/org/',
  '/api/payment/',
  '/api/support/public',
  '/api/search/'
]

function isSensitiveEndpoint(pathname: string): boolean {
  return SENSITIVE_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

const redisDegradationMetrics = {
  fallbackCount: 0,
  lastFallbackAt: 0
}

function recordRedisDegradation(reason: string, key: string, sensitive: boolean): void {
  redisDegradationMetrics.fallbackCount += 1
  redisDegradationMetrics.lastFallbackAt = Date.now()
  console.warn(
    JSON.stringify({
      event: 'ratelimit_redis_fallback',
      reason,
      keyScope: key.includes(':search') ? 'search' : 'api',
      sensitive,
      fallbackCount: redisDegradationMetrics.fallbackCount,
      timestamp: new Date().toISOString()
    })
  )
}

/**
 * Distributed sliding-window rate limiter via Upstash Redis REST API (ZSET, Vercel Edge compatible).
 * Falls back to in-memory `ipStore` in local development or when Redis env vars are absent.
 * On sensitive endpoints, applies a stricter fallback limit and emits structured degradation telemetry.
 */
async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  sensitive: boolean
): Promise<boolean> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim()
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

  if (!upstashUrl || !upstashToken) {
    return checkInMemoryRateLimit(key, limit, windowMs)
  }

  const now = Date.now()
  const windowStart = now - windowMs
  const redisKey = `rl:sw:${key}`
  const member = `${now}:${Math.random().toString(36).slice(2, 10)}`
  const fallbackLimit = sensitive ? Math.max(5, Math.floor(limit / 3)) : limit

  try {
    const res = await fetch(`${upstashUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstashToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([
        ['ZREMRANGEBYSCORE', redisKey, 0, windowStart],
        ['ZADD', redisKey, now, member],
        ['ZCARD', redisKey],
        ['PEXPIRE', redisKey, windowMs]
      ])
    })

    if (!res.ok) {
      recordRedisDegradation(`http_${res.status}`, key, sensitive)
      return checkInMemoryRateLimit(key, fallbackLimit, windowMs)
    }

    const data = (await res.json()) as Array<{ result?: number }>
    const count = Number(data?.[2]?.result ?? 1)
    return count <= limit
  } catch (err) {
    recordRedisDegradation(err instanceof Error ? err.message : 'unknown', key, sensitive)
    return checkInMemoryRateLimit(key, fallbackLimit, windowMs)
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  const ua = req.headers.get('user-agent') ?? ''
  const ip = getClientIp(req)

  // ── Redirection immédiate au niveau Edge en mode instance entreprise dédiée ──
  const isEnterpriseMode = process.env.NEXT_PUBLIC_DEPLOYMENT_MODE === 'enterprise'
  if (isEnterpriseMode) {
    if (pathname === '/' || pathname.startsWith('/blog') || pathname.startsWith('/annuaire')) {
      return NextResponse.redirect(new URL('/login', req.url))
    }
  }

  // ── 1. Always allow legitimate search engine crawlers ONLY for public pages (NEVER for API routes) ─────────────────────
  const isAllowedBot = ALLOWED_BOTS.some((pattern) => pattern.test(ua))
  if (isAllowedBot && !pathname.startsWith('/api/')) return NextResponse.next()

  // ── 2. Block known malicious bots / scrapers ────────────────────────────────
  const isBot = BOT_UA_PATTERNS.some((pattern) => pattern.test(ua))
  if (isBot) {
    return new NextResponse('Access denied', {
      status: 403,
      headers: { 'Content-Type': 'text/plain' }
    })
  }

  // ── 2. Require non-empty User-Agent on API routes ─────────────────────────
  if (pathname.startsWith('/api/') && !ua.trim()) {
    return new NextResponse(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  // ── 3. Rate limiting sur routes API ──────────────────────────────────────
  if (pathname.startsWith('/api/')) {
    // Les webhooks de paiement externes gèrent leur propre validation HMAC
    const isWebhook = pathname.startsWith('/api/payment/webhook')
    const isHealthProbe = pathname === '/api/health' || pathname === '/api/ready'
    if (!isWebhook && !isHealthProbe) {
      const isSearch = pathname.includes('/search')
      const limit = isSearch ? SEARCH_RATE_LIMIT : API_RATE_LIMIT
      const window = isSearch ? SEARCH_RATE_WINDOW : API_RATE_WINDOW

      const key = `${ip}:${isSearch ? 'search' : 'api'}`
      const allowed = await checkRateLimit(key, limit, window, isSensitiveEndpoint(pathname))

      if (!allowed) {
        return new NextResponse(JSON.stringify({ error: 'Too many requests. Please slow down.' }), {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '60'
          }
        })
      }
    }
  }

  // ── 4. Anti-scraping response headers ─────────────────────────────────────
  const response = NextResponse.next()
  // NOTE: X-Robots-Tag is managed per-route in next.config.ts — do NOT set globally here
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')

  // ── 5. Auto-détection du pays par géolocalisation si sc_country n'est pas encore positionné ──
  if (!pathname.startsWith('/api/')) {
    const existingCookie = req.cookies.get('sc_country')?.value?.toUpperCase()
    const supportedCountries = new Set<string>(['CM', 'SN', 'CI', 'BJ', 'TG', 'TD', 'CF'])
    if (!existingCookie || !supportedCountries.has(existingCookie)) {
      const detectedGeo = (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (req as any).geo?.country ||
        req.headers.get('x-vercel-ip-country') ||
        req.headers.get('cf-ipcountry') ||
        req.headers.get('x-country-code') ||
        ''
      ).toUpperCase()

      // Règle métier : Si le pays est listé parmi les 7, l'utiliser. Sinon, Cameroun (CM) priorisé.
      const defaultCountry = supportedCountries.has(detectedGeo) ? detectedGeo : 'CM'
      response.cookies.set('sc_country', defaultCountry, {
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        sameSite: 'lax'
      })
    }
  }

  return response
}

export default proxy

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon|manifest|icons|sw.js|workbox).*)']
}
