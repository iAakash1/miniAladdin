import { SignIn } from '@clerk/nextjs'
import NonceClerkProvider from '@/components/auth/NonceClerkProvider'
import type { Metadata } from 'next'
import AuthShell from '@/components/marketing/AuthShell'
import { clerkAppearance } from '@/lib/clerk-appearance'

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** The product's name as the product writes it. */
const LOCALIZATION = {
  signIn: { start: { title: 'Sign in to OmniSignal', titleCombined: 'Continue to OmniSignal' } },
}

export default function SignInPage() {
  return (
    <NonceClerkProvider localization={LOCALIZATION}>
      <AuthShell>
        <SignIn appearance={clerkAppearance} />
      </AuthShell>
    </NonceClerkProvider>
  )
}
