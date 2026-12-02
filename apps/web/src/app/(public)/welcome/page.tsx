import type { Metadata } from 'next'
import { MobileWelcomeView } from '@/features/auth/components/MobileWelcomeView'

export const metadata: Metadata = {
  title: 'Bienvenue | Sales Companion 2.0',
  description: 'Bienvenue sur Sales Companion 2.0 — Connectez-vous pour accéder à votre espace commercial.',
  robots: { index: false, follow: false }
}

export default function WelcomePage() {
  return <MobileWelcomeView />
}
