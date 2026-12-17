'use client';

import { useState } from 'react';

type BrandLogoProps = {
  src?: string | null;
  name?: string;
  compact?: boolean;
  compactSrc?: string | null;
  className?: string;
};

export function BrandLogo({ src, name, compact, compactSrc, className }: BrandLogoProps) {
  const [failed, setFailed] = useState<string>();
  const [failedCompact, setFailedCompact] = useState<string>();
  const small = compact && compactSrc && compactSrc !== failedCompact ? compactSrc : null;
  const custom = small || (src && src !== failed ? src : null);
  return (
    <img
      src={custom || (compact ? '/simbolo%20provix.svg' : '/provix.svg')}
      alt={custom ? name || 'Logo da empresa' : 'Provix'}
      className={className}
      onError={custom ? () => small ? setFailedCompact(small) : setFailed(custom) : undefined}
    />
  );
}
