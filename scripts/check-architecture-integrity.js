/**
 * scripts/check-architecture-integrity.js
 *
 * Script de garde-fou automatique validant l'intégrité architecturale de Sales Companion 2.0.
 * Bloque toute régression (dépendances incompatibles, hardcoding d'UIDs, cassure de modèles, imports non isolés).
 */
const fs = require('fs')
const path = require('path')

let errors = []
let warnings = []

// Helper pour parcourir récursivement un répertoire
function walkSync(dir, fileList = [], filterExts = ['.ts', '.tsx', '.js', '.jsx']) {
  if (!fs.existsSync(dir)) return fileList
  const files = fs.readdirSync(dir)
  for (const file of files) {
    const fullPath = path.join(dir, file)
    const stat = fs.statSync(fullPath)
    if (stat.isDirectory()) {
      if (file !== 'node_modules' && file !== '.next' && file !== 'dist') {
        walkSync(fullPath, fileList, filterExts)
      }
    } else {
      if (filterExts.some((ext) => file.endsWith(ext))) {
        fileList.push(fullPath)
      }
    }
  }
  return fileList
}

console.log("🔍 Démarrage du contrôle d'intégrité architecturale...")

// 1. Vérifier la version de firebase-admin dans apps/web/package.json
try {
  const webPkg = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../apps/web/package.json'), 'utf8')
  )
  const fbAdminVersion = webPkg.dependencies['firebase-admin']
  if (!fbAdminVersion) {
    errors.push("❌ 'firebase-admin' est absent de apps/web/package.json")
  } else if (
    fbAdminVersion.includes('14.') ||
    fbAdminVersion.includes('^14') ||
    fbAdminVersion.includes('~14')
  ) {
    errors.push(
      `❌ RÉGRESSION CRITIQUE : firebase-admin est en version "${fbAdminVersion}". Elle DOIT rester en 13.x pour prévenir le bug ERR_REQUIRE_ESM (jose / jwks-rsa) sur Vercel.`
    )
  } else {
    console.log(`✅ Dépendance firebase-admin sécurisée : ${fbAdminVersion}`)
  }
} catch (e) {
  errors.push(`❌ Impossible de lire apps/web/package.json : ${e.message}`)
}

// 2. Vérifier apps/web/src/lib/firebase-admin.ts (présence des Proxies dynamiques)
try {
  const fbAdminCode = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/lib/firebase-admin.ts'),
    'utf8'
  )
  if (fbAdminCode.includes("import { getAuth } from 'firebase-admin/auth'")) {
    errors.push(
      '❌ Import statique interdit de getAuth trouvé dans firebase-admin.ts. Utiliser le Proxy dynamique avec require() interne.'
    )
  }
  if (fbAdminCode.includes("import { getFirestore } from 'firebase-admin/firestore'")) {
    errors.push(
      '❌ Import statique interdit de getFirestore trouvé dans firebase-admin.ts. Utiliser le Proxy dynamique avec require() interne.'
    )
  }
  if (!fbAdminCode.includes('new Proxy')) {
    errors.push(
      '❌ Les Proxies dynamiques pour adminDb et adminAuth sont absents de firebase-admin.ts.'
    )
  }
  console.log('✅ Module firebase-admin.ts conforme (Proxies dynamiques actifs)')
} catch (e) {
  errors.push(`❌ Impossible de vérifier firebase-admin.ts : ${e.message}`)
}

// 3. Vérifier qu'aucun UID ou email de test n'est injecté en dur dans firestore.rules
const forbiddenPatterns = [
  { regex: /s1Jp6S7JRfcmp6ZCeuOle9WOlDj2/, label: 'UID Senior Manager test (s1Jp...)' },
  { regex: /8oL20QAFAVhZD6PBDiKjkTf56Bi2/, label: 'UID Team Manager test (8oL2...)' },
  { regex: /kYp9ihtDKLUFgFesHRfRl6qvoen2/, label: 'UID Member test (kYp9...)' },
  { regex: /mbaye_ivan@outlook\.fr/i, label: 'Email persona test (mbaye_ivan@...)' },
  { regex: /kevinivan230589@gmail\.com/i, label: 'Email persona test (kevinivan230589@...)' }
]

try {
  const rules = fs.readFileSync(
    path.resolve(__dirname, '../firestore/rules/firestore.rules'),
    'utf8'
  )
  for (const pat of forbiddenPatterns) {
    if (pat.regex.test(rules)) {
      errors.push(
        `❌ RÈGLE DE SÉCURITÉ VIOLÉE : Motif ad-hoc "${pat.label}" trouvé en dur dans firestore.rules !`
      )
    }
  }
  console.log('✅ firestore.rules conforme (aucun hardcoding ad-hoc de test)')
} catch (e) {
  errors.push(`❌ Impossible de lire firestore.rules : ${e.message}`)
}

// 4. Scanner récursivement tout apps/web/src contre les UIDs / emails de test en dur
try {
  const srcDir = path.resolve(__dirname, '../apps/web/src')
  const files = walkSync(srcDir)
  let foundViolations = 0

  for (const file of files) {
    // Exclure les fichiers de typage ou mocks explicites s'il y en a
    const content = fs.readFileSync(file, 'utf8')
    for (const pat of forbiddenPatterns) {
      if (pat.regex.test(content)) {
        const relPath = path.relative(path.resolve(__dirname, '..'), file)
        errors.push(
          `❌ HARDCODING INTERDIT : Motif de test "${pat.label}" trouvé dans ${relPath}`
        )
        foundViolations++
      }
    }
  }

  if (foundViolations === 0) {
    console.log(`✅ Code source apps/web/src (${files.length} fichiers vérifiés sans motif de test en dur)`)
  }
} catch (e) {
  errors.push(`❌ Erreur lors du scan de apps/web/src : ${e.message}`)
}

