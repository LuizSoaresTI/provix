import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Provix - Gestão para Provedores de Internet',
  description: 'Sistema SaaS de gerenciamento para ISPs',
  icons: {
    icon: [{ url: '/simbolo%20provix.svg', type: 'image/svg+xml', sizes: 'any' }],
    shortcut: '/favicon.ico?v=2',
    apple: '/favicon.png?v=2',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
