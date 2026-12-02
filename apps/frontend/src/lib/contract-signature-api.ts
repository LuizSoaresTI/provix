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

export function publicSignedDocumentUrl(slug: string, token: string) {
  return `${resolveApiBaseUrl()}/assinatura/${slug}/${token}/assinado`;
}

export async function uploadPublicSignaturePhotos(slug: string, token: string, rosto: Blob, documento: Blob) {
  const body = new FormData();
  body.append('rosto', rosto, 'rosto.jpg');
  body.append('documento', documento, 'documento.jpg');
  const { data } = await axios.post<PublicSignature>(
    `${resolveApiBaseUrl()}/assinatura/${slug}/${token}/foto`,
    body,
  );
  return data;
}