// 5. Vérifier qu'aucun fichier dans apps/web/src n'importe getFirestore/getAuth directement de firebase-admin
try {
  const srcDir = path.resolve(__dirname, '../apps/web/src')
  const files = walkSync(srcDir)
  let illegalImports = 0

  for (const file of files) {
    if (file.endsWith('firebase-admin.ts')) continue
    // Les tests emulator instancient leur propre app Admin SDK ciblant l'émulateur —
    // ils sont exemptés du check d'import statique (code applicatif uniquement).
    if (file.includes(`${path.sep}emulator${path.sep}`)) continue
    const content = fs.readFileSync(file, 'utf8')
    if (
      content.includes("from 'firebase-admin/firestore'") &&
      (content.includes('getFirestore') || content.includes('default as admin'))
    ) {
      const relPath = path.relative(path.resolve(__dirname, '..'), file)
      errors.push(
        `❌ IMPORT INTERDIT : getFirestore importé statiquement depuis firebase-admin dans ${relPath}. Utiliser adminDb depuis @/lib/firebase-admin.`
      )
      illegalImports++
    }
    if (
      content.includes("from 'firebase-admin/auth'") &&
      (content.includes('getAuth') || content.includes('default as admin'))
    ) {
      const relPath = path.relative(path.resolve(__dirname, '..'), file)
      errors.push(
        `❌ IMPORT INTERDIT : getAuth importé statiquement depuis firebase-admin dans ${relPath}. Utiliser adminAuth depuis @/lib/firebase-admin.`
      )
      illegalImports++
    }
  }

  if (illegalImports === 0) {
    console.log('✅ Aucun import statique illégal de getFirestore/getAuth dans apps/web/src')
  }
} catch (e) {
  errors.push(`❌ Erreur lors du contrôle des imports firebase-admin : ${e.message}`)
}

// 6. Vérifier l'isolation du connecteur Supabase (PostgREST natif sans dépendance ESM tierce)
try {
  const supabaseConnector = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/lib/supabase-companies.ts'),
    'utf8'
  )
  if (supabaseConnector.includes('@supabase/supabase-js')) {
    errors.push(
      '❌ Dépendance interdite : @supabase/supabase-js trouvé dans supabase-companies.ts. Utiliser PostgREST natif (fetch) pour prévenir les conflits de packaging ESM sur Vercel.'
    )
  } else {
    console.log('✅ Connecteur Supabase conforme (PostgREST natif sans dépendance externe)')
  }
} catch (e) {
  errors.push(`❌ Impossible de vérifier supabase-companies.ts : ${e.message}`)
}

// 7. Vérifier l'invariant du pipeline consolidé Senior Manager :
//    le service pipeline-org NE DOIT PAS filtrer les managers par segment.
//    Ce filtre était la cause racine du bug "disparition des données TM après changement de segment".
//    Toute réintroduction de cette logique casse la visibilité consolidée du SM.
try {
  const pipelineOrgService = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/server/services/pipeline-org.service.ts'),
    'utf8'
  )
  // Détecter le pattern de filtre segment sur les managers (la régression connue)
  const segmentManagerFilterPattern =
    /filteredManagersDocs\s*=\s*callerSegment\s*\?/
  if (segmentManagerFilterPattern.test(pipelineOrgService)) {
    errors.push(
      '❌ RÉGRESSION DÉTECTÉE : pipeline-org.service.ts filtre les managers par callerSegment. ' +
      'Ce pattern masque les TMs du pipeline consolidé du SM après un changement de segment. ' +
      'Le SM doit voir TOUS les managers de son orgCode sans filtre segment.'
    )
  } else {
    console.log('✅ pipeline-org.service.ts conforme (pas de filtre segment sur les managers)')
  }

  // Détecter le filtre segment sur les items pipeline (même régression côté items)
  const segmentItemFilterPattern =
    /callerSegment\s*&&\s*data\.segment\s*&&\s*data\.segment\s*!==\s*callerSegment/
  if (segmentItemFilterPattern.test(pipelineOrgService)) {
    errors.push(
      '❌ RÉGRESSION DÉTECTÉE : pipeline-org.service.ts filtre les items pipeline par callerSegment. ' +
      'Le segment d\'un item reflète celui du TM créateur, pas celui du SM appelant. ' +
      'Ce filtre exclut à tort les items des TMs avec un segment différent.'
    )
  } else {
    console.log('✅ pipeline-org.service.ts conforme (pas de filtre segment sur les items)')
  }
} catch (e) {
  errors.push(`❌ Impossible de vérifier pipeline-org.service.ts : ${e.message}`)
}

