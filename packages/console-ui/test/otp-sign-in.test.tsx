// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OtpSignIn, SessionGate } from '../src/otp-sign-in';

afterEach(cleanup);

function setup(overrides: Partial<Parameters<typeof OtpSignIn<{ id: string }>>[0]> = {}) {
  const props = {
    icon: <span />,
    cardShadowClassName: '',
    title: 'Connexion praticien',
    intro: 'Entrez votre numéro.',
    openLabel: 'Ouvrir',
    unknownAccountMessage: 'Numéro inconnu.',
    requestOtp: vi.fn().mockResolvedValue(undefined),
    verifyOtp: vi.fn(),
    onSignedIn: vi.fn(),
    ...overrides,
  };
  render(<OtpSignIn {...props} />);
  return props;
}

const typePhone = (value: string) =>
  fireEvent.change(screen.getByLabelText('Numéro de téléphone'), { target: { value } });

describe('OtpSignIn', () => {
  it('shows the backend message when the number is refused at the phone step', async () => {
    const message = "Ce numéro n'est pas enregistré dans un établissement de santé.";
    setup({ requestOtp: vi.fn().mockRejectedValue(new Error(message)) });

    typePhone('623000009');
    fireEvent.click(screen.getByRole('button', { name: /Recevoir le code/ }));

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', message);
    expect(screen.getByLabelText('Numéro de téléphone').getAttribute('aria-invalid')).toBe('true');
  });

  it('clears that message as soon as the number is edited', async () => {
    setup({ requestOtp: vi.fn().mockRejectedValue(new Error('Refusé.')) });
    typePhone('623000009');
    fireEvent.click(screen.getByRole('button', { name: /Recevoir le code/ }));
    await screen.findByRole('alert');

    typePhone('62300000');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('signs in with the session the code returns', async () => {
    const props = setup({ verifyOtp: vi.fn().mockResolvedValue({ ok: true, session: { id: 'd1' } }) });
    typePhone('623000001');
    fireEvent.click(screen.getByRole('button', { name: /Recevoir le code/ }));

    fireEvent.change(await screen.findByLabelText('Code à 6 chiffres'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));

    await vi.waitFor(() => expect(props.onSignedIn).toHaveBeenCalledWith({ id: 'd1' }));
    expect(props.verifyOtp).toHaveBeenCalledWith('623000001', '000000');
  });

  it('falls back to the console wording for an unknown account without a message', async () => {
    setup({ verifyOtp: vi.fn().mockResolvedValue({ ok: false, reason: 'unknown_account' }) });
    typePhone('623000001');
    fireEvent.click(screen.getByRole('button', { name: /Recevoir le code/ }));
    fireEvent.change(await screen.findByLabelText('Code à 6 chiffres'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Numéro inconnu.');
  });

  it('shows the demo block only when demo numbers are given', () => {
    setup();
    expect(screen.queryByText(/Démonstration/)).toBeNull();
    cleanup();
    setup({ demoNumbers: '623 00 00 01' });
    expect(screen.getByText(/Démonstration/)).toBeTruthy();
  });
});

describe('SessionGate', () => {
  const gate = (status: 'loading' | 'signed-out' | 'signed-in') =>
    render(
      <SessionGate status={status} splash={<p>splash</p>} signIn={<p>sign-in</p>}>
        <p>console</p>
      </SessionGate>,
    );

  it.each([
    ['loading', 'splash'],
    ['signed-out', 'sign-in'],
    ['signed-in', 'console'],
  ] as const)('%s renders %s', (status, text) => {
    gate(status);
    expect(screen.getByText(text)).toBeTruthy();
    cleanup();
  });
});
