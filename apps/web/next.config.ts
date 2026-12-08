import type { NextConfig } from 'next'
import path from 'path'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://salescompanion2-0.com'
const IS_PROD = process.env.NODE_ENV === 'production'
// 'unsafe-eval' est uniquement autorisé en développement (HMR webpack). Interdit en production.
const SCRIPT_EVAL_DIRECTIVE = IS_PROD ? '' : " 'unsafe-eval'"

const nextConfig: NextConfig = {
  reactStrictMode: true,

  turbopack: {
    root: path.resolve(__dirname, '../../'),
    resolveAlias: {
      '@aws-sdk/client-s3': false
    }
  },

  serverExternalPackages: ['firebase-admin'],

  webpack: (config) => {
    // unzipper@0.12.5 référence @aws-sdk/client-s3 en dépendance optionnelle (Open.s3_v3)
    config.resolve = config.resolve || {}
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      '@aws-sdk/client-s3': false
    }
    return config
  },

  // Allow dev access from local network
  allowedDevOrigins: ['192.168.1.139', 'localhost', '127.0.0.1'],

  async headers() {
    return [
      // ── Global security headers ──────────────────────────────────────────
      {
        source: '/(.*)',
        headers: [
          // Anti-clickjacking
          { key: 'X-Frame-Options', value: 'DENY' },
          // Enforce HTTPS (HSTS - 2 years, includeSubDomains)
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          // Prevent MIME sniffing
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // XSS protection (legacy browsers)
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          // Restrict referrer leakage
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Restrict browser feature access
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(self), geolocation=(self)'
          },
          // Autoriser l'indexation SEO par défaut (surchargé par route ci-dessous)
          // { key: 'X-Robots-Tag', value: 'noindex' }, // <-- Supprimé volontairement
          // Prevent cross-origin embedding of resources
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
          // Isolate browsing context (prevent cross-origin reads)
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          // Cross-Origin-Embedder-Policy removed globally — overridden per route
          // { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' }, // ← bloquait Googlebot
          // Content-Security-Policy: restrict sources to self + Firebase
          {
            key: 'Content-Security-Policy',
            value: [
              `default-src 'self'`,
              `script-src 'self' 'unsafe-inline'${SCRIPT_EVAL_DIRECTIVE} https://www.googletagmanager.com https://www.google-analytics.com https://maps.googleapis.com https://apis.google.com https://www.googleadservices.com https://googleads.g.doubleclick.net`,
              `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
              `font-src 'self' https://fonts.gstatic.com`,
              `img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://api.qrserver.com https://www.google-analytics.com https://www.googletagmanager.com https://*.google.com https://*.google.cm https://*.googleadservices.com https://*.doubleclick.net`,
              `connect-src 'self' ${APP_URL} https://photon.komoot.io https://*.openstreetmap.org https://overpass-api.de https://nominatim.openstreetmap.org https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://region1.google-analytics.com https://*.firebaseio.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss://*.firebaseio.com https://apis.google.com https://auth.salescompanion2-0.com https://*.google.com https://*.google.cm https://*.googleadservices.com https://*.doubleclick.net`,
              `frame-src 'self' https://apis.google.com https://*.firebaseapp.com https://auth.salescompanion2-0.com https://*.doubleclick.net https://*.google.com`,
              `object-src 'none'`,
              `base-uri 'self'`,
              `form-action 'self'`,
              `upgrade-insecure-requests`
            ].join('; ')
          }
        ]
      },

      // ── API routes: add cache-control to prevent caching of sensitive data ─
      {
        source: '/api/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, private' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' }
        ]
      },

      // ── PWA assets (public, cacheable) ───────────────────────────────────
      {
        source: '/manifest.json',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json' },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }
        ]
      },
      {
        source: '/favicon.svg',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }]
      },

      // ── Téléchargement APK officiel Android ───────────────────────────────
      {
        source: '/downloads/:path*.apk',
        headers: [
          { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
          { key: 'Content-Disposition', value: 'attachment; filename="Sales-Companion-2.0.apk"' },
          { key: 'Cache-Control', value: 'public, max-age=3600, must-revalidate' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' }
        ]
      },

      // ── Sitemap & robots.txt : accès libre pour les crawlers SEO ───────
      {
        source: '/(sitemap.xml|robots.txt)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=3600' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'unsafe-none' }
        ]
      },

      // ── Pages publiques indexées (landing, blog, annuaire) ─────────────
      {
        source: '/(|blog|blog/.*|annuaire|annuaire/.*|terms|privacy)',
        headers: [
          { key: 'X-Robots-Tag', value: 'index, follow' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'unsafe-none' }
        ]
      },

      // ── Routes protégées : pas d'indexation ────────────────────────────
      // Le groupe de route (protected) est transparent dans l'URL Next.js.
      // Les vraies URLs doivent être listées explicitement.
      {
        source:
          '/(admin|settings|pipeline|search|profile|saved|ai|support|upgrade|activate)/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
      },
      {
        source: '/(admin|settings|pipeline|search|profile|saved|ai|support|upgrade|activate)',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
      },

      // ── Pages auth : COOP relâché pour signInWithPopup (Google OAuth) ────
      // COOP 'same-origin' casse la communication popup ↔ opener d'OAuth.
      // 'same-origin-allow-popups' autorise la popup Firebase tout en
      // bloquant les ouvreurs cross-origin non voulus.
      {
        source: '/(login|register)',
        headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' }]
      }
    ]
  }
}

export default nextConfig
