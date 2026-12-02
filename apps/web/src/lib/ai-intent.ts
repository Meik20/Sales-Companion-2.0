import { GEOGRAPHY } from '@sales-companion/shared'

export type AiPromptIntent = 'greeting' | 'coaching' | 'database_search'

export function detectSectorFromText(text: string): string | undefined {
  const t = text.toLowerCase()
  if (
    t.includes('btp') ||
    t.includes('construction') ||
    t.includes('batiment') ||
    t.includes('bâtiment') ||
    t.includes('immobilier')
  ) {
    return 'BTP & Construction'
  }
  if (
    t.includes('agro') ||
    t.includes('agriculture') ||
    t.includes('alimentaire') ||
    t.includes('elevage') ||
    t.includes('élevage')
  ) {
    return 'Agriculture & Agroalimentaire'
  }
  if (
    t.includes('tech') ||
    t.includes('informatique') ||
    t.includes('numerique') ||
    t.includes('numérique') ||
    t.includes('logiciel') ||
    t.includes('digital')
  ) {
    return 'Technologies & Numérique'
  }
  if (
    t.includes('transport') ||
    t.includes('logistique') ||
    t.includes('fret') ||
    t.includes('livraison')
  ) {
    return 'Transport & Logistique'
  }
  if (
    t.includes('sante') ||
    t.includes('santé') ||
    t.includes('medical') ||
    t.includes('médical') ||
    t.includes('pharmacie') ||
    t.includes('clinique') ||
    t.includes('hopital') ||
    t.includes('hôpital')
  ) {
    return 'Santé'
  }
  if (
    t.includes('commerce') ||
    t.includes('distribution') ||
    t.includes('grossiste')
  ) {
    return 'Commerce'
  }
  if (
    t.includes('finance') ||
    t.includes('banque') ||
    t.includes('assurance') ||
    t.includes('microfinance') ||
    t.includes('comptabilite') ||
    t.includes('comptabilité')
  ) {
    return 'Finance & Assurance'
  }
  if (
    t.includes('energie') ||
    t.includes('énergie') ||
    t.includes('mine') ||
    t.includes('petrole') ||
    t.includes('pétrole') ||
    t.includes('gaz') ||
    t.includes('solaire')
  ) {
    return 'Énergie & Mines'
  }
  if (
    t.includes('industrie') ||
    t.includes('usine') ||
    t.includes('fabrication') ||
    t.includes('manufacture')
  ) {
    return 'Industrie manufacturière'
  }
  if (
    t.includes('hotel') ||
    t.includes('hôtel') ||
    t.includes('restaurant') ||
    t.includes('tourisme') ||
    t.includes('traiteur')
  ) {
    return 'Hôtellerie & Restauration'
  }
  if (
    t.includes('education') ||
    t.includes('éducation') ||
    t.includes('formation') ||
    t.includes('ecole') ||
    t.includes('école') ||
    t.includes('universite') ||
    t.includes('université') ||
    t.includes('academie')
  ) {
    return 'Éducation & Formation'
  }
  if (
    t.includes('audit') ||
    t.includes('consulting') ||
    t.includes('communication')
  ) {
    return 'Services & Conseil'
  }
  return undefined
}

export function detectRegionFromText(text: string, country: string): string | undefined {
  const geography = GEOGRAPHY[country] ?? GEOGRAPHY.CM!
  const normalizedText = text.toLocaleLowerCase()

  return geography.regions.find((region) => {
    if (normalizedText.includes(region.toLocaleLowerCase())) return true
    return (geography.citiesByRegion[region] ?? []).some((city) =>
      normalizedText.includes(city.toLocaleLowerCase())
    )
  })
}

export function detectCityFromText(text: string, country: string): string | undefined {
  const geography = GEOGRAPHY[country] ?? GEOGRAPHY.CM!
  const normalizedText = text.toLocaleLowerCase()

  for (const cities of Object.values(geography.citiesByRegion)) {
    const city = cities.find((candidate) => normalizedText.includes(candidate.toLocaleLowerCase()))
    if (city) return city
  }

  return undefined
}

const DB_LOOKUP_REGEX =
  /\b(entreprise|entreprises|soci[eé]t[eé]s?|company|companies|prospect|prospects|leads?|fournis|trouve|trouver|cherche|chercher|recherche|rechercher|liste|annuaire|coordonn[eé]es|t[eé]l[eé]phone|niu|rccm|ninea|dirigeant|g[eé]rant|combien|statistiques?|stats|base de donn[eé]es|database|find|search|look ?up|list)\b/i

const GREETING_REGEX =
  /^(?:bonjour|bonsoir|salut|coucou|hello|hi|hey|good morning|good afternoon|good evening|merci|thanks|thank you|ok|okay|d'accord|super|parfait|top|nickel|[cç]a va|comment vas[- ]tu|how are you)(?:[\s,!.]*(?:beaucoup|[cç]a va|comment [cç]a va|comment vas[- ]tu|how are you))*[\s!.,?]*$/i

const COACHING_DRAFT_REGEX =
  /\b(script|pitch|email|mail|whatsapp|relance|objection|r[eé]dige|r[eé]diger|[eé]cris|[eé]crire|draft|write|argumentaire|conseil|conseils|coach|strat[eé]gie|comment vendre|comment convaincre)\b/i

/**
 * Classe l'intention du prompt utilisateur afin d'éviter toute requête en base
 * ou chargement de schéma d'outils inutile sur les salutations et demandes de rédaction.
 */
export function classifyAiPromptIntent(message: string, country = 'CM'): AiPromptIntent {
  const trimmed = message.trim()
  if (!trimmed) return 'greeting'

  const hasDbKeywords = DB_LOOKUP_REGEX.test(trimmed)
  if (!hasDbKeywords && trimmed.length <= 45 && GREETING_REGEX.test(trimmed)) {
    return 'greeting'
  }

  if (hasDbKeywords) {
    return 'database_search'
  }

  const mentionsSector = Boolean(detectSectorFromText(trimmed))
  const mentionsPlace = Boolean(
    detectCityFromText(trimmed, country) || detectRegionFromText(trimmed, country)
  )
  const isPureDrafting = COACHING_DRAFT_REGEX.test(trimmed)

  if ((mentionsSector && mentionsPlace) || (mentionsSector && !isPureDrafting)) {
    return 'database_search'
  }

  return 'coaching'
}
