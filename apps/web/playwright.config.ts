import { defineConfig, devices } from '@playwright/test'

const PORT = process.env.PLAYWRIGHT_PORT ?? (process.env.CI ? '3005' : '3000')
const BASE_URL = `http://localhost:${PORT}`

/**
 * Configuration Playwright — Sales Companion 2.0
 *
 * Stratégie CI :
 * - En CI (`CI=true`), l'app est pré-construite par le job GitHub Actions (`npm run build:web`)
 *   puis servie via `next start` sur le port 3000.
 * - En local, le serveur dev est réutilisé s'il tourne déjà (`reuseExistingServer: true`).
 *
 * Séparation des tests :
 * - `public/`   → pages accessibles sans authentification (login, register, landing)
 * - `auth/`     → parcours authentifiés (nécessitent storageState ou Firebase Emulator)
 * Les tests `auth/` sont ignorés en CI tant que les fixtures ne sont pas disponibles.
 */
export default defineConfig({
  testDir: './e2e',
  /* Répertoire des rapports HTML */
  outputDir: './playwright-results',

  /* Exécution parallèle désactivée en CI pour éviter les race conditions réseau */
  fullyParallel: !process.env.CI,

  /* Bloque le build si test.only est oublié */
  forbidOnly: !!process.env.CI,

  /* Rejoue jusqu'à 2 fois en CI pour absorber les flakiness réseaux */
  retries: process.env.CI ? 2 : 0,

  /* 1 worker en CI (serveur unique), auto en local */
  workers: process.env.CI ? 1 : undefined,

  /* Rapport HTML + résumé console */
  reporter: process.env.CI
    ? [['html', { outputFolder: 'playwright-report', open: 'never' }], ['github']]
    : [['html', { open: 'on-failure' }], ['list']],

  use: {
    baseURL: BASE_URL,

    /* Timeout généreux pour les pages Next.js en SSR */
    navigationTimeout: 30_000,
    actionTimeout: 15_000,

    /* Trace sur le premier retry uniquement */
    trace: 'on-first-retry',

    /* Screenshot uniquement sur échec */
    screenshot: 'only-on-failure',

    /* Pas de vidéo en CI (trop lourd) */
    video: process.env.CI ? 'off' : 'on-first-retry'
  },

  /* Projets — seul Chromium tourne en CI */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    },

    /* Firefox et WebKit : exécution locale uniquement */
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      grep: process.env.CI ? /^$/ : undefined // skip en CI
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      grep: process.env.CI ? /^$/ : undefined // skip en CI
    },

    /* Mobile : exécution locale uniquement */
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
      grep: process.env.CI ? /^$/ : undefined
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
      grep: process.env.CI ? /^$/ : undefined
    }
  ],

  /**
   * Serveur web :
   * - CI   : `next start` (l'app doit être buildée avant par le job CI)
   * - Local: `npm run dev` (réutilise le serveur si déjà démarré)
   */
  webServer: {
    command: process.env.CI ? `npx next start -p ${PORT}` : 'npm run dev',
    url: BASE_URL,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      PORT,
      NODE_ENV: process.env.CI ? 'production' : 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      // Variables Firebase fictives pour le build CI (aucun appel réel n'est effectué)
      ...(process.env.CI
        ? {
            NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? 'ci-fake-key',
            NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
              process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? 'sales-companion-ci.firebaseapp.com',
            NEXT_PUBLIC_FIREBASE_PROJECT_ID:
              process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'sales-companion-ci',
            NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
              process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? 'sales-companion-ci.appspot.com',
            NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
              process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '000000000000',
            NEXT_PUBLIC_FIREBASE_APP_ID:
              process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '1:000000000000:web:000000000000'
          }
        : {})
    }
  }
})