// 8. Vérifier les règles canoniques de calcul de pipeline et de consolidation du segment
try {
  // A. Présence du module canonique pipeline-metrics.ts
  const metricsModulePath = path.resolve(__dirname, '../apps/web/src/lib/pipeline-metrics.ts')
  if (!fs.existsSync(metricsModulePath)) {
    errors.push("❌ Module canonique manquant : apps/web/src/lib/pipeline-metrics.ts est introuvable.")
  } else {
    const metricsCode = fs.readFileSync(metricsModulePath, 'utf8')
    const requiredExports = [
      'normalizePipelineStatus',
      'calculatePipelineStats',
      'calculateAttainmentRate',
      'calculateRoRate',
      'aggregateOrgSegmentTargets'
    ]
    for (const exp of requiredExports) {
      if (!metricsCode.includes(`export function ${exp}`)) {
        errors.push(`❌ RÈGLE DE CALCUL BALISÉE : La fonction canonique "${exp}" est absente de pipeline-metrics.ts.`)
      }
    }
    console.log('✅ Module canonique pipeline-metrics.ts conforme (toutes les règles formelles sont exportées)')
  }

  // B. Vérifier que api/reporting/org/route.ts consolide les targets sur teamManagerUids (exclut le Senior Manager)
  const reportingOrgRoute = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/app/api/reporting/org/route.ts'),
    'utf8'
  )
  if (reportingOrgRoute.includes('for (let i = 0; i < managerUids.length; i += 30)')) {
    errors.push(
      '❌ RÉGRESSION DÉTECTÉE DANS api/reporting/org/route.ts : Les cibles (targets) sont requêtées sur "managerUids" (incluant le Senior Manager). ' +
      'Les objectifs consolidés du segment doivent OBLIGATOIREMENT être requêtés sur "teamManagerUids" (exclusion stricte du SM).'
    )
  } else {
    console.log('✅ api/reporting/org/route.ts conforme (consolidation exclusive des Team Managers opérationnels)')
  }

  // C. Vérifier que TeamManagerPerformanceCard affiche bien activeCount dans Portefeuille Actif
  const perfCardCode = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/features/pipeline/components/TeamManagerPerformanceCard.tsx'),
    'utf8'
  )
  if (!perfCardCode.includes('stats.activeCount')) {
    errors.push(
      '❌ RÉGRESSION DÉTECTÉE DANS TeamManagerPerformanceCard.tsx : La carte Portefeuille Actif doit afficher "stats.activeCount" (prospection + négociation), non le totalCount incluant les conclues.'
    )
  } else {
    console.log('✅ TeamManagerPerformanceCard.tsx conforme (Portefeuille Actif affiche activeCount)')
  }

  // D. Vérifier la désignation explicite "Superviseurs" (ex-Team Managers) sur la vue Coordinateur (Senior Manager)
  const frLocale = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/locales/fr.ts'),
    'utf8'
  )
  const hasSupervisorsKpi = frLocale.includes("kpiManagers: 'Superviseurs'") || frLocale.includes("kpiManagers: 'Team Managers'")
  const hasSupervisorsTooltip = frLocale.includes("topPerformersTooltip: 'Superviseurs") || frLocale.includes("topPerformersTooltip: 'Team Managers")
  if (!hasSupervisorsKpi || !hasSupervisorsTooltip) {
    errors.push(
      "❌ RÈGLE MÉTIER VIOLÉE : Sur la vue du Coordinateur (Senior Manager), les managers managés doivent être explicitement désignés comme 'Superviseurs' (kpiManagers et tooltips)."
    )
  } else {
    console.log('✅ Locales conformes (désignation explicite "Superviseurs" sur la vue Coordinateur)')
  }

  // E. Vérifier l'opacité 100% des popovers (prévention de la superposition de caractères)
  const headerCode = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/components/layout/AppHeader.tsx'),
    'utf8'
  )
  if (headerCode.includes('bg-popover/95') || headerCode.includes('backdrop-blur-md shadow-elevation-3')) {
    errors.push(
      "❌ RÉGRESSION UI DÉTECTÉE DANS AppHeader.tsx : Le menu déroulant de profil ne doit jamais être semi-transparent (bg-popover/95 backdrop-blur). Il doit avoir un fond opaque solide (var(--card))."
    )
  } else {
    console.log('✅ AppHeader.tsx conforme (menu profil opaque sans translucidité parasite)')
  }

  // F. Vérifier l'internationalisation automatique des périodes et métriques (i18n)
  const dashboardCode = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/app/(protected)/dashboard/page.tsx'),
    'utf8'
  )
  if (dashboardCode.includes("Mois actif : {data?.monthlyCycle") || dashboardCode.includes("labelFr || 'En cours'")) {
    errors.push(
      "❌ INTERNATIONALISATION VIOLÉE DANS dashboard/page.tsx : Le libellé du mois ou de cycle est codé en dur en français. Utiliser getMonthPeriodLabel(...) et t('dashboard.activeMonth')."
    )
  } else if (!dashboardCode.includes("getMonthPeriodLabel")) {
    errors.push(
      "❌ RÈGLE D'INTERNATIONALISATION : dashboard/page.tsx doit utiliser getMonthPeriodLabel pour adapter le mois à la langue active."
    )
  } else {
    console.log('✅ dashboard/page.tsx conforme (internationalisation dynamique du cycle mensuel et des métriques)')
  }

  // G. Vérifier le respect de la charte officielle de marque (ScIcon) dans la sidebar mobile
  const sidebarCode = fs.readFileSync(
    path.resolve(__dirname, '../apps/web/src/components/layout/AppSidebar.tsx'),
    'utf8'
  )
  if (!sidebarCode.includes("<ScIcon") || !sidebarCode.includes("import { ScIcon }")) {
    errors.push(
      "❌ CHARTE OFFICIELLE VIOLÉE DANS AppSidebar.tsx : Le logo officiel ScIcon doit être utilisé pour l'en-tête du menu latéral mobile."
    )
  } else {
    console.log('✅ AppSidebar.tsx conforme (logo officiel ScIcon balisé)')
  }

  // H. Vérifier la conformité de la route de révocation des Team Managers (Section 12 AGENTS.md)
  const revokeRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/team/managers/revoke/route.ts')
  if (!fs.existsSync(revokeRoutePath)) {
    errors.push("❌ ROUTE MANQUANTE : /api/team/managers/revoke/route.ts doit exister.")
  } else {
    const revokeCode = fs.readFileSync(revokeRoutePath, 'utf8')
    if (!revokeCode.includes("orgRole !== 'senior_manager'")) {
      errors.push("❌ SÉCURITÉ VIOLÉE DANS managers/revoke : L'accès doit être réservé au Senior Manager.")
    }
    if (!revokeCode.includes("targetManagerUid === callerUid")) {
      errors.push("❌ SÉCURITÉ VIOLÉE DANS managers/revoke : L'auto-révocation du Senior Manager doit être formellement interdite.")
    }
    if (!revokeCode.includes("reassignPrivateProspectsForRevokedManager")) {
      errors.push("❌ INTÉGRITÉ VIOLÉE DANS managers/revoke : Les prospects Supabase doivent être réassignés au successeur.")
    }
    console.log('✅ Route /api/team/managers/revoke conforme (défense en profondeur et passation obligatoire)')
  }

  // I. Vérifier la conformité de la route de transfert individuel de commercial (Section 12 AGENTS.md)
  const transferMemberRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/team/members/transfer/route.ts')
  if (!fs.existsSync(transferMemberRoutePath)) {
    errors.push("❌ ROUTE MANQUANTE : /api/team/members/transfer/route.ts doit exister.")
  } else {
    const transferCode = fs.readFileSync(transferMemberRoutePath, 'utf8')
    if (!transferCode.includes("orgRole !== 'senior_manager'")) {
      errors.push("❌ SÉCURITÉ VIOLÉE DANS members/transfer : L'accès doit être réservé au Senior Manager.")
    }
    if (!transferCode.includes("targetData.orgRole === 'senior_manager'")) {
      errors.push("❌ RÈGLE MÉTIER VIOLÉE DANS members/transfer : Le transfert vers un Senior Manager doit être formellement interdit (le SM ne gère pas de commerciaux).")
    }
    const orgManagersSectionPath = path.resolve(__dirname, '../apps/web/src/features/team/components/OrgManagersSection.tsx')
    if (fs.existsSync(orgManagersSectionPath)) {
      const omsCode = fs.readFileSync(orgManagersSectionPath, 'utf8')
      if (omsCode.includes("availableManagers={managers.filter((m) => m.uid !== transferringRep?.manager.uid)}")) {
        errors.push("❌ SÉLECTION VIOLÉE DANS OrgManagersSection : TransferMemberModal ne doit pas recevoir tous les managers, mais uniquement les Team Managers.")
      }
    }
    console.log('✅ Route /api/team/members/transfer conforme (contrôle Senior Manager, exclusion SM cible et transfert atomique)')
  }

  // J. Vérifier la conformité de la route de promotion de commercial en Team Manager (Section 12 AGENTS.md)
  const promoteMemberRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/team/members/promote/route.ts')
  if (!fs.existsSync(promoteMemberRoutePath)) {
    errors.push("❌ ROUTE MANQUANTE : /api/team/members/promote/route.ts doit exister.")
  } else {
    const promoteCode = fs.readFileSync(promoteMemberRoutePath, 'utf8')
    if (!promoteCode.includes("orgRole !== 'senior_manager'")) {
      errors.push("❌ SÉCURITÉ VIOLÉE DANS members/promote : La promotion doit être réservée au Senior Manager.")
    }
    if (!promoteCode.includes("orgRole: 'team_manager'")) {
      errors.push("❌ RÔLE VIOLÉ DANS members/promote : Le commercial doit être promu au rôle team_manager.")
    }
    if (promoteCode.includes("collection('clients')")) {
      errors.push("❌ INTÉGRITÉ COMMERCIALE VIOLÉE : /api/team/members/promote ne doit JAMAIS toucher la collection 'clients'.")
    }
    console.log('✅ Route /api/team/members/promote conforme (contrôle Senior Manager, passage team_manager et isolation clients)')
  }

  // J. Vérifier la gouvernance de révocation des Senior Managers (Section 12 AGENTS.md)
  if (fs.existsSync(revokeRoutePath)) {
    const revokeCode = fs.readFileSync(revokeRoutePath, 'utf8')
    if (!revokeCode.includes("targetData.orgRole === 'senior_manager'")) {
      errors.push("❌ GOUVERNANCE VIOLÉE : La révocation directe d'un Senior Manager doit être interdite dans /api/team/managers/revoke.")
    } else {
      console.log('✅ Révocation directe de Senior Manager formellement verrouillée dans /api/team/managers/revoke')
    }
  }

  const smRevokeRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/support/sm-revocation/route.ts')
  if (!fs.existsSync(smRevokeRoutePath)) {
    errors.push("❌ ROUTE MANQUANTE : /api/support/sm-revocation/route.ts doit exister pour l'arbitrage Support.")
  } else {
    const smRevokeCode = fs.readFileSync(smRevokeRoutePath, 'utf8')
    if (!smRevokeCode.includes("targetSmUid === callerUid")) {
      errors.push("❌ SÉCURITÉ VIOLÉE DANS support/sm-revocation : L'auto-demande de révocation doit être interdite.")
    }
    if (!smRevokeCode.includes("support_threads")) {
      errors.push("❌ INTÉGRITÉ VIOLÉE DANS support/sm-revocation : Un ticket dans support_threads doit être créé.")
    }
    console.log('✅ Route /api/support/sm-revocation conforme (arbitrage Support et ticket de gouvernance)')
  }

  // 10. Vérifier la configuration des CRONs de production dans vercel.json
  const vercelJsonPath = path.resolve(__dirname, '../vercel.json')
  if (!fs.existsSync(vercelJsonPath)) {
    errors.push('❌ CONFIGURATION MANQUANTE : vercel.json doit exister à la racine.')
  } else {
    const vercelConfig = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'))
    const crons = vercelConfig.crons || []
    const paths = crons.map((c) => c.path)
    if (!paths.includes('/api/cron/check-subscriptions')) {
      errors.push('❌ CRON MANQUANT : /api/cron/check-subscriptions doit être configuré dans vercel.json.')
    }
    if (!paths.includes('/api/cron/archive-pipeline-clients')) {
      errors.push('❌ CRON MANQUANT : /api/cron/archive-pipeline-clients doit être configuré dans vercel.json.')
    }
    console.log('✅ vercel.json conforme (tous les crons d\'arrière-plan sont planifiés)')
  }

  // 11. Vérifier le verrouillage de CRON_SECRET sur archive-pipeline-clients
  const archiveCronPath = path.resolve(__dirname, '../apps/web/src/app/api/cron/archive-pipeline-clients/route.ts')
  if (fs.existsSync(archiveCronPath)) {
    const archiveCronCode = fs.readFileSync(archiveCronPath, 'utf8')
    if (!archiveCronCode.includes('!cronSecret') || !archiveCronCode.includes('503')) {
      errors.push('❌ SÉCURITÉ CRON VIOLÉE : /api/cron/archive-pipeline-clients doit exiger CRON_SECRET et renvoyer 503 en cas d\'absence.')
    } else if (archiveCronCode.includes("searchParams.get('key')")) {
      errors.push('❌ SÉCURITÉ CRON VIOLÉE : /api/cron/archive-pipeline-clients ne doit JAMAIS accepter le secret dans l\'URL (?key=).')
    } else {
      console.log('✅ Route /api/cron/archive-pipeline-clients conforme (sécurisée par CRON_SECRET obligatoire via en-têtes uniquement)')
    }
  }

  // 12. Vérifier la protection anti-perte de données et transaction atomique pour l'archivage
  const archiveServicePath = path.resolve(__dirname, '../apps/web/src/server/services/monthly-cycle-archive.service.ts')
  const clientsSyncPath = path.resolve(__dirname, '../apps/web/src/lib/clients-sync.ts')
  if (fs.existsSync(archiveServicePath) && fs.existsSync(clientsSyncPath)) {
    const archiveServiceCode = fs.readFileSync(archiveServicePath, 'utf8')
    const clientsSyncCode = fs.readFileSync(clientsSyncPath, 'utf8')

    if (!archiveServiceCode.includes('archivePipelineDealAtomically')) {
      errors.push('❌ PROTECTION DONNÉES VIOLÉE : monthly-cycle-archive.service.ts doit utiliser archivePipelineDealAtomically pour garantir une transaction atomique.')
    } else if (archiveServiceCode.includes('doc.ref.delete()')) {
      errors.push('❌ SÉCURITÉ DONNÉES VIOLÉE : monthly-cycle-archive.service.ts ne doit JAMAIS appeler doc.ref.delete() hors transaction atomique.')
    } else if (!clientsSyncCode.includes('runTransaction') || !clientsSyncCode.includes('transaction.delete')) {
      errors.push('❌ INTÉGRITÉ TRANSACTIONNELLE VIOLÉE : clients-sync.ts doit effectuer la suppression pipeline dans un commit atomique runTransaction.')
    } else {
      console.log('✅ monthly-cycle-archive.service.ts et clients-sync.ts conformes (archivage transactionnel atomique anti-perte de données)')
    }
  }

  // 13. Balisage et Interdiction absolue de fuite d'UID dans l'interface utilisateur (Noms TM / Commerciaux)
  const managerProspectsListPath = path.resolve(
    __dirname,
    '../apps/web/src/features/imports/components/ManagerProspectsList.tsx'
  )
  const importsRoutePath = path.resolve(
    __dirname,
    '../apps/web/src/app/api/imports/route.ts'
  )

  if (fs.existsSync(managerProspectsListPath) && fs.existsSync(importsRoutePath)) {
    const mplCode = fs.readFileSync(managerProspectsListPath, 'utf8')
    const importsRouteCode = fs.readFileSync(importsRoutePath, 'utf8')

    // Contrôle 1 : ManagerProspectsList ne doit JAMAIS faire de fallback direct sur 'uid'
    if (mplCode.includes('return tm?.name ?? tm?.email ?? uid') || mplCode.includes('return m?.name ?? m?.email ?? uid')) {
      errors.push(
        "❌ RÉGRESSION UI CRITIQUE : ManagerProspectsList.tsx retourne directement un UID brut au lieu d'un libellé humain qualifié."
      )
    }

    if (mplCode.includes('|| selectedTargetTmUid') || mplCode.includes('|| targetTmUid')) {
      errors.push(
        "❌ RÉGRESSION UI CRITIQUE : ManagerProspectsList.tsx utilise un UID brut en fallback pour le nom de TM cible."
      )
    }

    // Contrôle 2 : La route /api/imports doit obligatoirement inclure la résolution par lot des noms d'utilisateurs
    if (!importsRouteCode.includes('userNamesMap') || !importsRouteCode.includes('userIdsToResolve')) {
      errors.push(
        "❌ INTÉGRITÉ DONNÉES VIOLÉE : /api/imports/route.ts doit résoudre par lot les noms d'utilisateurs (userNamesMap) pour garantir transferredToManagerName."
      )
    }

    console.log("✅ Règle anti-fuite d'UID conforme (résolution automatique serveur + garde-fous UI hermétiques)")
  }

  // 14. Balisage strict des Rôles & Confinement de l'Agent Support
  const transferRoutePath = path.resolve(
    __dirname,
    '../apps/web/src/app/api/imports/transfer/route.ts'
  )
  const supabaseProspectsPath = path.resolve(
    __dirname,
    '../apps/web/src/lib/supabase-private-prospects.ts'
  )

  if (fs.existsSync(transferRoutePath) && fs.existsSync(importsRoutePath) && fs.existsSync(supabaseProspectsPath)) {
    const transferCode = fs.readFileSync(transferRoutePath, 'utf8')
    const importsCode = fs.readFileSync(importsRoutePath, 'utf8')
    const supabaseCode = fs.readFileSync(supabaseProspectsPath, 'utf8')

    // Contrôle A : Interdiction formelle de transférer des prospects à un support_agent
    if (!transferCode.includes("targetData.role === 'support_agent'") || !transferCode.includes("targetData.role !== 'manager'")) {
      errors.push(
        "❌ RÈGLE DE RÔLE VIOLÉE : /api/imports/transfer/route.ts doit formellement interdire le transfert de prospects à un Agent Support."
      )
    }

    // Contrôle B : getPrivateProspects et GET /api/imports doivent isoler strictement la portée du Senior Manager (seniorUid)
    if (!supabaseCode.includes('seniorUid') || !importsCode.includes('seniorUid')) {
      errors.push(
        "❌ CONFINEMENT DES RÔLES VIOLÉ : Supabase private_prospects et GET /api/imports doivent filtrer strictement via seniorUid pour exclure les prospects des agents support."
      )
    }

    // Contrôle C : GET /api/imports doit filtrer scopedProspects pour exclure les imports non délégués au SM
    if (!importsCode.includes('scopedProspects')) {
      errors.push(
        "❌ ISOLATION DES FLUX VIOLÉE : GET /api/imports/route.ts doit filtrer scopedProspects pour empêcher les imports privés d'apparaître dans la file SM."
      )
    }

    console.log("✅ Confinement des Rôles conforme (Agent Support exclu des délégations et isolation stricte du Senior Manager)")
  }

  // 15. Transfert individuel de commercial : Portefeuille Actif Uniquement & Maintien des Affaires Conclues
  const memberTransferRoutePath = path.resolve(
    __dirname,
    '../apps/web/src/app/api/team/members/transfer/route.ts'
  )
  if (fs.existsSync(memberTransferRoutePath)) {
    const mtCode = fs.readFileSync(memberTransferRoutePath, 'utf8')

    // Contrôle A : Doit filtrer sur les statuts actifs (prospection, negociation)
    if (!mtCode.includes('ACTIVE_PIPELINE_STATUSES') || !mtCode.includes('prospection') || !mtCode.includes('negociation')) {
      errors.push(
        "❌ RÈGLE MÉTIER VIOLÉE DANS team/members/transfer : Le transfert de commercial doit définir et utiliser ACTIVE_PIPELINE_STATUSES (prospection, negociation)."
      )
    }

    // Contrôle B : Ne doit JAMAIS transférer ou altérer la collection 'clients'
    if (mtCode.includes("collection('clients')") || mtCode.includes('clientsSnap')) {
      errors.push(
        "❌ INTÉGRITÉ COMMERCIALE VIOLÉE : /api/team/members/transfer/route.ts ne doit JAMAIS interroger ni modifier la collection 'clients'. Les affaires conclues doivent rester à l'ancien TM."
      )
    }

    // Contrôle C : Vérification explicite de l'exclusion des conclues
    if (!mtCode.includes("ACTIVE_PIPELINE_STATUSES.includes(data.status)") && !mtCode.includes("ACTIVE_PIPELINE_STATUSES.includes(pData?.status)")) {
      errors.push(
        "❌ FILTRE ACTIF VIOLÉ : /api/team/members/transfer/route.ts doit vérifier ACTIVE_PIPELINE_STATUSES pour chaque fiche de pipeline transférée."
      )
    }

    console.log("✅ Règle de transfert de commercial conforme (Portefeuille actif uniquement, affaires conclues préservées chez l'ancien TM)")
  }

  // 16. Égalité Opérationnelle des Senior Managers & Gouvernance par Segment
  const agentsMdPath = path.resolve(__dirname, '../AGENTS.md')
  if (fs.existsSync(agentsMdPath) && fs.existsSync(memberTransferRoutePath) && fs.existsSync(revokeRoutePath)) {
    const agentsMdContent = fs.readFileSync(agentsMdPath, 'utf8')
    const transferCode = fs.readFileSync(memberTransferRoutePath, 'utf8')
    const revokeCode = fs.readFileSync(revokeRoutePath, 'utf8')

    // Contrôle A : Interdiction formelle du terme trompeur 'titulaire de l'organisation'
    if (agentsMdContent.includes("titulaire de l'organisation") || transferCode.includes("titulaire de l'organisation") || revokeCode.includes("titulaire de l'organisation")) {
      errors.push(
        "❌ MODÈLE DE GOUVERNANCE VIOLÉ : L'expression 'titulaire de l'organisation' est formellement proscrite. Aucun SM n'est titulaire/propriétaire. Tous les SM ont les mêmes prérogatives opérationnelles sur leur segment respectif."
      )
    }

    // Contrôle B : Vérification du cloisonnement de segment (callerSegment)
    if (!transferCode.includes('callerSegment') || !revokeCode.includes('callerSegment')) {
      errors.push(
        "❌ ISOLATION DES SEGMENTS VIOLÉE : /api/team/members/transfer et /api/team/managers/revoke doivent vérifier callerSegment pour confiner les actions au segment respectif du Senior Manager."
      )
    }

    console.log("✅ Gouvernance Senior Managers conforme (égalité opérationnelle de tous les SM et arbitrage par segment respectif)")
  }

  // 17. Unicité des Prospects & Résolution Dynamique de Segment (Anti-Collision Multi-TM)
  const pipelineAddRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/pipeline/add/route.ts')
  const importsTransferRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/imports/transfer/route.ts')
  const conflictModalPath = path.resolve(__dirname, '../apps/web/src/features/search/components/ProspectConflictModal.tsx')

  if (fs.existsSync(pipelineAddRoutePath) && fs.existsSync(importsTransferRoutePath) && fs.existsSync(conflictModalPath)) {
    const pipelineAddCode = fs.readFileSync(pipelineAddRoutePath, 'utf8')
    const transferCode = fs.readFileSync(importsTransferRoutePath, 'utf8')
    const conflictModalCode = fs.readFileSync(conflictModalPath, 'utf8')

    // Contrôle A : Résolution dynamique de segment dans /api/pipeline/add
    if (!pipelineAddCode.includes('managerSegmentCache') || !pipelineAddCode.includes('isDifferentSegment')) {
      errors.push(
        "❌ RÈGLE ANTI-COLLISION VIOLÉE : /api/pipeline/add/route.ts doit inclure managerSegmentCache et isDifferentSegment pour garantir la détection de conflit même si segment est non renseigné sur le document."
      )
    }

    // Contrôle B : Propagation de segment lors du transfert Senior Manager
    if (!transferCode.includes('targetSegment') || !transferCode.includes('segment: targetSegment')) {
      errors.push(
        "❌ PROPAGATION DE SEGMENT VIOLÉE : /api/imports/transfer/route.ts doit écrire le segment du destinataire cible sur les prospects transférés."
      )
    }

    // Contrôle C : Contextualisation de la modale de conflit (titre et avertissement du segment)
    if (!conflictModalCode.includes('conflictModalSegmentTitle') || !conflictModalCode.includes('conflictPeerWarningDesc')) {
      errors.push(
        "❌ CONTEXTUALISATION UI VIOLÉE : ProspectConflictModal.tsx doit utiliser conflictModalSegmentTitle et conflictPeerWarningDesc pour distinguer le vivier de l'utilisateur de celui d'un pair."
      )
    }

    console.log("✅ Règle d'unicité des prospects et anti-collision multi-TM conforme (résolution dynamique + propagation + contextualisation UI)")
  }

  // 18. Zéro Hardcoding & Architecture Context-Driven (Dynamisme Intégral)
  const reportingOrgRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/reporting/org/route.ts')
  const pipelineOrgServicePath = path.resolve(__dirname, '../apps/web/src/server/services/pipeline-org.service.ts')
  const teamTargetsRoutePath = path.resolve(__dirname, '../apps/web/src/app/api/team/targets/route.ts')
  const perfCardPath = path.resolve(__dirname, '../apps/web/src/features/pipeline/components/TeamManagerPerformanceCard.tsx')

  if (
    fs.existsSync(reportingOrgRoutePath) &&
    fs.existsSync(pipelineOrgServicePath) &&
    fs.existsSync(teamTargetsRoutePath) &&
    fs.existsSync(perfCardPath)
  ) {
    const reportingOrgCode = fs.readFileSync(reportingOrgRoutePath, 'utf8')
    const pipelineOrgServiceCode = fs.readFileSync(pipelineOrgServicePath, 'utf8')
    const teamTargetsCode = fs.readFileSync(teamTargetsRoutePath, 'utf8')
    const perfCardCode = fs.readFileSync(perfCardPath, 'utf8')

    // Contrôle A : Prise en compte dynamique du paramètre period dans reporting/org
    if (!reportingOrgCode.includes("searchParams.get('period')") || !reportingOrgCode.includes('activeMonthPeriod')) {
      errors.push(
        "❌ DYNAMISME TEMPOREL VIOLÉ : /api/reporting/org/route.ts doit accepter le paramètre dynamique 'period' et utiliser activeMonthPeriod."
      )
    }

    // Contrôle B : ConcludedAt sérialisé et periodBounds dans pipeline-org.service.ts
    if (!pipelineOrgServiceCode.includes('concludedAt:') || !pipelineOrgServiceCode.includes('isConcludedInPeriod')) {
      errors.push(
        "❌ SÉRIALISATION TEMPORELLE VIOLÉE : pipeline-org.service.ts doit sérialiser concludedAt en ISO string et filtrer via isConcludedInPeriod."
      )
    }

    // Contrôle C : Préservation des objectifs historiques dans team/targets
    if (!teamTargetsCode.includes("searchParams.get('period')") || !teamTargetsCode.includes('reqPeriod')) {
      errors.push(
        "❌ BILANS HISTORIQUES VIOLÉS : /api/team/targets/route.ts doit accepter 'period' et préserver les cibles historiques sans les réinitialiser à 0."
      )
    }

    // Contrôle D : Parsing robuste universel des dates dans TeamManagerPerformanceCard
    if (!perfCardCode.includes('safeParseDate')) {
      errors.push(
        "❌ PARSING DE DATES NON FIABLE : TeamManagerPerformanceCard.tsx doit utiliser safeParseDate pour prendre en charge tous les formats de date (ISO, Timestamp Firestore, Date)."
      )
    }

    console.log("✅ Règle Zéro Hardcoding & Architecture Context-Driven conforme (période dynamique, devises org, parsing universel)")
  }
} catch (e) {
  errors.push(`❌ Erreur lors du contrôle des règles de calcul de pipeline : ${e.message}`)
}


