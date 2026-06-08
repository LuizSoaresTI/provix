import type { Metadata } from 'next';
import '@/styles/portal.css';

export const metadata: Metadata = {
  title: 'Central do Cliente — Provix',
  description: 'Portal do cliente do provedor de internet',
};

export default function PortalRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
