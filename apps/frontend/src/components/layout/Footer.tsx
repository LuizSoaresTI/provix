'use client';

import { BrandLogo } from '@/components/layout/BrandLogo';

export function Footer() {
  const appVersion = process.env.NEXT_PUBLIC_APP_VERSION ?? '1.2.0';
  const appYear = new Date().getFullYear();

  return (
    <footer className="mt-auto flex items-center justify-center gap-2 pb-2 pt-8 text-xs text-gray-400 dark:text-white/35">
      <BrandLogo className="h-auto w-[68px]" />
      <span>· Versão v{appVersion}-{appYear}</span>
    </footer>
  );
}
