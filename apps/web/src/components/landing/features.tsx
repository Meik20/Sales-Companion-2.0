'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  Building2,
  KanbanSquare,
  Search,
  Users,
  Smartphone,
  Sparkles,
  FileSpreadsheet,
  ShieldCheck,
  CheckCircle2,
  ArrowRight
} from 'lucide-react'
import { useTranslation } from '@/providers/I18nProvider'
import { routes } from '@/constants/routes'
import { useLandingCountry } from '@/features/landing/landing-country'
import { triggerOfficialAppDownload } from '@/components/pwa/AppInstallModal'

interface DeepDiveFeature {
  tag: string
  icon: typeof Building2
  title: string
  description: string
  bullets: string[]
  illustration: string
  alt: string
  ctaText: string
  ctaLink: string
  reverse: boolean
}

export function Features() {
  const { lang } = useTranslation()

  const { country } = useLandingCountry()
  const cities = country.cities.join(', ')
  const deepDiveFeatures: DeepDiveFeature[] = [
    {
      tag: lang === 'en' ? `${country.nameEn ?? country.name} Company Directory` : `Répertoire Entreprises ${country.name}`,
      icon: Building2,
      title:
        lang === 'en'
          ? country.code === 'CM'
            ? `${country.companyCount} verified ${country.englishAdjective} companies at your fingertips`
            : `Growing database of verified ${country.englishAdjective} companies at your fingertips`
          : country.code === 'CM'
            ? `${country.companyCount} entreprises ${country.frenchAdjective} répertoriées et vérifiées`
            : `Base en expansion d’entreprises ${country.frenchAdjective} répertoriées et vérifiées`,
      description:
        lang === 'en'
          ? `Direct access to the company directory ${country.englishIn}. Filter by city (${cities}), business sector and company type to identify and reach decision-makers directly.`
          : `Accédez en direct au répertoire d'entreprises ${country.frenchIn}. Filtrez par ville (${cities}), secteur d’activité et type de structure pour identifier et contacter directement les bons décideurs.`,
      bullets:
        lang === 'en'
          ? [
              'Complete contact details: phone numbers, corporate emails, addresses and GPS locations',
              `Enriched company profiles with legal & fiscal data (${country.taxLabel}, RCCM)`,
              'Continuous data updates and deduplication for reliable prospecting'
            ]
          : [
              'Coordonnées complètes : téléphones, emails professionnels, adresses et localisation précise',
              `Fiches entreprises enrichies avec informations légales et fiscales (${country.taxLabel}, RCCM)`,
              'Mise à jour continue et suppression des doublons pour des données fiables'
            ],
      illustration: '/illustrations/landing/cameroon-directory.png',
      alt:
        lang === 'en'
          ? `Verified ${country.englishAdjective} company directory on Sales Companion 2.0`
          : `Annuaire des entreprises ${country.frenchAdjective} vérifiées avec Sales Companion 2.0`,
      ctaText: lang === 'en' ? 'Explore directory' : 'Explorer l’annuaire',
      ctaLink: routes.register,
      reverse: false
    },
    {
      tag: lang === 'en' ? 'Interactive CRM Pipeline' : 'Pipeline CRM interactif',
      icon: KanbanSquare,
      title:
        lang === 'en'
          ? 'Track every deal from prospecting to closing'
          : 'Suivez chaque opportunité de la prospection au closing',
      description:
        lang === 'en'
          ? 'Never let another opportunity slip through the cracks. Our intuitive Kanban board gives you complete visibility across all negotiations and accelerates closing.'
          : 'Ne laissez plus aucune opportunité s’endormir. Notre tableau Kanban intuitif vous offre une visibilité totale sur l’ensemble de vos négociations et accélère la signature de vos contrats.',
      bullets:
        lang === 'en'
          ? [
              'Clear sales stages: New Opportunity, Contacted, In Negotiation, Deal Won',
              'Smooth drag-and-drop to update deal stages with one click',
              'Complete activity history, call notes, and follow-up reminders'
            ]
          : [
              'Étapes de vente personnalisables : Nouvelle opportunité, Contact pris, Négociation, Gagné',
              'Glisser-déposer fluide pour actualiser l’état de vos affaires en un geste',
              'Historique complet des interactions, comptes-rendus d’appels et rappels de relance'
            ],
      illustration: '/illustrations/landing/pipeline-crm.png',
      alt:
        lang === 'en'
          ? 'Kanban CRM sales pipeline for managing opportunities and deals'
          : 'Pipeline commercial Kanban pour gérer vos opportunités et ventes',
      ctaText: lang === 'en' ? 'Discover the CRM' : 'Découvrir le CRM',
      ctaLink: routes.register,
      reverse: true
    },
    {
      tag: lang === 'en' ? 'Targeted Prospecting' : 'Prospection ultra-ciblée',
      icon: Search,
      title:
        lang === 'en'
          ? 'Find your ideal future prospects in seconds'
          : 'Trouvez vos futurs prospects idéaux en quelques secondes',
      description:
        lang === 'en'
          ? 'Target your market precisely without wasting hours on manual searches. Instantly filter companies matching your high-priority sales criteria.'
          : 'Ciblez précisément votre marché sans perdre de temps en recherches manuelles. Extrayez instantanément les entreprises correspondant à vos critères de vente prioritaires.',
      bullets:
        lang === 'en'
          ? [
              'Multi-criteria search engine by region, city, industry and company size',
              'Save your favorite prospecting segments with one click',
              'One-click Excel export for field visits and cold calling campaigns'
            ]
          : [
              'Moteur de recherche multicritère par région, ville, secteur et taille d’entreprise',
              'Sauvegarde de vos segments de prospection favoris en un clic',
              'Exportation directe vers Excel pour vos tournées de terrain et campagnes d’appels'
            ],
      illustration: '/illustrations/landing/search-prospection.png',
      alt:
        lang === 'en'
          ? `Targeted search and prospecting of companies ${country.englishIn}`
          : `Recherche et prospection ciblée d’entreprises ${country.frenchIn}`,
      ctaText: lang === 'en' ? 'Search companies' : 'Lancer une recherche',
      ctaLink: routes.register,
      reverse: false
    },
    {
      tag: lang === 'en' ? 'Team Management & Synergy' : 'Management & Synergie d’équipe',
      icon: Users,
      title:
        lang === 'en'
          ? 'Lead your sales force with total clarity'
          : 'Pilotez votre force commerciale avec une fluidité totale',
      description:
        lang === 'en'
          ? 'Whether you manage 2 or 50 field sales reps, distribute accounts, eliminate duplicate outreach and track individual and team performance in real time.'
          : 'Que vous gériez 2 ou 50 commerciaux sur le terrain, répartissez les portefeuilles, éliminez les doublons de démarchage et pilotez les performances individuelles et collectives en temps réel.',
      bullets:
        lang === 'en'
          ? [
              'Instant prospect assignment and role-based access management',
              'Centralized manager dashboard with unified pipeline and revenue metrics',
              'Secure collaboration and cross-team support for seamless handovers'
            ]
          : [
              'Attribution immédiate des prospects et gestion des accès par rôle',
              'Dashboard manager centralisé avec vision globale sur les activités et signatures',
              'Partage sécurisé et support cross-team pour fluidifier la transmission des dossiers'
            ],
      illustration: '/illustrations/landing/team-collaboration.png',
      alt:
        lang === 'en'
          ? 'Sales team management and collaboration on Sales Companion 2.0'
          : 'Gestion et collaboration d’équipe commerciale sur Sales Companion 2.0',
      ctaText: lang === 'en' ? 'Manage your team' : 'Gérer votre équipe',
      ctaLink: routes.register,
      reverse: true
    },
    {
      tag: lang === 'en' ? 'Field & 100% Offline' : 'Terrain & 100% Hors-ligne',
      icon: Smartphone,
      title:
        lang === 'en'
          ? 'Prospect anywhere, even without an internet connection'
          : 'Prospectez partout, même sans aucune connexion Internet',
      description:
        lang === 'en'
          ? `Network drops and dead zones ${country.englishIn} will never stall your sales again. Sales Companion 2.0 installs directly on your smartphone and remains fully functional offline.`
          : `Les coupures de réseau ou les zones blanches ${country.frenchIn} ne doivent plus freiner vos ventes. Sales Companion 2.0 s’installe directement sur votre smartphone et reste 100% opérationnel hors-ligne.`,
      bullets:
        lang === 'en'
          ? [
              'Instant install on Android and iPhone (no store required)',
              'Browse and record prospects and pipeline updates offline',
              'Automatic and seamless synchronization as soon as you reconnect'
            ]
          : [
              'Installation immédiate sur Android et iPhone (sans passer par un store)',
              'Consultation et saisie de vos prospects et opportunités en mode déconnecté',
              'Synchronisation automatique et transparente dès le retour de votre connexion'
            ],
      illustration: '/illustrations/landing/offline-pwa.png',
      alt:
        lang === 'en'
          ? `Offline-ready mobile application ${country.englishFor}`
          : `Application mobile fonctionnant 100% hors-ligne ${country.frenchIn}`,
      ctaText: lang === 'en' ? 'Download application' : "Télécharger l'application",
      ctaLink: '#download-app',
      reverse: false
    }
  ]

  const complementaryFeatures = [
    {
      icon: Sparkles,
      tag: lang === 'en' ? 'Smart AI' : 'IA Intelligente',
      title: lang === 'en' ? 'AI Sales Companion 2.0' : 'Companion IA Pro',
      description:
        lang === 'en'
          ? `An AI assistant specialized in ${country.englishMarket} that drafts outreach emails and analyzes business opportunities.`
          : `Un assistant IA spécialisé dans le marché ${country.frenchMarketAdjective} qui rédige vos messages de prospection et analyse vos opportunités.`
    },
    {
      icon: FileSpreadsheet,
      tag: lang === 'en' ? 'Instant' : 'Instantané',
      title: lang === 'en' ? '1-Click Excel Export' : 'Export Excel 1-Click',
      description:
        lang === 'en'
          ? 'Download filtered prospect lists directly in Excel format for your field sales reps or external tools.'
          : 'Téléchargez vos listes de prospects filtrées directement au format Excel pour vos équipes terrain ou vos analyses externes.'
    },
    {
      icon: ShieldCheck,
      tag: lang === 'en' ? 'Zero Leak' : '100% Privé',
      title: lang === 'en' ? 'Private & Secure Data' : 'Données Sécurisées & Privées',
      description:
        lang === 'en'
          ? 'Your prospects and deals remain strictly private. HTTPS/TLS encryption and zero data reselling.'
          : 'Vos contacts et prospects restent strictement confidentiels. Chiffrement HTTPS/TLS et zéro revente de données.'
    }
  ]

  return (
    <section id="fonctionnalites" className="relative overflow-hidden py-20 md:py-32">
      {/* Background ambient accents */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_40%_at_50%_20%,color-mix(in_oklch,var(--primary)_8%,transparent),transparent)]"
      />

      <div className="mx-auto max-w-6xl px-5">
        {/* Section Header */}
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            {lang === 'en' ? 'Features & CRM Pillars' : 'Fonctionnalités & Piliers CRM'}
          </span>
          <h2 className="mt-4 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl text-balance">
            {lang === 'en'
              ? `Everything to prospect, sell and lead ${country.englishIn}`
              : `Tout pour prospecter, vendre et piloter ${country.frenchIn}`}
          </h2>
          <p className="mt-4 text-base sm:text-lg leading-relaxed text-muted-foreground text-pretty">
            {lang === 'en'
              ? 'Discover a complete Sales Workspace combining verified company intelligence, an interactive CRM pipeline, and mobile tools built for African field sales.'
              : 'Découvrez un Workspace commercial complet alliant la puissance d’une base d’entreprises qualifiée, un pipeline réactif et des outils conçus pour la réalité du terrain africain.'}
          </p>
        </div>

        {/* 5 Alternating Deep-Dive Blocks (Option B) */}
        <div className="mt-20 space-y-24 md:space-y-32">
          {deepDiveFeatures.map((feature, idx) => (
            <div key={feature.title} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
              {/* Illustration Side */}
              <div className={`relative ${feature.reverse ? 'lg:order-2' : 'lg:order-1'}`}>
                <div className="relative flex items-center justify-center overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-card/90 via-card/50 to-primary/5 p-6 sm:p-10 shadow-xl shadow-primary/5 group hover:border-primary/40 transition-all duration-300">
                  {/* Subtle decorative glow */}
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -right-12 -bottom-12 h-52 w-52 rounded-full bg-primary/10 blur-3xl group-hover:bg-primary/20 transition-all duration-500"
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -left-12 -top-12 h-44 w-44 rounded-full bg-blue-500/10 blur-3xl group-hover:bg-blue-500/15 transition-all duration-500"
                  />

                  <Image
                    src={feature.illustration}
                    alt={feature.alt}
                    width={640}
                    height={400}
                    priority={idx === 0}
                    className="relative z-10 h-auto w-full max-h-[340px] sm:max-h-[380px] object-contain drop-shadow-sm transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
              </div>

              {/* Text / Information Side */}
              <div
                className={`flex flex-col items-start ${
                  feature.reverse ? 'lg:order-1' : 'lg:order-2'
                }`}
              >
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/60 px-3.5 py-1 text-xs font-medium text-foreground">
                  <feature.icon className="h-3.5 w-3.5 text-primary" />
                  {feature.tag}
                </span>

                <h3 className="mt-4 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl text-balance">
                  {feature.title}
                </h3>

                <p className="mt-4 text-base leading-relaxed text-muted-foreground text-pretty">
                  {feature.description}
                </p>

                {/* Key Benefits List */}
                <ul className="mt-6 space-y-3 w-full">
                  {feature.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-[#1B7A3E] mt-0.5" />
                      <span className="text-sm leading-relaxed text-foreground/90">{bullet}</span>
                    </li>
                  ))}
                </ul>

                {/* Call to action link */}
                <div className="mt-8">
                  {feature.ctaLink === '#download-app' ? (
                    <button
                      type="button"
                      onClick={() => triggerOfficialAppDownload()}
                      className="inline-flex items-center gap-2 rounded-xl bg-secondary px-5 py-2.5 text-sm font-semibold text-foreground transition-all hover:bg-primary hover:text-primary-foreground hover:scale-[1.02] active:scale-[0.98] border border-border hover:border-primary cursor-pointer"
                    >
                      {feature.ctaText}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <Link
                      href={feature.ctaLink}
                      className="inline-flex items-center gap-2 rounded-xl bg-secondary px-5 py-2.5 text-sm font-semibold text-foreground transition-all hover:bg-primary hover:text-primary-foreground hover:scale-[1.02] active:scale-[0.98] border border-border hover:border-primary"
                    >
                      {feature.ctaText}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Complementary Features Grid */}
        <div className="mt-28 border-t border-border pt-16">
          <div className="text-center">
            <h3 className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
              {lang === 'en'
                ? 'And other essential tools for your daily sales'
                : 'Et d’autres atouts indispensables au quotidien'}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {lang === 'en'
                ? 'Built-in tools to save you valuable time at every stage.'
                : 'Des outils intégrés pour vous faire gagner un temps précieux à chaque étape.'}
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {complementaryFeatures.map((item) => (
              <div
                key={item.title}
                className="group flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-6 shadow-xs transition-all duration-200 hover:border-[#1B7A3E]/50 hover:shadow-md"
              >
                <div>
                  {/* Top Row : Icon + Pill Badge */}
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-all group-hover:scale-105 group-hover:bg-[#1B7A3E] group-hover:text-white">
                      <item.icon className="h-5 w-5" />
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60">
                      {item.tag}
                    </span>
                  </div>

                  <h4 className="font-heading text-base font-semibold text-foreground group-hover:text-[#1B7A3E] dark:group-hover:text-emerald-400 transition-colors">
                    {item.title}
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
