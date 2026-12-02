import { createHash, randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isValidProviderSlugFormat } from '../../common/provider-slug';
import { ensureDir } from '../../common/paths';
import { StorageService } from '../../common/storage/storage.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { ComodatoService } from '../comodato/comodato.service';
import { TemplatesService } from '../contracts/templates/templates.service';
import { messagingAppBaseUrl } from '../messaging/messaging-app-url.util';
import { MessagingSenderService } from '../messaging/messaging-sender.service';
import { emailDeliveryAvailable, sendPlainEmail } from './contract-signature-mailer';
import { buildSignedContractPdf, SignedPhoto } from './signed-contract-pdf';

type SignatureStatus = 'pending' | 'submitted' | 'signed' | 'rejected';
type SignatureChannel = 'whatsapp' | 'email';

type ContractRow = {
  id: number;
  client_id: number;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  client_whatsapp: string | null;
  client_document: string | null;
  plan_template: string | null;
  provider_name: string;
  provider_email: string | null;
  provider_cnpj: string | null;
};

type SignatureRow = {
  id: number;
  contract_id: number;
  token: string;
  status: SignatureStatus;
  include_comodato: number;
  channel: SignatureChannel | null;
  destination: string | null;
  photo_key: string | null;
  photo_sha256: string | null;
  photo_mime: string | null;
  photo_bytes: number | null;
  document_photo_key: string | null;
  document_photo_sha256: string | null;
  document_photo_mime: string | null;
  document_photo_bytes: number | null;
  signer_ip: string | null;
  signer_user_agent: string | null;
  sent_at: Date | string | null;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
  rejection_reason: string | null;
};

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const TOKEN_RE = /^[a-f0-9]{64}$/;
const LOCAL_NAME_RE = /^[1-9]\d{0,9}(?:-rosto|-documento)?\.(jpg|png|webp)$/;
const SIGNATURE_COLUMNS = `id, contract_id, token, status, include_comodato, channel, destination,
              photo_key, photo_sha256, photo_mime, photo_bytes,
              document_photo_key, document_photo_sha256, document_photo_mime, document_photo_bytes,
              signer_ip, signer_user_agent,
              sent_at, submitted_at, reviewed_at, rejection_reason`;

