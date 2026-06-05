'use client';
export default function PromoBadge({ promoPrice, promoMonths }: { promoPrice: number; promoMonths: number }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300">
      🏷 Promo: R$ {Number(promoPrice).toFixed(2).replace('.', ',')} por {promoMonths}m
    </span>
  );
}
