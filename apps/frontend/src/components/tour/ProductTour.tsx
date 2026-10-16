'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/hooks/useAuth';
import { isNocProviderSupportSession } from '@/lib/noc-provider-support';
import {
  PRODUCT_TOUR_START,
  isProductTourDone,
  markProductTourDone,
  productTourSteps,
} from '@/lib/product-tour';

type Props = {
  openSidebar: () => void;
};

type Box = { top: number; left: number; width: number; height: number };

export default function ProductTour({ openSidebar }: Props) {
  const { user, permissions, isProvider } = useAuth();
  const steps = useMemo(
    () => productTourSteps(user?.role, permissions),
    [user?.role, permissions],
  );
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [mounted, setMounted] = useState(false);

  const step = steps[index];
  const slug = user?.provider?.slug;
  const userId = user?.id != null ? String(user.id) : '';

  const close = useCallback(
    (done: boolean) => {
      if (done && slug && userId) markProductTourDone(slug, userId);
      setOpen(false);
      setBox(null);
    },
    [slug, userId],
  );

  const start = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setIndex(0);
    setOpen(true);
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isProvider || !slug || !userId) return;
    if (isNocProviderSupportSession()) return;
    if (isProductTourDone(slug, userId)) return;
    const timer = window.setTimeout(start, 700);
    return () => window.clearTimeout(timer);
  }, [isProvider, slug, userId, start]);

  useEffect(() => {
    const onStart = () => start();
    window.addEventListener(PRODUCT_TOUR_START, onStart);
    return () => window.removeEventListener(PRODUCT_TOUR_START, onStart);
  }, [start]);

  useEffect(() => {
    if (!open || !step) return;
    if (!step.target) {
      setBox(null);
      return;
    }

    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      if (!el) {
        setBox(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || rect.right < 0 || rect.bottom < 0) {
        setBox(null);
        return;
      }
      setBox({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };

    const narrow = window.innerWidth < 1024;
    if (narrow) openSidebar();
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const timer = window.setTimeout(measure, narrow ? 260 : 40);
    const retry = window.setTimeout(measure, 320);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step, openSidebar]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
      if (event.key === 'ArrowRight') setIndex((current) => Math.min(steps.length - 1, current + 1));
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(0, current - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close, steps.length]);

  if (!mounted || !open || !step) return null;

  const last = index === steps.length - 1;
  const cardWidth = 360;
  const cardStyle = placeCard(box, cardWidth);

  return createPortal(
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-labelledby="provix-tour-title">
      <div className="absolute inset-0" />
      {box && (
        <div
          className="pointer-events-none absolute rounded-lg"
          style={{
            top: box.top - 6,
            left: box.left - 6,
            width: box.width + 12,
            height: box.height + 12,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
            outline: '2px solid #F97316',
          }}
        />
      )}
      {!box && <div className="absolute inset-0 bg-black/72" />}

      <div
        className="absolute w-[min(360px,calc(100vw-24px))] rounded-xl border border-white/10 bg-[#111318] p-4 text-white shadow-xl"
        style={cardStyle}
      >
        <div className="mb-2 text-[11px] text-white/40">
          {index + 1} de {steps.length}
        </div>
        <h2 id="provix-tour-title" className="text-base font-semibold">
          {step.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-white/70">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" className="text-xs text-white/45 hover:text-white" onClick={() => close(true)}>
            Pular
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" className="btn-neutral" onClick={() => setIndex((current) => current - 1)}>
                Voltar
              </button>
            )}
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                if (last) close(true);
                else setIndex((current) => current + 1);
              }}
            >
              {last ? 'Concluir' : 'Proximo'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function placeCard(box: Box | null, cardWidth: number): { top: number; left: number } {
  const margin = 12;
  if (!box || typeof window === 'undefined') {
    const left = Math.max(margin, (window.innerWidth - cardWidth) / 2);
    const top = Math.max(margin, window.innerHeight * 0.28);
    return { top, left };
  }
  let left = box.left + box.width + 16;
  let top = box.top;
  if (left + cardWidth > window.innerWidth - margin) {
    left = box.left - cardWidth - 16;
  }
  if (left < margin) {
    left = margin;
    top = box.top + box.height + 16;
  }
  const estimatedHeight = 230;
  if (top + estimatedHeight > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - estimatedHeight - margin);
  }
  top = Math.max(margin, top);
  left = Math.max(margin, Math.min(left, window.innerWidth - cardWidth - margin));
  return { top, left };
}
