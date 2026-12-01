'use client';

import { ArrowLeft, ArrowRight, Phone } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { formatPhone, isValidGuineanMobile } from '@doctoli/domain/session';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';

import { Button } from './button';
import { Input } from './input';
import { Label } from './label';
import { Separator } from './separator';

export type OtpSignInResult<S> =
  | { ok: true; session: S }
  | { ok: false; reason: 'invalid_code' | 'unknown_account'; message?: string };

export type OtpSignInProps<S> = {
  /** The console's mark, already sized (`size-7`). */
  icon: ReactNode;
  /** Small caps line under the wordmark, e.g. "Gouvernance". */
  eyebrow?: string;
  /** Tailwind shadow class tinted with the console's colour. Pass it as a literal so Tailwind sees it. */
  cardShadowClassName: string;
  title: string;
  intro: ReactNode;
  /** Label of the button that opens the console once the code is right. */
  openLabel: string;
  /** Shown when the backend gives no message of its own for an unknown number. */
  unknownAccountMessage: string;
  /** Status line above the form, e.g. the idle sign-out notice. */
  notice?: string | null;
  /** Registered demo numbers; the demo block only renders when this is set. */
  demoNumbers?: ReactNode;
  requestOtp: (phone: string) => Promise<unknown>;
  verifyOtp: (phone: string, code: string) => Promise<OtpSignInResult<S>>;
  onSignedIn: (session: S) => void;
};

/**
 * The sign-in every console shares: a staff member enters their own number,
 * then the code sent to it.
 *
 * There is nothing to pick and no shared password: which console opens, and
 * with what rights, is a property of the account, resolved server-side from
 * the number that received the code. Two steps, and the second one is where
 * both the code and the account are checked.
 *
 * One centred card on an empty ground, per the design system — nothing else on
 * screen competes with the single field that has to be filled.
 */
