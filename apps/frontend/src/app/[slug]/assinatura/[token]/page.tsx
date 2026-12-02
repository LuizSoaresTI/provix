'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  getPublicSignature,
  publicSignatureDocumentUrl,
  signatureError,
  uploadPublicSignaturePhoto,
  type PublicSignature,
} from '@/lib/contract-signature-api';

type FacingMode = 'environment' | 'user';

function SignatureCamera({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (photo: Blob) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<FacingMode>('environment');
  const [cameraError, setCameraError] = useState('');
  const [ready, setReady] = useState(false);
  const [shotUrl, setShotUrl] = useState('');
  const [shot, setShot] = useState<Blob | null>(null);

  useEffect(() => {
    let cancelled = false;

    const stop = () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const start = async () => {
      setReady(false);
      setCameraError('');
      stop();
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('A camera so abre neste link com HTTPS.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: facing,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setReady(true);
      } catch (error) {
        if (cancelled) return;
        const name = error instanceof DOMException ? error.name : '';
        if (facing === 'environment' && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
          setFacing('user');
          return;
        }
        setCameraError('Nao foi possivel abrir a camera. Permita o acesso e tente de novo.');
      }
    };

    if (!shot) start();
    else stop();

    return () => {
      cancelled = true;
      stop();
    };
  }, [facing, shot]);

  useEffect(() => {
    return () => {
      if (shotUrl) URL.revokeObjectURL(shotUrl);
    };
  }, [shotUrl]);

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxSide = 2400;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setShot(blob);
        setShotUrl((current) => {
          if (current) URL.revokeObjectURL(current);
          return URL.createObjectURL(blob);
        });
      },
      'image/jpeg',
      0.92,
    );
  };

  const retake = () => {
    setShot(null);
    setShotUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return '';
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">Foto do rosto segurando a identidade ou a habilitacao</p>
      {shotUrl ? (
        <img src={shotUrl} alt="Foto tirada agora" className="max-h-[70vh] w-full rounded-lg bg-black object-contain" />
      ) : (
        <div className="overflow-hidden rounded-lg bg-black">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`aspect-[3/4] w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
          />
        </div>
      )}
      {cameraError && <p className="text-sm text-[#DC2626]">{cameraError}</p>}
      {shot && shotUrl ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={retake} disabled={busy} className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium disabled:opacity-50">
            Tirar outra
          </button>
          <button
            type="button"
            onClick={() => onSubmit(shot)}
            disabled={busy}
            className="rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? 'Enviando...' : 'Enviar foto'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFacing((current) => (current === 'environment' ? 'user' : 'environment'))}
            disabled={!ready || busy}
            className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium disabled:opacity-50"
          >
            Virar camera
          </button>
          <button
            type="button"
            onClick={takePhoto}
            disabled={!ready || busy}
            className="rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            Tirar foto
          </button>
        </div>
      )}
    </div>
  );
}

export default function PublicSignaturePage() {
  const params = useParams<{ slug: string; token: string }>();
  const slug = String(params.slug || '');
  const token = String(params.token || '');
  const [data, setData] = useState<PublicSignature | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!slug || !token) return;
    setLoading(true);
    getPublicSignature(slug, token)
      .then((summary) => {
        setData(summary);
        setError('');
      })
      .catch((err) => setError(signatureError(err, 'Link de assinatura invalido.')))
      .finally(() => setLoading(false));
  }, [slug, token]);

  const submitPhoto = async (photo: Blob) => {
    setSending(true);
    setError('');
    try {
      const summary = await uploadPublicSignaturePhoto(slug, token, photo);
      setData(summary);
    } catch (err) {
      setError(signatureError(err, 'Nao foi possivel enviar a foto.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 px-4 py-8 text-gray-900">
      <div className="mx-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xl bg-[#DC2626] text-xl font-bold text-white">
            {(data?.providerName || slug || 'P').slice(0, 1).toUpperCase()}
          </div>
          <h1 className="text-xl font-semibold">Assinatura do contrato</h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-gray-500">{data?.providerName || slug}</p>
        </div>

        {loading ? (
          <p className="flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" />
            Carregando
          </p>
        ) : error && !data ? (
          <p className="text-center text-sm text-[#DC2626]">{error}</p>
        ) : data ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              {data.clientName}, contrato {data.contractId}. Leia os documentos e envie uma foto do seu rosto
              segurando a identidade ou a habilitacao. A foto precisa mostrar o rosto e o documento com nitidez.
            </p>

            <div className="space-y-2">
              {data.documents.map((document) => (
                <a
                  key={document.kind}
                  href={publicSignatureDocumentUrl(slug, token, document.kind)}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-[#DC2626]"
                >
                  Ver {document.label}
                </a>
              ))}
            </div>

            {data.status === 'signed' && (
              <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-3 text-sm text-green-800">
                Assinatura confirmada.
              </p>
            )}

            {data.status === 'submitted' && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                Foto recebida. Um atendente vai conferir.
              </p>
            )}

            {data.status === 'rejected' && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                A foto anterior nao foi aceita{data.rejectionReason ? `: ${data.rejectionReason}` : ''}. Envie outra.
              </p>
            )}

            {data.canUpload && (
              <>
                <SignatureCamera busy={sending} onSubmit={submitPhoto} />
                {error && <p className="text-sm text-[#DC2626]">{error}</p>}
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
