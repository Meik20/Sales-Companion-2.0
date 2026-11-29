/**
 * Suite E2E — Authentification & Garde d'accès (pages publiques)
 *
 * Ces tests ne nécessitent PAS d'être connecté.
 * Ils vérifient :
 * 1. Le rendu des pages publiques `/login` et `/register`
 * 2. La validation des formulaires
 * 3. La redirection des routes protégées vers `/login` sans session
 *
 * Les parcours authentifiés complets nécessitent `PLAYWRIGHT_STORAGE_STATE`
 * (ou Firebase Emulator) et sont isolés dans les specs protégées.
 */
import { test, expect, type Page } from '@playwright/test'

/** Attend que le DOM principal soit visible après hydratation Next.js. */
async function waitForHydration(page: Page): Promise<void> {
  await page.waitForSelector('body', { state: 'visible', timeout: 20_000 })
}

// ─── Page /login ────────────────────────────────────────────────────────────

test.describe('Page de connexion (/login)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await waitForHydration(page)
  })

  test('affiche les champs email et mot de passe', async ({ page }) => {
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 15_000 })
  })

  test('affiche un bouton de soumission', async ({ page }) => {
    const submitBtn = page.locator('button[type="submit"]')
    await expect(submitBtn).toBeVisible({ timeout: 15_000 })
  })

  test('affiche une erreur sur soumission du formulaire vide', async ({ page }) => {
    const submitBtn = page.locator('button[type="submit"]')
    await submitBtn.click()

    const hasHtml5Validation = await page
      .locator('input[type="email"]:invalid')
      .count()
      .then((n) => n > 0)

    if (!hasHtml5Validation) {
      await expect(
        page.locator('[role="alert"], .error-message, [data-testid="error"]').first()
      ).toBeVisible({ timeout: 10_000 })
    }
  })

  test("redirige vers /register depuis le lien d'inscription", async ({ page }) => {
    const registerLink = page
      .locator('a[href*="register"]')
      .or(page.locator('a', { hasText: /S'inscrire|Register|Créer un compte/i }))
      .first()

    if ((await registerLink.count()) === 0) {
      test.skip()
      return
    }

    await registerLink.click()
    await page.waitForURL(/register/, { timeout: 15_000 })
  })
})

// ─── Page /register ─────────────────────────────────────────────────────────

test.describe("Page d'inscription (/register)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/register', { waitUntil: 'domcontentloaded' })
    await waitForHydration(page)
  })

  test('affiche les champs email et mot de passe', async ({ page }) => {
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 15_000 })
  })

  test('affiche le champ nom', async ({ page }) => {
    const nameInput = page
      .locator('input[autoComplete="name"], input[name="name"], input[placeholder*="Jean Dupont"]')
      .first()

    await expect(nameInput).toBeVisible({ timeout: 15_000 })
  })

  test('un email invalide déclenche une erreur de validation', async ({ page }) => {
    await page.fill('input[type="email"]', 'email-invalide')
    await page.fill('input[type="password"]', 'MotDePasse123!')

    const submitBtn = page.locator('button[type="submit"]')
    await submitBtn.click()

    const hasHtml5Error = await page
      .locator('input[type="email"]:invalid')
      .count()
      .then((n) => n > 0)

    if (!hasHtml5Error) {
      await expect(
        page.locator('[role="alert"], .error-message, [data-testid="error"]').first()
      ).toBeVisible({ timeout: 10_000 })
    }
  })
})

// ─── Redirection des routes protégées ───────────────────────────────────────

test.describe('Redirection des routes protégées', () => {
  const protectedRoutes = ['/pipeline', '/search', '/dashboard', '/team']

  for (const route of protectedRoutes) {
    test(`${route} redirige hors de la route protégée sans authentification`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'domcontentloaded' })

      // AuthGuard redirige vers `/` ou `/login` lorsque l'utilisateur n'est pas connecté
      await page.waitForURL((url) => !url.pathname.startsWith(route), { timeout: 15_000 })

      const finalPath = new URL(page.url()).pathname
      expect(finalPath === '/' || finalPath.startsWith('/login')).toBeTruthy()
    })
  }
})
