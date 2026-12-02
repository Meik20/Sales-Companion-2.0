'use client'

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyBeforeUpdateEmail
} from 'firebase/auth'
import { doc, setDoc, getDoc, Timestamp } from 'firebase/firestore'
import { auth, firestore, googleProvider } from '@/services/firebase/client'
import { normalizeNiu } from '@/lib/org'
import { isMobileExperience, MOBILE_LOGOUT_STORAGE_KEY } from '@/lib/runtime'

type RegisterInput = {
  email: string
  password: string
  name: string
  role: string
  companyName?: string
  sector?: string
  country?: string
  phone?: string
  niu?: string
  orgCode?: string
  joinOrgCode?: string // Code ORG fourni par un Senior Manager pour rejoindre son organisation
  segment?: string // Segment commercial (ex: "BTP", "Tech")
  inviteToken?: string // Jeton sécurisé d'invitation Team Manager ou Senior Manager
  inviteType?: 'senior_manager' | 'team_manager' | 'executive'
}

/** Upsert the Firestore user document after any Google sign-in */
async function upsertGoogleUser(user: {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  getIdToken: () => Promise<string>
}) {
  const ref = doc(firestore, 'users', user.uid)
  const snap = await getDoc(ref)

  if (!snap.exists()) {
    const response = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: await user.getIdToken() })
    })
    if (!response.ok) throw new Error('Impossible de créer le profil Google.')
  } else {
    // Returning user → only update lastLogin & photoURL
    await setDoc(
      ref,
      { lastLogin: Timestamp.now(), photoURL: user.photoURL || null },
      { merge: true }
    )
  }
}

export function useAuthActions() {
  const registerWithEmail = async (input: RegisterInput) => {
    try {
      const { user } = await createUserWithEmailAndPassword(auth, input.email, input.password)
      await updateProfile(user, { displayName: input.name })

      const isManager = (input.role || 'independent') === 'manager'
      const hasInviteToken = Boolean(input.inviteToken?.trim())
      const joiningExistingOrg =
        isManager && (Boolean(input.joinOrgCode?.trim()) || hasInviteToken)
      const niu = input.niu ? normalizeNiu(input.niu) : null

      // Save user profile data to Firestore
      await setDoc(
        doc(firestore, 'users', user.uid),
        {
          uid: user.uid,
          email: user.email,
          displayName: input.name,
          name: input.name,
          role: input.role || 'independent',
          country: input.country || 'CM',
          phone: input.phone || null,
          sector: input.sector || null,
          segment: input.segment?.trim() || null,
          plan: 'free',
          dailyLimit: 10,
          dailyUsed: 0,
          active: false,
          activated: false,
          emailVerificationPending: true,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          lastLogin: Timestamp.now(),
          photoURL: user.photoURL || null,
          companyName: input.companyName || null,
          companyId: null,
          niu,
          preferences: {
            darkMode: false,
            emailNotifications: true,
            language: 'fr'
          }
        },
        { merge: false }
      )

      if (isManager) {
        const token = await user.getIdToken()
        const response = await fetch('/api/team/org', {
          method: joiningExistingOrg ? 'PATCH' : 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            ...(joiningExistingOrg ? { 'Content-Type': 'application/json' } : {})
          },
          ...(joiningExistingOrg
            ? {
                body: JSON.stringify({
                  joinOrgCode: input.joinOrgCode?.trim() || undefined,
                  inviteToken: input.inviteToken?.trim() || undefined,
                  segment: input.segment?.trim() || undefined
                })
              }
            : {})
        })
        if (!response.ok) throw new Error("Impossible d'initialiser l'organisation du compte.")
      }

      // Send email verification link via our backend
      try {
        const token = await user.getIdToken()
        await fetch('/api/auth/send-verification', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        })
      } catch (emailErr) {
        console.error('Initial email verification send failed:', emailErr)
      }

      // ✅ FORCE TOKEN REFRESH to get custom claims
      await user.getIdToken(true)

      return user
    } catch (error) {
      throw error
    }
  }

  const loginWithEmail = async (email: string, password: string) => {
    try {
      const { user } = await signInWithEmailAndPassword(auth, email, password)

      // ✅ FORCE TOKEN REFRESH to get custom claims
      await user.getIdToken(true)

      // Update lastLogin timestamp
      await setDoc(
        doc(firestore, 'users', user.uid),
        { lastLogin: Timestamp.now() },
        { merge: true }
      )

      return user
    } catch (error) {
      throw error
    }
  }

  /**
   * Google Sign-In — popup first, redirect fallback if popup is blocked.
   *
   * Returns the Firebase user on popup success.
   * Returns null when a redirect has been initiated (page will reload).
   */
  const loginWithGoogle = async (): Promise<{ uid: string } | null> => {
    try {
      // Attempt popup first (best UX)
      const result = await signInWithPopup(auth, googleProvider)
      const { user } = result
      await upsertGoogleUser(user)
      await user.getIdToken(true)
      return user
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? ''

      if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
        // Popup was blocked by the browser → fall back to redirect
        await signInWithRedirect(auth, googleProvider)
        return null // page will reload; result handled by useGoogleRedirectResult
      }

      throw err
    }
  }

  const sendPasswordReset = async (email: string) => {
    try {
      const actionCodeSettings = {
        url:
          typeof window !== 'undefined'
            ? `${window.location.origin}/login`
            : 'http://localhost:3000/login',
        handleCodeInApp: false
      }
      await sendPasswordResetEmail(auth, email, actionCodeSettings)
    } catch (error) {
      throw error
    }
  }

  const updateUserEmail = async (newEmail: string) => {
    try {
      const currentUser = auth.currentUser
      if (!currentUser) throw new Error('Aucun utilisateur connecté')

      const tokenResult = await currentUser.getIdTokenResult().catch(() => null)
      const claimRole = tokenResult?.claims?.role as string | undefined
      if (claimRole === 'member' || claimRole === 'support_agent' || claimRole === 'manager') {
        throw new Error(
          "La modification directe de l'adresse e-mail n'est pas autorisée pour votre rôle. Seul le Coordinateur principal (SM1) peut soumettre une demande au Support."
        )
      }

      const actionCodeSettings = {
        url:
          typeof window !== 'undefined'
            ? `${window.location.origin}/settings`
            : 'http://localhost:3000/settings',
        handleCodeInApp: false
      }
      await verifyBeforeUpdateEmail(currentUser, newEmail, actionCodeSettings)
    } catch (error) {
      throw error
    }
  }

  const logout = async () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('sc_user_profile_cache')
        if (isMobileExperience()) {
          sessionStorage.setItem(MOBILE_LOGOUT_STORAGE_KEY, '1')
        } else {
          sessionStorage.removeItem(MOBILE_LOGOUT_STORAGE_KEY)
        }
      }
      await signOut(auth)
    } catch (error) {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(MOBILE_LOGOUT_STORAGE_KEY)
      }
      throw error
    }
  }

  return {
    registerWithEmail,
    loginWithEmail,
    loginWithGoogle,
    sendPasswordReset,
    updateUserEmail,
    logout
  }
}

/**
 * Call once at the top of login/register pages to pick up the Google
 * redirect result after the page reloads from signInWithRedirect.
 * Returns the user if a redirect just completed, otherwise null.
 */
export async function resolveGoogleRedirect() {
  try {
    const result = await getRedirectResult(auth)
    if (result?.user) {
      await upsertGoogleUser(result.user)
      await result.user.getIdToken(true)
      return result.user
    }
    return null
  } catch {
    return null
  }
}
