'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { stockHelpText } from './StockUi';

type Props = {
  onScan: (raw: string) => void;
  onError?: (message: string) => void;
};

export default function StockCameraScanner({ onScan, onError }: Props) {
  const reactId = useId().replace(/:/g, '');
  const regionId = `stock-qr-${reactId}`;
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const handledRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;

    const stopScanner = async () => {
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (!scanner) return;
      try {
        await scanner.stop();
      } catch {
        // camera ja parada
      }
      try {
        scanner.clear();
      } catch {
        // ignore
      }
    };

    const start = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!mounted) return;

        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;

        const cameras = await Html5Qrcode.getCameras();
        if (!mounted) {
          await stopScanner();
          return;
        }

        if (!cameras.length) {
          const msg = 'Nenhuma camera encontrada neste dispositivo.';
          setError(msg);
          onError?.(msg);
          setLoading(false);
          return;
        }

        const backCamera =
          cameras.find((c) => /back|rear|traseira|environment/i.test(c.label)) ||
          cameras[cameras.length - 1];

        await scanner.start(
          backCamera.id,
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const size = Math.min(viewfinderWidth, viewfinderHeight) * 0.72;
              return { width: size, height: size };
            },
            aspectRatio: 1,
          },
          (decoded) => {
            if (handledRef.current || !mounted) return;
            handledRef.current = true;
            void stopScanner().finally(() => {
              if (mounted) onScan(decoded);
            });
          },
          () => {
            // leituras sem QR na area — ignorar
          },
        );

        if (mounted) setLoading(false);
      } catch {
        if (!mounted) return;
        const msg =
          'Nao foi possivel acessar a camera. Verifique as permissoes do navegador.';
        setError(msg);
        onError?.(msg);
        setLoading(false);
      }
    };

    void start();

    return () => {
      mounted = false;
      void stopScanner();
    };
  }, [onScan, onError, regionId]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-lg bg-black">
        <div id={regionId} className="min-h-[280px] w-full [&>video]:!object-cover" />
        {loading && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white">
            <Loader2 className="animate-spin" size={28} />
            <span className="text-sm">Iniciando camera...</span>
          </div>
        )}
      </div>

      {error ? (
        <p className="text-center text-sm text-red-400">{error}</p>
      ) : (
        <p className={`${stockHelpText} text-center`}>
          <Camera size={14} className="mr-1 inline" />
          Aponte a camera para o QR Code do item
        </p>
      )}
    </div>
  );
}
