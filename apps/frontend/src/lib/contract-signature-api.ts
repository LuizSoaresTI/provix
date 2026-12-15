import axios from 'axios';
import api, { resolveApiBaseUrl } from './api';

export type SignatureStatus = 'none' | 'pending' | 'submitted' | 'signed' | 'rejected';

export type SignatureDocument = {
  kind: 'contrato' | 'comodato';
  label: string;
};

export type ContractSignatureState = {
  status: SignatureStatus;
  emailAvailable: boolean;
  client: {
    name: string;
    email: string | null;
    whatsapp: string | null;
  };
  hasComodatoEquipment: boolean;
  contractType: string;
  signatureModuleEnabled: boolean;
  signature: {
    id: number;
    status: Exclude<SignatureStatus, 'none'>;
    includeComodato: boolean;
    channel: 'whatsapp' | 'email' | null;
    destination: string | null;
    sentAt: string | null;
    submittedAt: string | null;
    reviewedAt: string | null;
    rejectionReason: string | null;
    hasPhoto: boolean;
    hasDocumentPhoto: boolean;
    documents: SignatureDocument[];
    link: string;
  } | null;
  delivered?: boolean;
  deliveryMessage?: string;
};

export type PublicSignature = {
  providerName: string;
  clientName: string;
  contractId: number;
  status: Exclude<SignatureStatus, 'none'>;
  rejectionReason: string | null;
  canUpload: boolean;
  documents: SignatureDocument[];
};

export const SIGNATURE_STATUS_LABEL: Record<SignatureStatus, string> = {
  none: 'Nao enviada',
  pending: 'Aguardando foto',
  submitted: 'Aguardando conferencia',
  signed: 'Assinada',
  rejected: 'Foto recusada',
};

export type ClientSignatureFlag = {
  contractId: number;
  status: SignatureStatus;
  comodato: boolean;
};

export type SignatureNotification = {
  id: number;
  contractId: number;
  clientId: number | null;
  kind: 'submitted' | 'confirmed';
  message: string;
  read: boolean;
  createdAt: string;
};

export function getSignatureNotifications() {
  return api.get<{ unread: number; items: SignatureNotification[] }>('/isp/signature-notifications');
}

export function markSignatureNotificationRead(id: number) {
  return api.post<{ unread: number; items: SignatureNotification[] }>(`/isp/signature-notifications/${id}/read`);
}

export function getClientSignatureFlags(clientId: string | number) {
  return api.get<ClientSignatureFlag[]>(`/isp/clients/${clientId}/contract-signatures`);
}

export function downloadSignedDocument(contractId: string | number, kind: 'contrato' | 'comodato') {
  return api.get<Blob>(`/isp/contracts/${contractId}/signature/document`, {
    params: { kind },
    responseType: 'blob',
  });
}

export async function signatureBlobError(err: unknown, fallback: string): Promise<string> {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text()) as { message?: string | string[] };
      if (Array.isArray(parsed.message)) return parsed.message.join(' ');
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message;
    } catch {
      return fallback;
    }
  }
  return signatureError(err, fallback);
}

export function signatureError(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

export function getContractSignature(contractId: string | number) {
  return api.get<ContractSignatureState>(`/isp/contracts/${contractId}/signature`);
}

export function sendContractSignature(contractId: string | number, channel: 'whatsapp' | 'email') {
  return api.post<ContractSignatureState>(`/isp/contracts/${contractId}/signature/send`, { channel });
}

export function confirmContractSignature(contractId: string | number) {
  return api.post<ContractSignatureState>(`/isp/contracts/${contractId}/signature/confirm`);
}

export function rejectContractSignature(contractId: string | number, reason: string) {
  return api.post<ContractSignatureState>(`/isp/contracts/${contractId}/signature/reject`, { reason });
}

export async function getPublicSignature(slug: string, token: string) {
  const { data } = await axios.get<PublicSignature>(`${resolveApiBaseUrl()}/assinatura/${slug}/${token}`);
  return data;
}

export function publicSignatureDocumentUrl(slug: string, token: string, kind: string) {
  return `${resolveApiBaseUrl()}/assinatura/${slug}/${token}/documentos/${kind}`;
}

export function publicSignedDocumentUrl(slug: string, token: string, kind: 'contrato' | 'comodato' = 'contrato') {
  const base = `${resolveApiBaseUrl()}/assinatura/${slug}/${token}/assinado`;
  return kind === 'comodato' ? `${base}?kind=comodato` : base;
}

export function captureSignatureLocation(): Promise<{ latitude: number; longitude: number; accuracy: number | null }> {
  if (typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) {
    return Promise.reject(new Error('Este aparelho nao informa a localizacao. Use o celular para assinar.'));
  }

  const read = (enableHighAccuracy: boolean, timeout: number) =>
    new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy,
        timeout,
        maximumAge: 0,
      });
    });

  return read(true, 8000)
    .catch(() => read(false, 8000))
    .then((position) => ({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
    }))
    .catch(() => Promise.reject(new Error('Permita a localizacao do celular para registrar a assinatura.')));
}

export async function uploadPublicSignaturePhotos(
  slug: string,
  token: string,
  rosto: Blob,
  documento: Blob,
  place: { latitude: number; longitude: number; accuracy: number | null },
  assinatura: Blob,
) {
  const body = new FormData();
  body.append('rosto', rosto, 'rosto.jpg');
  body.append('documento', documento, 'documento.jpg');
  body.append('assinatura', assinatura, 'assinatura.png');
  body.append('latitude', String(place.latitude));
  body.append('longitude', String(place.longitude));
  if (place.accuracy != null) body.append('accuracy', String(place.accuracy));
  const { data } = await axios.post<PublicSignature>(
    `${resolveApiBaseUrl()}/assinatura/${slug}/${token}/foto`,
    body,
  );
  return data;
}