// --- Contrôle 17 : Règle Inviolable de Blocage Pré-Modification (Charte Graphique & Intégrité) ---
try {
  const projectRoot = path.resolve(__dirname, '..')
  const agentsMdPath = path.resolve(projectRoot, 'AGENTS.md')
  const charteMdPath = path.resolve(projectRoot, 'docs/CHARTE_GRAPHIQUE.md')
  const skillMdPath = path.resolve(projectRoot, '.agents/skills/pre-modification-check/SKILL.md')

  if (!fs.existsSync(agentsMdPath)) {
    errors.push("❌ RÈGLE DE BLOCAGE VIOLÉE : Le fichier AGENTS.md est introuvable à la racine du projet.")
  } else {
    const agentsContent = fs.readFileSync(agentsMdPath, 'utf8')
    if (!agentsContent.includes('## 17. Règle Inviolable — Consultation Préalable Obligatoire')) {
      errors.push("❌ RÈGLE DE BLOCAGE VIOLÉE : AGENTS.md doit comporter la Section 17 imposant la consultation préalable obligatoire de la charte et des règles d'intégrité.")
    }
  }

  if (!fs.existsSync(charteMdPath)) {
    errors.push("❌ RÉFÉRENCE CHARTE MANQUANTE : docs/CHARTE_GRAPHIQUE.md doit exister pour servir de référence officielle immutable.")
  }

  if (!fs.existsSync(skillMdPath)) {
    errors.push("❌ SKILL DE BLOCAGE MANQUANT : .agents/skills/pre-modification-check/SKILL.md doit être présent pour outiller et bloquer l'agent avant toute modification.")
  }

  if (errors.length === 0 || !errors.some(e => e.includes('RÈGLE DE BLOCAGE'))) {
    console.log("✅ Règle de Blocage Pré-Modification conforme (AGENTS.md R17, docs/CHARTE_GRAPHIQUE.md et skill pre-modification-check validés)")
  }
} catch (e) {
  errors.push("Erreur lors du contrôle de blocage pré-modification : " + e.message)
}