export function OtpSignIn<S>({
  icon,
  eyebrow,
  cardShadowClassName,
  title,
  intro,
  openLabel,
  unknownAccountMessage,
  notice,
  demoNumbers,
  requestOtp,
  verifyOtp,
  onSignedIn,
}: OtpSignInProps<S>) {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submitPhone() {
    if (!isValidGuineanMobile(phone) || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await requestOtp(phone);
    } catch (caught) {
      // Unknown number (404), network down, CORS refused, SMS provider
      // unavailable: say so, stay on the step.
      setBusy(false);
      setError(caught instanceof Error ? caught.message : 'Envoi du code impossible. Réessayez.');
      return;
    }
    setBusy(false);
    setCode('');
    setStep('code');
  }

  async function submitCode() {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(undefined);
    let result: OtpSignInResult<S>;
    try {
      result = await verifyOtp(phone, code);
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : 'Vérification impossible. Réessayez.');
      return;
    }
    setBusy(false);

    if (result.ok) {
      onSignedIn(result.session);
      return;
    }
    // Two failures the user must be able to tell apart: one they can fix by
    // retyping, one they cannot fix at all from this screen. A revoked account
    // lands in `unknown_account` on purpose: whoever holds that SIM is not
    // owed the information that the number once had access.
    setError(
      result.message ?? (result.reason === 'invalid_code' ? 'Code incorrect.' : unknownAccountMessage),
    );
  }

  const errorLine = (id: string) =>
    error && (
      <p id={id} role="alert" className="text-destructive text-label-md">
        {error}
      </p>
    );

  return (
    <div className="from-surface via-surface to-surface-container flex min-h-screen items-center justify-center bg-gradient-to-br p-6">
      <div className={`surface-card w-full max-w-md p-8 ${cardShadowClassName}`}>
        <div className="mb-stack-lg flex flex-col items-center gap-3">
          <div className="bg-primary text-primary-foreground flex size-14 items-center justify-center rounded-xl">
            {icon}
          </div>
          <p className="text-headline-md text-primary font-bold">DÔCTÔLI</p>
          {eyebrow && <p className="text-label-xs text-muted-foreground -mt-2 uppercase">{eyebrow}</p>}
        </div>

        {notice && (
          <p
            role="status"
            className="bg-surface-container text-on-surface text-body-sm mb-stack-lg rounded-lg p-3 text-center"
          >
            {notice}
          </p>
        )}

        {step === 'phone' ? (
          <>
            <div className="mb-stack-lg flex flex-col gap-1 text-center">
              <h1 className="text-title-md text-on-surface">{title}</h1>
              <p className="text-body-sm text-muted-foreground">{intro}</p>
            </div>

            <div className="gap-stack-md flex flex-col">
              <div className="flex flex-col gap-2">
                {/* The label stays above the field rather than living in the
                    placeholder, so it is still there once typing starts. */}
                <Label htmlFor="phone">Numéro de téléphone</Label>
                <div className="relative">
                  <Phone className="text-outline pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                  <Input
                    id="phone"
                    inputMode="tel"
                    autoFocus
                    placeholder="6XX XX XX XX"
                    className="h-11 pl-10"
                    value={formatPhone(phone)}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      setError(undefined);
                    }}
                    onKeyDown={(event) => event.key === 'Enter' && submitPhone()}
                    aria-invalid={!!error}
                    aria-describedby={error ? 'phone-error' : undefined}
                  />
                </div>
                {errorLine('phone-error')}
              </div>
              <Button
                size="lg"
                className="w-full"
                disabled={!isValidGuineanMobile(phone) || busy}
                onClick={submitPhone}
              >
                {busy ? 'Envoi…' : 'Recevoir le code OTP'}
                {!busy && <ArrowRight className="size-4" />}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="mb-stack-lg flex flex-col gap-1 text-center">
              <h1 className="text-title-md text-on-surface">Code de vérification</h1>
              <p className="text-body-sm text-muted-foreground">
                Envoyé au {formatPhone(phone)} par SMS.
              </p>
            </div>

            <div className="gap-stack-md flex flex-col">
              <div className="flex flex-col gap-2">
                <Label htmlFor="code">Code à 6 chiffres</Label>
                <Input
                  id="code"
                  inputMode="numeric"
                  autoFocus
                  maxLength={6}
                  placeholder="000000"
                  className="tabular h-14 text-center text-2xl tracking-[10px]"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(event) => event.key === 'Enter' && submitCode()}
                  aria-invalid={!!error}
                  aria-describedby={error ? 'code-error' : undefined}
                />
                {errorLine('code-error')}
              </div>
              <Button
                size="lg"
                className="w-full"
                disabled={code.length !== 6 || busy}
                onClick={submitCode}
              >
                {busy ? 'Vérification…' : openLabel}
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full"
                onClick={() => {
                  setStep('phone');
                  setError(undefined);
                }}
              >
                <ArrowLeft className="size-4" />
                Modifier le numéro
              </Button>
            </div>
          </>
        )}

        {demoNumbers ? (
          <>
            <Separator className="my-stack-lg" />
            {/* Only possible on a build that talks to the mock; the real backend
                gives no way to know the code. */}
            <p className="text-label-md text-muted-foreground text-center leading-relaxed font-normal">
              Démonstration : le code est <span className="tabular font-semibold">{DEMO_OTP_CODE}</span>
              . {demoNumbers}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * One place decides what a visitor sees: the splash while the stored session
 * is read, the sign-in screen if there is none, and the console otherwise.
 *
 * The console is not merely hidden behind this — it is not rendered at all
 * until there is a session, which is what lets everything below it read the
 * signed-in account and rely on the answer.
 */
export function SessionGate({
  status,
  splash,
  signIn,
  children,
}: {
  status: 'loading' | 'signed-out' | 'signed-in';
  splash: ReactNode;
  signIn: ReactNode;
  children: ReactNode;
}) {
  if (status === 'loading') return <>{splash}</>;
  if (status === 'signed-out') return <>{signIn}</>;
  return <>{children}</>;
}