@Injectable()
export class ContractSignaturesService {
  private readonly logger = new Logger(ContractSignaturesService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly templatesService: TemplatesService,
    private readonly comodatoService: ComodatoService,
    private readonly messagingSender: MessagingSenderService,
    private readonly storage: StorageService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  async getForAttendant(slug: string, contractId: number, requestHost?: string) {
    await this.assertProvider(slug);
    const contract = await this.loadContract(slug, contractId);
    const signature = await this.latest(slug, contractId);
    const hasComodatoEquipment = await this.hasComodatoEquipment(slug, contractId);
    return this.toAttendant(slug, contract, signature, hasComodatoEquipment, requestHost);
  }

  async send(
    slug: string,
    contractId: number,
    channel: SignatureChannel,
    userId?: number,
    userName?: string,
    ipAddress?: string,
    requestHost?: string,
  ) {
    await this.assertProvider(slug);
    const contract = await this.loadContract(slug, contractId);
    if (!String(contract.plan_template || '').trim()) {
      throw new BadRequestException(
        'O plano deste contrato nao possui modelo. Cadastre em Financeiro > Modelos de Contrato.',
      );
    }

    const current = await this.latest(slug, contractId);
    if (current?.status === 'signed') {
      throw new BadRequestException('Este contrato ja esta assinado.');
    }
    if (current?.status === 'submitted') {
      throw new BadRequestException('As fotos ja foram enviadas e aguardam conferencia.');
    }

    const hasComodatoEquipment = await this.hasComodatoEquipment(slug, contractId);
    if (hasComodatoEquipment) {
      await this.comodatoService.generateHtml(slug, contractId);
    }

    const destination = this.destinationFor(contract, channel);

    const signature = current
      ? await this.reuse(slug, current, hasComodatoEquipment, channel, destination)
      : await this.insert(slug, contractId, hasComodatoEquipment, channel, destination);

    const link = this.linkFor(slug, signature.token, requestHost);
    const text = this.messageText(contract, link);
    let delivered = false;
    let deliveryMessage = 'Link gerado.';

    try {
      if (channel === 'whatsapp') {
        const result = await this.messagingSender.sendMessage(slug, await this.whatsappConfigId(slug), {
          to: destination,
          message: text,
          purpose: 'contract_signature',
          contractId,
          clientId: contract.client_id,
          link,
        });
        delivered = result.success;
        deliveryMessage = result.success
          ? 'Link enviado pelo WhatsApp.'
          : result.providerResponse || 'O WhatsApp nao confirmou o envio.';
      } else {
        await sendPlainEmail({
          from: this.emailFrom(contract),
          to: destination,
          subject: `Assinatura do contrato ${contract.id}`,
          text,
        });
        delivered = true;
        deliveryMessage = 'Link enviado por e-mail.';
      }
    } catch (error) {
      delivered = false;
      deliveryMessage = error instanceof Error ? error.message : 'Falha ao enviar o link.';
      this.logger.error(
        `Falha ao enviar assinatura (slug=${slug}, contractId=${contractId}, channel=${channel}): ${deliveryMessage}`,
      );
    }

    if (delivered) {
      await this.dataSource.query(
        `UPDATE \`${this.schema(slug)}\`.\`contract_signatures\`
         SET sent_at = NOW()
         WHERE id = ? AND deleted_at IS NULL`,
        [signature.id],
      );
    }

    await this.logSafe(slug, {
      clientId: contract.client_id,
      contractId,
      userId: userId != null ? String(userId) : undefined,
      userName,
      ipAddress,
      action: delivered
        ? `Link de assinatura enviado por ${channel === 'whatsapp' ? 'WhatsApp' : 'e-mail'} para ${destination}`
        : `Link de assinatura gerado. Envio por ${channel === 'whatsapp' ? 'WhatsApp' : 'e-mail'} falhou: ${deliveryMessage}`,
    });

    const fresh = await this.latest(slug, contractId);
    return {
      ...this.toAttendant(slug, contract, fresh, hasComodatoEquipment, requestHost),
      delivered,
      deliveryMessage,
    };
  }

  async confirm(
    slug: string,
    contractId: number,
    userId?: number,
    userName?: string,
    ipAddress?: string,
    requestHost?: string,
  ) {
    await this.assertProvider(slug);
    const contract = await this.loadContract(slug, contractId);
    const signature = await this.requireLatest(slug, contractId);
    if (signature.status !== 'submitted') {
      throw new BadRequestException('Nao ha foto aguardando conferencia.');
    }

    const updated = await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`contract_signatures\`
       SET status = 'signed', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = NULL
       WHERE id = ? AND status = 'submitted' AND deleted_at IS NULL`,
      [userId ?? null, signature.id],
    );
    if (!this.affected(updated)) {
      throw new BadRequestException('Nao ha foto aguardando conferencia.');
    }

    await this.logSafe(slug, {
      clientId: contract.client_id,
      contractId,
      userId: userId != null ? String(userId) : undefined,
      userName,
      ipAddress,
      action: 'Assinatura do contrato confirmada',
    });

    return this.getForAttendant(slug, contractId, requestHost);
  }

  async reject(
    slug: string,
    contractId: number,
    reason: string,
    userId?: number,
    userName?: string,
    ipAddress?: string,
    requestHost?: string,
  ) {
    await this.assertProvider(slug);
    const contract = await this.loadContract(slug, contractId);
    const signature = await this.requireLatest(slug, contractId);
    if (signature.status !== 'submitted') {
      throw new BadRequestException('Nao ha foto aguardando conferencia.');
    }

    const cleanReason = reason.trim();
    const updated = await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`contract_signatures\`
       SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ? AND status = 'submitted' AND deleted_at IS NULL`,
      [cleanReason, userId ?? null, signature.id],
    );
    if (!this.affected(updated)) {
      throw new BadRequestException('Nao ha foto aguardando conferencia.');
    }