// 18. Garde-fou structurel global : scan complet de apps/web/src (zéro fallback UID, zéro mois UTC, zéro translucidité UI, CSP prod sans unsafe-eval)
try {
  const projectRoot = path.resolve(__dirname, '..')
  const allSrcFiles = walkSync(path.resolve(projectRoot, 'apps/web/src')).filter(
    (f) => !f.includes(`${path.sep}__tests__${path.sep}`) && !f.includes(`${path.sep}emulator${path.sep}`)
  )

  for (const file of allSrcFiles) {
    const rel = path.relative(projectRoot, file)
    const content = fs.readFileSync(file, 'utf8')

    if (/name\s*:[^\n]*\|\|\s*(?:d|doc)\.id\s*(?:,|$)/m.test(content)) {
      errors.push(`❌ RÈGLE 13 VIOLÉE : Fallback d'UID brut ("|| d.id / doc.id") détecté sur un champ name dans ${rel}.`)
    }

    if (!file.endsWith('monthly-cycle.ts') && content.includes('new Date().toISOString().slice(0, 7)')) {
      errors.push(`❌ RÈGLE 16 VIOLÉE : Calcul mensuel UTC ("new Date().toISOString().slice(0, 7)") détecté dans ${rel}. Utiliser getOrgMonthPeriod().`)
    }
  }

  const opaqueUiFiles = [
    'apps/web/src/components/feedback/Toast.tsx',
    'apps/web/src/components/ui/Button.tsx',
    'apps/web/src/components/ui/index.tsx',
    'apps/web/src/components/ui/ModalShell.tsx',
    'apps/web/src/components/layout/MobileNav.tsx'
  ]
  for (const rel of opaqueUiFiles) {
    const content = fs.readFileSync(path.resolve(projectRoot, rel), 'utf8')
    if (/bg-(card|popover|background)\/\d+/.test(content) || content.includes('backdrop-blur')) {
      errors.push(`❌ RÈGLE 8 VIOLÉE : Opacité partielle ou backdrop-blur détecté dans ${rel}.`)
    }
  }

  const nextConfigContent = fs.readFileSync(path.resolve(projectRoot, 'apps/web/next.config.ts'), 'utf8')
  if (/script-src[^`]*'unsafe-eval'/.test(nextConfigContent)) {
    errors.push("❌ SÉCURITÉ CSP : 'unsafe-eval' ne doit jamais être inclus sans condition NODE_ENV dans script-src de apps/web/next.config.ts.")
  }

  if (!errors.some((e) => e.includes('RÈGLE 13') || e.includes('RÈGLE 16') || e.includes('RÈGLE 8') || e.includes('SÉCURITÉ CSP'))) {
    console.log(`✅ Garde-fous structurels globaux conformes (${allSrcFiles.length} fichiers scannés : R13 zéro UID, R16 fuseau org, R8 opacité UI, CSP prod)`)
  }
} catch (e) {
  errors.push('Erreur lors du contrôle structurel global : ' + e.message)
}

// 19. Garde-fou d'harmonisation Design System (zéro police Syne non chargée, zéro fallback sombre #131c2e/#1e2a3b, zéro violet legacy #a78bfa)
try {
  const projectRoot = path.resolve(__dirname, '..')
  const uiFiles = walkSync(path.resolve(projectRoot, 'apps/web/src')).filter((f) => {
    const normalized = f.split(path.sep).join('/')
    return (
      /\.(tsx|ts)$/.test(normalized) &&
      !normalized.includes('/__tests__/') &&
      !normalized.includes('/emulator/') &&
      !normalized.includes('/features/landing/') &&
      !normalized.includes('/app/api/')
    )
  })

  for (const file of uiFiles) {
    const rel = path.relative(projectRoot, file)
    const content = fs.readFileSync(file, 'utf8')

    if (/font-\['Syne'|'Syne',/.test(content)) {
      errors.push(`❌ CHARTE DESIGN SYSTEM VIOLÉE : Police 'Syne' détectée dans ${rel}. Utiliser font-heading (Outfit) ou var(--font-heading).`)
    }
    if (/var\(--(?:card|secondary),\s*#(?:131c2e|1e2a3b)/i.test(content)) {
      errors.push(`❌ CHARTE DESIGN SYSTEM VIOLÉE : Fallback sombre hardcodé (#131c2e / #1e2a3b) détecté dans ${rel}. Utiliser var(--card) ou var(--secondary).`)
    }
    if (/#a78bfa/i.test(content)) {
      errors.push(`❌ CHARTE DESIGN SYSTEM VIOLÉE : Teinte violette legacy (#a78bfa) détectée dans ${rel}. Utiliser var(--primary) ou les tokens sémantiques.`)
    }
  }

  if (!errors.some((e) => e.includes('CHARTE DESIGN SYSTEM'))) {
    console.log(`✅ Charte Design System harmonisée (${uiFiles.length} fichiers UI scannés : zéro Syne, zéro fallback #131c2e/#1e2a3b, zéro #a78bfa)`)
  }
} catch (e) {
  errors.push('Erreur lors du contrôle Design System : ' + e.message)
}

// 20. Garde-fou de révocation d'organisation (tous profils : perte des droits org + retour au plan FREE + sync claims)
try {
  const projectRoot = path.resolve(__dirname, '..')
  const revocationServicePath = path.resolve(
    projectRoot,
    'apps/web/src/server/services/org-revocation.service.ts'
  )
  if (!fs.existsSync(revocationServicePath)) {
    errors.push('❌ SERVICE MANQUANT : org-revocation.service.ts doit exister pour garantir le déclassement FREE lors de toute révocation.')
  } else {
    const revServiceCode = fs.readFileSync(revocationServicePath, 'utf8')
    if (
      !revServiceCode.includes("role: 'independent'") ||
      !revServiceCode.includes("plan: 'free'") ||
      !revServiceCode.includes('setCustomUserClaims')
    ) {
      errors.push('❌ RÉVOCATION ORG INCOMPLÈTE : org-revocation.service.ts doit réinitialiser role=independent, plan=free et synchroniser les Custom Claims.')
    }
  }

  const revocationRoutes = [
    'apps/web/src/app/api/team/managers/revoke/route.ts',
    'apps/web/src/app/api/team/accesses/revoke/route.ts',
    'apps/web/src/app/api/team/members/[accessId]/route.ts',
    'apps/web/src/app/api/team/support-links/[id]/route.ts',
    'apps/web/src/app/api/team/executives/revoke/route.ts'
  ]
  for (const rel of revocationRoutes) {
    const abs = path.resolve(projectRoot, rel)
    if (!fs.existsSync(abs)) {
      errors.push(`❌ ROUTE RÉVOCATION MANQUANTE : ${rel}`)
      continue
    }
    const content = fs.readFileSync(abs, 'utf8')
    if (!content.includes('buildRevokedOrgUserUpdate') || !content.includes('syncRevokedUserAuthState')) {
      errors.push(`❌ RÉVOCATION ORG NON CONFORME : ${rel} doit utiliser buildRevokedOrgUserUpdate et syncRevokedUserAuthState pour repasser l'utilisateur en independent FREE.`)
    }
  }

  if (!errors.some((e) => e.includes('RÉVOCATION ORG') || e.includes('org-revocation.service'))) {
    console.log('✅ Révocation d\'organisation conforme sur tous les profils (TM, Commerciaux, Support, Exécutifs -> independent + FREE + sync Auth)')
  }
} catch (e) {
  errors.push('Erreur lors du contrôle de révocation org : ' + e.message)
}

// Affichage du bilan
if (warnings.length > 0) {
  console.warn("\n⚠️ AVERTISSEMENTS D'INTÉGRITÉ :")
  warnings.forEach((w) => console.warn(w))
}

if (errors.length > 0) {
  console.error("\n🚨 ÉCHEC DES CONTRÔLES D'INTÉGRITÉ ARCHITECTURALE :")
  errors.forEach((err) => console.error(err))
  process.exit(1)
} else {
  console.log("\n🔒 TOUS LES GARDE-FOUS D'INTÉGRITÉ SONT RESPECTÉS.")
}
