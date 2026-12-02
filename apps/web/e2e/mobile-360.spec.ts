import { test, expect } from '@playwright/test'
import fs from 'node:fs'

const STORAGE_STATE = process.env.PLAYWRIGHT_STORAGE_STATE
const HAS_AUTH_STATE = Boolean(STORAGE_STATE && fs.existsSync(STORAGE_STATE))

test.describe('Mobile 360px & réseau 3G — zéro débordement horizontal', () => {
  test.use({ viewport: { width: 360, height: 800 } })

  test('les pages publiques restent utilisables à 360px sans scroll horizontal', async ({ page, context }) => {
    // Simulation 3G via CDP sur Chromium
    const cdp = await context.newCDPSession(page).catch(() => null)
    if (cdp) {
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: (750 * 1024) / 8,
        uploadThroughput: (250 * 1024) / 8
      })
    }

    for (const path of ['/login', '/register', '/support', '/welcome']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('body')).toBeVisible()
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      expect(overflow).toBeLessThanOrEqual(2)
    }

    await page.goto('/welcome', { waitUntil: 'domcontentloaded' })
    await expect(
      page.getByRole('heading', { name: /(Bienvenue sur Sales Companion 2\.0|Welcome to Sales Companion 2\.0)/i })
    ).toBeVisible()
    await expect(page.locator('a[href="/login"]')).toBeVisible()
  })

  test('le Pipeline s affiche sans débordement horizontal à 360px (authentifié)', async ({ browser }) => {
    test.skip(!HAS_AUTH_STATE, 'PLAYWRIGHT_STORAGE_STATE absent')
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
      storageState: STORAGE_STATE
    })
    const page = await context.newPage()
    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)
    await expect(page.locator('.pipeline-kanban-column').first()).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)
    await expect(page.locator('body')).toBeVisible()

    // Vérifie la présence d'onglets d'étapes sur mobile et la bascule en 1 tap
    const stageTabs = page.locator('[role="tablist"] [role="tab"]')
    const tabCount = await stageTabs.count()
    expect(tabCount).toBeGreaterThanOrEqual(3)
    await stageTabs.nth(1).click()
    await expect(stageTabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.pipeline-kanban-column')).toHaveCount(1)

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth
    })
    expect(overflow).toBeLessThanOrEqual(2)
    await context.close()
  })

  test('le Pipeline tablette (768px) garde toutes les colonnes sur une seule rangée', async ({ browser }) => {
    test.skip(!HAS_AUTH_STATE, 'PLAYWRIGHT_STORAGE_STATE absent')
    const context = await browser.newContext({
      viewport: { width: 768, height: 1024 },
      storageState: STORAGE_STATE
    })
    const page = await context.newPage()
    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.pipeline-kanban-column').first()).toBeVisible({ timeout: 20_000 })

    const tops = await page
      .locator('.pipeline-kanban-column')
      .evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().top)))
    expect(tops.length).toBeGreaterThanOrEqual(3)
    expect(new Set(tops).size).toBe(1)

    await context.close()
  })

  test('le Pipeline desktop restaure les zones de scroll indépendantes', async ({ browser }) => {
    test.skip(!HAS_AUTH_STATE, 'PLAYWRIGHT_STORAGE_STATE absent')
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      storageState: STORAGE_STATE
    })
    const page = await context.newPage()
    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)
    await expect(page.locator('.pipeline-kanban-column').first()).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)

    const scrollStates = await page.locator('.pipeline-kanban-column').evaluateAll((columns) =>
      columns.slice(0, 3).map((column) => {
        const style = getComputedStyle(column)
        return {
          overflowY: style.overflowY,
          headerPosition: getComputedStyle(
            column.querySelector('.pipeline-kanban-column-header') as Element
          ).position
        }
      })
    )

    for (const state of scrollStates) {
      expect(state.overflowY).toBe('auto')
      expect(state.headerPosition).toBe('sticky')
    }

    const filterPositions = await page
      .locator('.pipeline-tm-filter-sticky, .pipeline-member-filter-sticky')
      .evaluateAll((filters) => filters.map((filter) => getComputedStyle(filter).position))
    expect(filterPositions.every((position) => position === 'static')).toBe(true)

    const scrollableColumn = await page.locator('.pipeline-kanban-column').evaluateAll((columns) =>
      columns.findIndex((column) => column.scrollHeight > column.clientHeight + 1)
    )
    if (scrollableColumn >= 0) {
      const columns = page.locator('.pipeline-kanban-column')
      await columns.nth(scrollableColumn).evaluate((column) => {
        column.scrollTop = Math.min(80, column.scrollHeight - column.clientHeight)
      })
      const siblingScrollTops = await columns.evaluateAll((elements, index) =>
        elements
          .filter((_, columnIndex) => columnIndex !== index)
          .map((column) => column.scrollTop),
        scrollableColumn
      )
      expect(siblingScrollTops.every((scrollTop) => scrollTop === 0)).toBe(true)
    }

    await context.close()
  })

  test('rejoue une mutation Pipeline locale à la reconnexion (authentifié)', async ({ browser, browserName }) => {
    test.skip(!HAS_AUTH_STATE, 'PLAYWRIGHT_STORAGE_STATE absent')
    test.skip(browserName !== 'chromium', 'Le test de réseau offline utilise Chromium')

    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      isMobile: true,
      hasTouch: true,
      storageState: STORAGE_STATE
    })
    const page = await context.newPage()
    let replayObserved = false

    await page.route('**/api/health**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    )
    await page.route('**/api/pipeline/offline-e2e-replay/activities', async (route) => {
      replayObserved = true
      expect(route.request().method()).toBe('POST')
      expect(route.request().headers()['x-idempotency-key']).toBeTruthy()
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })

    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)
    await expect(page.locator('.pipeline-kanban-column').first()).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/pipeline(?:[/?#]|$)/)
    await expect(page.locator('body')).toBeVisible()

    await context.setOffline(true)
    await expect(page.getByText(/^(Mode Hors-Ligne|Offline Mode)\s*[–-]/i)).toBeVisible({
      timeout: 10_000
    })
    await page.evaluate(() => {
      localStorage.setItem(
        'SC_OFFLINE_MUTATION_QUEUE_V1',
        JSON.stringify([
          {
            id: 'offline-e2e-replay',
            mutationId: 'mut_offline-e2e-replay',
            type: 'add_activity',
            endpoint: '/api/pipeline/offline-e2e-replay/activities',
            method: 'POST',
            payload: { pipelineId: 'offline-e2e-replay', activity: { type: 'note', text: 'E2E replay' } },
            description: 'Pipeline offline replay test',
            queuedAt: new Date().toISOString(),
            retryCount: 0
          }
        ])
      )
      window.dispatchEvent(new CustomEvent('sc-offline-queue-changed', { detail: { count: 1 } }))
    })

    await context.setOffline(false)
    await expect.poll(async () => replayObserved, { timeout: 15_000 }).toBe(true)
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const queue = localStorage.getItem('SC_OFFLINE_MUTATION_QUEUE_V1')
            return queue ? JSON.parse(queue).length : 0
          }),
        { timeout: 10_000 }
      )
      .toBe(0)

    await context.close()
  })
})
