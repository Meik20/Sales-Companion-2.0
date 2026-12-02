import { chromium } from '@playwright/test'

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000'
const storagePath =
  process.argv[2] ??
  process.env.PLAYWRIGHT_STORAGE_STATE ??
  'C:\\Users\\MEIK20\\Downloads\\sales-companion-auth.json'

const browser = await chromium.launch({ headless: false })
const context = await browser.newContext()
const page = await context.newPage()

await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' })
console.log(`Connectez-vous dans le navigateur ouvert, puis attendez la redirection hors de /login.`)
console.log(`Le state sera enregistré dans: ${storagePath}`)

await page.waitForFunction(
  () => {
    const path = window.location.pathname
    return path !== '/login' && path !== '/register'
  },
  undefined,
  { timeout: 600_000 }
)

const storageState = await context.storageState({ path: storagePath, indexedDB: true })
const firebaseAuthStore = storageState.origins
  .flatMap((origin) => origin.indexedDB ?? [])
  .find((database) => database.name === 'firebaseLocalStorageDb')
  ?.stores.find((store) => store.name === 'firebaseLocalStorage')

if (!firebaseAuthStore?.records.length) {
  await browser.close()
  throw new Error(
    'Aucune session Firebase Auth persistée dans IndexedDB. ' +
      'Connectez-vous complètement, attendez la redirection, puis relancez le helper.'
  )
}

console.log(`PLAYWRIGHT_STORAGE_STATE créé: ${storagePath}`)
console.log(`PowerShell: $env:PLAYWRIGHT_STORAGE_STATE="${storagePath}"`)

await browser.close()
