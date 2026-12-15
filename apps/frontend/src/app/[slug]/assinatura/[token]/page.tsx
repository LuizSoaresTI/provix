'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  getPublicSignature,
  publicSignatureDocumentUrl,
  publicSignedDocumentUrl,
  signatureError,
  captureSignatureLocation,
  uploadPublicSignaturePhotos,
  type PublicSignature,
} from '@/lib/contract-signature-api';

type FacingMode = 'environment' | 'user';

function SignatureCamera({
  title,
  busy,
  onUse,
}: {
  title: string;
  busy: boolean;
  onUse: (photo: Blob) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<FacingMode>('user');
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
      <p className="text-sm font-medium">{title}</p>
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
            onClick={() => onUse(shot)}
            disabled={busy}
            className="rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            Usar esta foto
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

function ClientSignature({
  busy,
  onChange,
}: {
  busy: boolean;
  onChange: (signature: Blob | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const ink = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#111111';
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.lineJoin = 'round';
  }, []);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const publish = () => {
    const canvas = canvasRef.current;
    if (!canvas || !ink.current) {
      onChange(null);
      return;
    }
    canvas.toBlob((blob) => onChange(blob), 'image/png');
  };

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (busy) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    canvas.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = point(event);
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
  };

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || busy) return;
    const context = canvasRef.current?.getContext('2d');
    const from = last.current;
    if (!context || !from) return;
    const next = point(event);
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    last.current = next;
    if (!ink.current) {
      ink.current = true;
      setHasInk(true);
    }
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    publish();
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#111111';
    context.lineWidth = 4;
    ink.current = false;
    setHasInk(false);
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-gray-800">3. Assine com o dedo</p>
      <canvas
        ref={canvasRef}
        width={900}
        height={280}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className="h-36 w-full touch-none rounded-lg border border-gray-300 bg-white"
      />
      <button
        type="button"
        onClick={clear}
        disabled={busy || !hasInk}
        className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        Limpar assinatura
      </button>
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
  const [locating, setLocating] = useState(false);
  const [step, setStep] = useState<'rosto' | 'documento'>('rosto');
  const [face, setFace] = useState<Blob | null>(null);
  const [faceUrl, setFaceUrl] = useState('');
  const [documentPhoto, setDocumentPhoto] = useState<Blob | null>(null);
  const [documentUrl, setDocumentUrl] = useState('');
  const [autograph, setAutograph] = useState<Blob | null>(null);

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

  const keepFace = (photo: Blob) => {
    setFace(photo);
    setFaceUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(photo);
    });
    setStep('documento');
  };

  const keepDocument = (photo: Blob) => {
    setDocumentPhoto(photo);
    setDocumentUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(photo);
    });
  };

  const submitPhotos = async () => {
    if (!face || !documentPhoto || !autograph || sending || locating) return;
    setError('');
    setLocating(true);
    try {
      const place = await captureSignatureLocation();
      setLocating(false);
      setSending(true);
      const summary = await uploadPublicSignaturePhotos(slug, token, face, documentPhoto, place, autograph);
      setData(summary);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(
        message.startsWith('Permita a localizacao') || message.startsWith('Este aparelho nao informa')
          ? message
          : signatureError(err, 'Nao foi possivel enviar as fotos.'),
      );
    } finally {
      setLocating(false);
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
              {data.clientName}, contrato {data.contractId}. Leia o contrato. Depois tire duas fotos:
              primeiro so o rosto, depois o rosto segurando a identidade ou a habilitacao.
              As duas entram no PDF do contrato. Depois assine com o dedo. O envio tambem registra a localizacao do aparelho.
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

            {(data.status === 'submitted' || data.status === 'signed') && (
              <div className="space-y-2">
                <a
                  href={publicSignedDocumentUrl(slug, token, 'contrato')}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-[#DC2626]"
                >
                  Ver contrato com as fotos
                </a>
                {data.documents.some((document) => document.kind === 'comodato') && (
                  <a
                    href={publicSignedDocumentUrl(slug, token, 'comodato')}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-[#DC2626]"
                  >
                    Ver termo de comodato
                  </a>
                )}
              </div>
            )}

            {data.status === 'submitted' && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                Fotos recebidas. Um atendente vai conferir.
              </p>
            )}

            {data.status === 'rejected' && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                As fotos anteriores nao foram aceitas{data.rejectionReason ? `: ${data.rejectionReason}` : ''}. Envie outras.
              </p>
            )}

            {data.canUpload && (
              <>
                {faceUrl && (
                  <img src={faceUrl} alt="Foto do rosto" className="max-h-40 rounded-lg bg-black object-contain" />
                )}
                {step === 'rosto' && (
                  <SignatureCamera title="1. Foto do rosto, sem o documento" busy={sending} onUse={keepFace} />
                )}
                {step === 'documento' && !documentPhoto && (
                  <SignatureCamera
                    title="2. Segure a identidade ou a habilitacao ao lado do rosto"
                    busy={sending}
                    onUse={keepDocument}
                  />
                )}
                {documentUrl && documentPhoto && (
                  <div className="space-y-3">
                    <img src={documentUrl} alt="Foto com o documento" className="max-h-40 rounded-lg bg-black object-contain" />
                    <ClientSignature busy={sending || locating} onChange={setAutograph} />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDocumentPhoto(null);
                          setDocumentUrl((current) => {
                            if (current) URL.revokeObjectURL(current);
                            return '';
                          });
                        }}
                        disabled={sending || locating}
                        className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium disabled:opacity-50"
                      >
                        Tirar outra
                      </button>
                      <button
                        type="button"
                        onClick={submitPhotos}
                        disabled={sending || locating || !autograph}
                        className="rounded-lg bg-[#DC2626] px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
                      >
                        {locating ? 'Localizando...' : sending ? 'Enviando...' : 'Assinar e enviar'}
                      </button>
                    </div>
                  </div>
                )}
                {error && <p className="text-sm text-[#DC2626]">{error}</p>}
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
