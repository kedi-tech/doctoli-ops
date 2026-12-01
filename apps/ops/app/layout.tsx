import type { Metadata } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';

import { AppShell } from '@/components/app-shell';
import { AuthGate } from '@/components/sign-in';
import { Toaster } from '@doctoli/console-ui/sonner';
import { SessionProvider } from '@/lib/session';
import { StoreProvider } from '@/lib/store';

import './globals.css';

/* Inter, per the design system: chosen for legibility in dense data, which is
   all this console is. */
const inter = Inter({ variable: '--font-inter', subsets: ['latin', 'latin-ext'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'DÔCTÔLI — Salle de contrôle',
  description:
    'Suivi des commandes, dispatch des coursiers et incidents pour les opérations DÔCTÔLI.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="bg-background min-h-full">
        {/* The store mounts inside the gate, not outside it: nothing about a
            patient — their address, their number, what they paid — should be
            fetched or held before there is a named agent accountable for
            looking at it. */}
        <SessionProvider>
          <AuthGate>
            <StoreProvider>
              <AppShell>{children}</AppShell>
            </StoreProvider>
          </AuthGate>
          <Toaster />
        </SessionProvider>
      </body>
    </html>
  );
}