    await this.logSafe(slug, {
      clientId: contract.client_id,
      contractId,
      userId: userId != null ? String(userId) : undefined,
      userName,
      ipAddress,
      action: `Foto da assinatura recusada: ${cleanReason}`,
    });

    return this.getForAttendant(slug, contractId, requestHost);
  }

  async readPhotoForContract(slug: string, contractId: number) {
    await this.assertProvider(slug);
    await this.loadContract(slug, contractId);
    const signature = await this.requireLatest(slug, contractId);
    return this.readPhoto(slug, signature);
  }

  async signedPdfForContract(slug: string, contractId: number): Promise<Buffer> {
    await this.assertProvider(slug);
    const contract = await this.loadContract(slug, contractId);
    const signature = await this.requireLatest(slug, contractId);
    return this.signedPdf(slug, contract, signature);
  }

  async publicSignedPdf(slug: string, token: string): Promise<Buffer> {
    const signature = await this.byToken(slug, token);
    const contract = await this.loadContract(slug, signature.contract_id);
    return this.signedPdf(slug, contract, signature);
  }

  async publicSummary(slug: string, token: string) {
    const signature = await this.byToken(slug, token);
    const contract = await this.loadContract(slug, signature.contract_id);
    return {
      providerName: contract.provider_name,
      clientName: contract.client_name,
      contractId: contract.id,
      status: signature.status,
      rejectionReason: signature.rejection_reason,
      canUpload: signature.status === 'pending' || signature.status === 'rejected',
      documents: this.documents(signature.include_comodato === 1),
    };
  }

  async publicPdf(slug: string, token: string, kind: string): Promise<Buffer> {
    const signature = await this.byToken(slug, token);
    if (kind === 'contrato') {
      return this.templatesService.generatePdf(slug, String(signature.contract_id));
    }
    if (kind === 'comodato') {
      if (signature.include_comodato !== 1) {
        throw new NotFoundException('Este link nao inclui o termo de comodato.');
      }
      return this.comodatoService.generatePdf(slug, signature.contract_id);
    }
    throw new NotFoundException('Documento nao encontrado.');
  }

  async publicUpload(
    slug: string,
    token: string,
    faceFile: Express.Multer.File | undefined,
    documentFile: Express.Multer.File | undefined,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const signature = await this.byToken(slug, token);
    if (signature.status !== 'pending' && signature.status !== 'rejected') {
      throw new BadRequestException(
        signature.status === 'signed'
          ? 'Este contrato ja foi assinado.'
          : 'As fotos ja foram enviadas e aguardam conferencia.',
      );
    }

    const face = this.acceptedPhoto(faceFile, 'Envie a foto do rosto.');
    const document = this.acceptedPhoto(documentFile, 'Envie a foto do rosto segurando o documento.');
    const storedFace = await this.storePhoto(slug, signature, face.buffer, face.mime, face.ext, 'rosto');
    const storedDocument = await this.storePhoto(slug, signature, document.buffer, document.mime, document.ext, 'documento');
    const updated = await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`contract_signatures\`
       SET status = 'submitted',
           photo_key = ?,
           photo_sha256 = ?,
           photo_mime = ?,
           photo_bytes = ?,
           document_photo_key = ?,
           document_photo_sha256 = ?,
           document_photo_mime = ?,
           document_photo_bytes = ?,
           signer_ip = ?,
           signer_user_agent = ?,
           submitted_at = NOW(),
           rejection_reason = NULL
       WHERE id = ? AND status IN ('pending', 'rejected') AND deleted_at IS NULL`,
      [
        storedFace.key,
        storedFace.sha256,
        face.mime,
        face.buffer.length,
        storedDocument.key,
        storedDocument.sha256,
        document.mime,
        document.buffer.length,
        this.cleanMeta(ipAddress, 80),
        this.cleanMeta(userAgent, 400),
        signature.id,
      ],
    );
    if (!this.affected(updated)) {
      throw new BadRequestException('As fotos ja foram enviadas e aguardam conferencia.');
    }

    await this.removeReplacedLocal(slug, signature.photo_key, storedFace.key);
    await this.removeReplacedLocal(slug, signature.document_photo_key, storedDocument.key);

    const contract = await this.loadContract(slug, signature.contract_id);
    await this.logSafe(slug, {
      clientId: contract.client_id,
      contractId: contract.id,
      ipAddress,
      action: 'Fotos da assinatura recebidas',
    });

    return this.publicSummary(slug, token);
  }

  async publicPhoto(slug: string, token: string) {
    const signature = await this.byToken(slug, token);
    return this.readPhoto(slug, signature);
  }

  private async assertProvider(slug: string) {
    if (!isValidProviderSlugFormat(slug)) {
      throw new NotFoundException('Provedor nao encontrado');
    }
    const [provider] = await this.dataSource.query(
      `SELECT p.slug
       FROM provix_core.providers p
       WHERE p.slug = ? AND p.status IN ('active', 'trial')
       LIMIT 1`,
      [slug],
    );
    if (!provider) throw new NotFoundException('Provedor nao encontrado');
  }

  private async loadContract(slug: string, contractId: number): Promise<ContractRow> {
    if (!Number.isInteger(contractId) || contractId < 1) {
      throw new NotFoundException('Contrato nao encontrado');
    }
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT ct.id, ct.client_id,
              cl.name AS client_name, cl.email AS client_email,
              cl.phone AS client_phone, cl.whatsapp AS client_whatsapp,
              cl.cpf_cnpj AS client_document,
              sp.contract_template AS plan_template,
              COALESCE(NULLIF(p.trade_name, ''), p.company_name) AS provider_name,
              p.email AS provider_email,
              p.cnpj AS provider_cnpj
       FROM \`${schema}\`.\`contracts\` ct
       INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
       LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
       INNER JOIN provix_core.providers p ON p.slug = ?
       WHERE ct.id = ? AND ct.deleted_at IS NULL
       LIMIT 1`,
      [slug, contractId],
    );
    if (!row) throw new NotFoundException('Contrato nao encontrado');
    return row;
  }

  private async latest(slug: string, contractId: number): Promise<SignatureRow | null> {
    const [row] = await this.dataSource.query(
      `SELECT ${SIGNATURE_COLUMNS}
       FROM \`${this.schema(slug)}\`.\`contract_signatures\`
       WHERE contract_id = ? AND deleted_at IS NULL
       ORDER BY id DESC
       LIMIT 1`,
      [contractId],
    );
    return row ?? null;
  }

  private async requireLatest(slug: string, contractId: number): Promise<SignatureRow> {
    const row = await this.latest(slug, contractId);
    if (!row) throw new NotFoundException('Assinatura ainda nao enviada.');
    return row;
  }

  private async byToken(slug: string, token: string): Promise<SignatureRow> {
    await this.assertProvider(slug);
    const clean = String(token || '').trim().toLowerCase();
    if (!TOKEN_RE.test(clean)) throw new NotFoundException('Link de assinatura invalido.');
    const [row] = await this.dataSource.query(
      `SELECT ${SIGNATURE_COLUMNS}
       FROM \`${this.schema(slug)}\`.\`contract_signatures\`
       WHERE token = ? AND deleted_at IS NULL
       LIMIT 1`,
      [clean],
    );
    if (!row) throw new NotFoundException('Link de assinatura invalido.');
    return row;
  }

  private async hasComodatoEquipment(slug: string, contractId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT COUNT(*) AS total
       FROM \`${this.schema(slug)}\`.\`contract_stock_items\`
       WHERE contract_id = ? AND removed_at IS NULL`,
      [contractId],
    );
    return Number(row?.total || 0) > 0;
  }

  private destinationFor(contract: ContractRow, channel: SignatureChannel): string {
    if (channel === 'email') {
      const email = String(contract.client_email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('O cliente nao tem e-mail valido.');
      }
      return email;
    }
    const phone = String(contract.client_whatsapp || contract.client_phone || '').trim();
    if (!phone) {
      throw new BadRequestException('O cliente nao tem WhatsApp nem telefone.');
    }
    return phone;
  }

  private async insert(
    slug: string,
    contractId: number,
    includeComodato: boolean,
    channel: SignatureChannel,
    destination: string,
  ): Promise<SignatureRow> {
    const token = randomBytes(32).toString('hex');
    const result = await this.dataSource.query(
      `INSERT INTO \`${this.schema(slug)}\`.\`contract_signatures\`
        (contract_id, token, status, include_comodato, channel, destination)
       VALUES (?, ?, 'pending', ?, ?, ?)`,
      [contractId, token, includeComodato ? 1 : 0, channel, destination],
    );
    const created = await this.latest(slug, contractId);
    const insertedId = Array.isArray(result) ? Number(result[0]?.insertId ?? 0) : Number(result?.insertId ?? 0);
    if (!created || Number(created.id) !== insertedId) {
      throw new BadRequestException('Nao foi possivel gerar o link de assinatura.');
    }
    return created;
  }

  private async reuse(
    slug: string,
    current: SignatureRow,
    includeComodato: boolean,
    channel: SignatureChannel,
    destination: string,
  ): Promise<SignatureRow> {
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.\`contract_signatures\`
       SET include_comodato = ?, channel = ?, destination = ?
       WHERE id = ? AND status IN ('pending', 'rejected') AND deleted_at IS NULL`,
      [includeComodato ? 1 : 0, channel, destination, current.id],
    );
    const fresh = await this.latest(slug, current.contract_id);
    if (!fresh) throw new BadRequestException('Nao foi possivel gerar o link de assinatura.');
    return fresh;
  }

  private async whatsappConfigId(slug: string): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT id
       FROM \`${this.schema(slug)}\`.\`messaging_configs\`
       WHERE active = 1 AND deleted_at IS NULL AND channel = 'whatsapp'
       ORDER BY is_default DESC, id ASC
       LIMIT 1`,
    );
    if (!row) {
      throw new BadRequestException('Nao ha WhatsApp ativo em Configuracoes de mensageria.');
    }
    return Number(row.id);
  }

  private emailFrom(contract: ContractRow): string {
    const email = String(contract.provider_email || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email;
    return 'nao-responda@provixisp.com.br';
  }

  private linkFor(slug: string, token: string, requestHost?: string): string {
    return `${this.appBase(requestHost)}/${slug}/assinatura/${token}`;
  }

  /** O link segue o host do painel. No srv-dev isso e o IP; no dominio publico, HTTPS. */
  private appBase(requestHost?: string): string {
    const raw = String(requestHost || '').split(',')[0].trim().toLowerCase();
    const host = raw.replace(/:\d+$/, '');
    if (host === '170.233.123.26') return 'https://170.233.123.26';
    if (host === 'app.provixisp.com.br') return 'https://app.provixisp.com.br';
    return messagingAppBaseUrl();
  }

  private messageText(contract: ContractRow, link: string): string {
    const first = String(contract.client_name || '').trim().split(/\s+/)[0] || 'cliente';
    return [
      `Ola ${first}.`,
      '',
      `Assine o contrato ${contract.id} da ${contract.provider_name} neste link:`,
      link,
      '',
      'A assinatura sao duas fotos: o rosto e o rosto segurando a identidade ou a habilitacao.',
    ].join('\n');
  }

  private documents(includeComodato: boolean) {
    const documents = [{ kind: 'contrato', label: 'Contrato de internet' }];
    if (includeComodato) {
      documents.push({ kind: 'comodato', label: 'Termo de comodato' });
    }
    return documents;
  }

  private toAttendant(
    slug: string,
    contract: ContractRow,
    signature: SignatureRow | null,
    hasComodatoEquipment: boolean,
    requestHost?: string,
  ) {
    return {
      status: signature?.status ?? 'none',
      emailAvailable: emailDeliveryAvailable(),
      client: {
        name: contract.client_name,
        email: contract.client_email,
        whatsapp: contract.client_whatsapp || contract.client_phone || null,
      },
      hasComodatoEquipment,
      signature: signature
        ? {
            id: signature.id,
            status: signature.status,
            includeComodato: signature.include_comodato === 1,
            channel: signature.channel,
            destination: signature.destination,
            sentAt: this.asIso(signature.sent_at),
            submittedAt: this.asIso(signature.submitted_at),
            reviewedAt: this.asIso(signature.reviewed_at),
            rejectionReason: signature.rejection_reason,
            hasPhoto: Boolean(signature.photo_key),
            hasDocumentPhoto: Boolean(signature.document_photo_key),
            documents: this.documents(signature.include_comodato === 1),
            link: this.linkFor(slug, signature.token, requestHost),
          }
        : null,
    };
  }

  private acceptedPhoto(
    file: Express.Multer.File | undefined,
    missingMessage: string,
  ): { buffer: Buffer; mime: string; ext: string } {
    if (!file?.buffer?.length) throw new BadRequestException(missingMessage);
    if (file.size > MAX_PHOTO_BYTES || file.buffer.length > MAX_PHOTO_BYTES) {
      throw new BadRequestException('A foto passa de 8 MB.');
    }
    const sniffed = this.sniffImage(file.buffer);
    if (!sniffed) throw new BadRequestException('Envie uma foto JPG, PNG ou WebP.');
    return { buffer: file.buffer, mime: sniffed.mime, ext: sniffed.ext };
  }

  private sniffImage(buffer: Buffer): { mime: string; ext: string } | null {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { mime: 'image/jpeg', ext: 'jpg' };
    }
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return { mime: 'image/png', ext: 'png' };
    }
    if (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return { mime: 'image/webp', ext: 'webp' };
    }
    return null;
  }

  private async storePhoto(
    slug: string,
    signature: SignatureRow,
    buffer: Buffer,
    mime: string,
    ext: string,
    kind: 'rosto' | 'documento',
  ): Promise<{ key: string; sha256: string }> {
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    if (this.storage.isEnabledFor(slug)) {
      try {
        const key = this.storage.buildKey(slug, 'documentos', signature.id, new Date(), ext, kind);
        const put = await this.storage.put(key, buffer, mime);
        return { key: put.key, sha256: put.sha256 };
      } catch (error) {
        this.logger.error(
          `Garage recusou a foto da assinatura (slug=${slug}, id=${signature.id}, kind=${kind}): ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    const dir = ensureDir('private', 'assinaturas', slug);
    const name = `${signature.id}-${kind}.${ext}`;
    await fs.writeFile(join(dir, name), buffer);
    return { key: `local:${slug}/${name}`, sha256 };
  }

  private async readPhoto(slug: string, signature: SignatureRow): Promise<{ buffer: Buffer; mime: string }> {
    if (!signature.photo_key) throw new NotFoundException('Foto ainda nao enviada.');
    return this.readStored(slug, signature.photo_key, signature.photo_mime);
  }

  private async readStored(slug: string, key: string, mime: string | null): Promise<{ buffer: Buffer; mime: string }> {
    const type = mime || 'image/jpeg';
    if (key.startsWith('local:')) {
      const buffer = await fs.readFile(this.localFile(slug, key));
      return { buffer, mime: type };
    }
    const buffer = await this.storage.get(key);
    return { buffer, mime: type };
  }

  private localFile(slug: string, key: string): string {
    const prefix = `local:${slug}/`;
    if (!key.startsWith(prefix)) throw new NotFoundException('Foto nao encontrada.');
    const name = key.slice(prefix.length);
    if (!LOCAL_NAME_RE.test(name)) throw new NotFoundException('Foto nao encontrada.');
    return join(ensureDir('private', 'assinaturas', slug), name);
  }

  private async removeReplacedLocal(slug: string, previous: string | null, next: string) {
    if (previous && previous.startsWith('local:') && previous !== next) {
      await this.removeLocal(slug, previous);
    }
  }

  private cleanMeta(value: string | undefined, max: number): string | null {
    const clean = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return clean ? clean.slice(0, max) : null;
  }

  private async signedPdf(slug: string, contract: ContractRow, signature: SignatureRow): Promise<Buffer> {
    if (!signature.photo_key && !signature.document_photo_key) {
      throw new BadRequestException('Ainda nao ha foto para anexar ao contrato.');
    }
    const contractPdf = await this.templatesService.generatePdf(slug, String(signature.contract_id));
    const comodatoPdf = signature.include_comodato === 1
      ? await this.comodatoService.generatePdf(slug, signature.contract_id)
      : null;
    const photos: SignedPhoto[] = [];
    if (signature.photo_key && signature.photo_sha256) {
      const face = await this.readStored(slug, signature.photo_key, signature.photo_mime);
      photos.push({
        label: signature.document_photo_key ? 'Foto do rosto' : 'Foto do rosto com o documento',
        hash: signature.photo_sha256,
        buffer: face.buffer,
        mime: face.mime,
      });
    }
    if (signature.document_photo_key && signature.document_photo_sha256) {
      const document = await this.readStored(slug, signature.document_photo_key, signature.document_photo_mime);
      photos.push({
        label: 'Foto do documento',
        hash: signature.document_photo_sha256,
        buffer: document.buffer,
        mime: document.mime,
      });
    }
    return buildSignedContractPdf({
      contractPdf,
      comodatoPdf,
      providerName: contract.provider_name,
      providerCnpj: contract.provider_cnpj,
      clientName: contract.client_name,
      clientDocument: contract.client_document,
      contractId: contract.id,
      token: signature.token,
      status: signature.status,
      channel: signature.channel,
      destination: signature.destination,
      signedAt: signature.status === 'signed' ? signature.reviewed_at : signature.submitted_at,
      signerIp: signature.signer_ip,
      signerUserAgent: signature.signer_user_agent,
      photos,
    });
  }

  private async removeLocal(slug: string, key: string) {
    try {
      await fs.unlink(this.localFile(slug, key));
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'ENOENT') {
        this.logger.error(
          `Falha ao remover foto antiga (slug=${slug}): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private asIso(value: Date | string | null): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }

  private affected(result: { affectedRows?: number } | Array<{ affectedRows?: number }> | null | undefined): boolean {
    if (Array.isArray(result)) return Number(result[0]?.affectedRows ?? 0) > 0;
    return Number(result?.affectedRows ?? 0) > 0;
  }

  private async logSafe(
    slug: string,
    data: {
      clientId: number;
      contractId: number;
      userId?: string;
      userName?: string;
      ipAddress?: string;
      action: string;
    },
  ) {
    try {
      await this.activityLogs.log(slug, {
        clientId: data.clientId,
        contractId: data.contractId,
        userId: data.userId,
        userName: data.userName,
        ipAddress: data.ipAddress,
        relatedObject: 'Assinatura eletronica',
        action: data.action,
      });
    } catch (error) {
      this.logger.error(
        `Falha ao gravar historico da assinatura (slug=${slug}, contractId=${data.contractId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
