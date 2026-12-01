'use client';

import { RadioTower } from 'lucide-react';

import { OtpSignIn, SessionGate } from '@doctoli/console-ui/otp-sign-in';
import { idleSignOutNotice } from '@doctoli/console-session';
import { BrandSplash } from '@/components/brand-splash';
import { USE_BACKEND } from '@/lib/backend/client';
import { requestOtp, useSession, verifyOtp } from '@/lib/session';

/**
 * An agent signs in with their own number. Whether this account can refund
 * 800 000 GNF is resolved server-side from that number.
 */
export function SignIn() {
  const { signIn, signOutReason } = useSession();
  return (
    <OtpSignIn
      icon={<RadioTower className="size-7" />}
      eyebrow="Salle de contrôle"
      cardShadowClassName="shadow-[0_4px_24px_-8px_rgb(0_76_109_/_0.14)]"
      title="Connexion opérations"
      intro="Entrez votre numéro personnel. Chaque action que vous prenez sera signée de votre nom."
      openLabel="Ouvrir la salle de contrôle"
      unknownAccountMessage="Aucun compte opérations n’est enregistré avec ce numéro. Demandez à la gouvernance de vous créer un accès."
      notice={signOutReason === 'idle' ? idleSignOutNotice('ops') : null}
      demoNumbers={
        USE_BACKEND
          ? undefined
          : 'Numéros enregistrés : 621 00 44 55 (agent), 622 88 99 00 (agent), 664 55 11 22 (superviseur — seul rôle pouvant annuler et rembourser sans plafond).'
      }
      requestOtp={requestOtp}
      verifyOtp={verifyOtp}
      onSignedIn={signIn}
    />
  );
}

/** Splash, sign-in or console; the console never renders without an agent (`useAgent()`). */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  return (
    <SessionGate status={status} splash={<BrandSplash />} signIn={<SignIn />}>
      {children}
    </SessionGate>
  );
}
