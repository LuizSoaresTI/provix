import { createHash } from 'crypto';
import { Readable } from 'stream';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lerBoletoPdf, BoletoPdfLido } from './boleto-pdf';
import { buildStorageKey, validarChave, validarSlug } from './storage-key';
import { StorageDesligadoError, StorageError } from './storage.error';

export interface StoragePutResult {
  key: string;
  sha256: string;
  sizeBytes: number;
}

function ausente(err: unknown): boolean {
  const erro = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return erro?.name === 'NotFound' || erro?.name === 'NoSuchKey' || erro?.$metadata?.httpStatusCode === 404;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;
  private bucket = '';
  private enabled = false;
  private configured = false;
  private todos = false;
  private provedores = new Set<string>();
  private accessKeyId = '';
  private secretAccessKey = '';
  private avisou = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    this.lerConfiguracao();
    if (!this.operacional) this.avisarDesligado();
  }

  isEnabledFor(providerSlug: string): boolean {
    this.lerConfiguracao();
    if (!this.operacional || !validarSlug(providerSlug)) return false;
    if (this.todos) return true;
    return this.provedores.has(providerSlug);
  }

  buildKey(
    providerSlug: string,
    tipo: string,
    id: number | string,
    data: Date,
    extensao: string,
    sufixo?: string,
  ): string {
    return buildStorageKey(providerSlug, tipo, id, data, extensao, sufixo);
  }

  lerBoletoPdf(valor: string | null | undefined): BoletoPdfLido {
    return lerBoletoPdf(valor);
  }

  async put(key: string, buffer: Buffer, contentType: string): Promise<StoragePutResult> {
    this.exigirLigado();
    this.exigirChave(key);
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new StorageError('conteudo vazio');
    const tipo = String(contentType || '').trim().toLowerCase();
    if (!tipo || tipo.length > 100 || /[\r\n]/.test(tipo)) throw new StorageError('content-type invalido');
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    await this.enviar(key, 'put', () =>
      this.cliente().send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: tipo,
          ContentLength: buffer.length,
        }),
      ),
    );
    const head = await this.enviar(key, 'head', () =>
      this.cliente().send(new HeadObjectCommand({ Bucket: this.bucket, Key: key })),
    );
    if (head.ContentLength !== buffer.length) {
      this.logger.error(`storage head tamanho key=${key} esperado=${buffer.length} obtido=${head.ContentLength ?? 'nulo'}`);
      throw new StorageError('storage tamanho divergente');
    }
    return { key, sha256, sizeBytes: buffer.length };
  }

  async get(key: string): Promise<Buffer> {
    this.exigirLigado();
    this.exigirChave(key);
    const saida = await this.enviar(key, 'get', () =>
      this.cliente().send(new GetObjectCommand({ Bucket: this.bucket, Key: key })),
    );
    if (!saida.Body || typeof saida.Body.transformToByteArray !== 'function') {
      throw new StorageError('storage resposta vazia');
    }
    const bytes = await saida.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async getStream(key: string): Promise<Readable> {
    this.exigirLigado();
    this.exigirChave(key);
    const saida = await this.enviar(key, 'get', () =>
      this.cliente().send(new GetObjectCommand({ Bucket: this.bucket, Key: key })),
    );
    const corpo = saida.Body as Readable | undefined;
    if (!corpo || typeof corpo.pipe !== 'function') throw new StorageError('storage resposta vazia');
    return corpo;
  }

  async exists(key: string): Promise<boolean> {
    this.exigirLigado();
    this.exigirChave(key);
    try {
      await this.cliente().send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (err) {
      if (ausente(err)) return false;
      this.registrar('head', key, err);
      throw new StorageError('storage head falhou');
    }
  }

  async verify(key: string, sha256: string): Promise<boolean> {
    this.exigirLigado();
    this.exigirChave(key);
    if (!/^[a-f0-9]{64}$/.test(String(sha256 || ''))) throw new StorageError('sha256 invalido');
    const buffer = await this.get(key);
    return createHash('sha256').update(buffer).digest('hex') === sha256;
  }

  private get operacional(): boolean {
    return this.enabled && this.configured && this.client != null;
  }

  private lerConfiguracao(): void {
    if (this.client || this.avisou) return;
    const ligado = /^(true|1|sim)$/i.test(String(this.config.get<string>('STORAGE_ENABLED') || ''));
    const lista = String(this.config.get<string>('STORAGE_PROVIDERS') || '').trim();
    this.enabled = ligado;
    this.todos = lista === '*';
    this.provedores = new Set(
      lista
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item && item !== '*'),
    );
    const endpoint = String(this.config.get<string>('S3_ENDPOINT') || '').trim();
    const region = String(this.config.get<string>('S3_REGION') || '').trim();
    const bucket = String(this.config.get<string>('S3_BUCKET') || '').trim();
    const accessKeyId = String(this.config.get<string>('S3_ACCESS_KEY_ID') || '').trim();
    const secretAccessKey = String(this.config.get<string>('S3_SECRET_ACCESS_KEY') || '').trim();
    const pathStyle = /^(true|1|sim)$/i.test(String(this.config.get<string>('S3_FORCE_PATH_STYLE') || ''));
    this.configured = Boolean(endpoint && region && bucket && accessKeyId && secretAccessKey);
    if (!ligado || !this.configured) return;
    this.bucket = bucket;
    this.accessKeyId = accessKeyId;
    this.secretAccessKey = secretAccessKey;
    this.client = new S3Client({
      endpoint,
      region,
      forcePathStyle: pathStyle,
      credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 2,
      requestHandler: new NodeHttpHandler({
        connectionTimeout: 2000,
        requestTimeout: 15000,
      }),
    });
  }

  private avisarDesligado(): void {
    if (this.avisou) return;
    this.avisou = true;
    this.logger.warn('Storage desligado');
  }

  private exigirLigado(): void {
    this.lerConfiguracao();
    if (!this.operacional) {
      this.avisarDesligado();
      throw new StorageDesligadoError();
    }
  }

  private exigirChave(key: string): void {
    if (!validarChave(key)) throw new StorageError('chave invalida');
  }

  private cliente(): S3Client {
    if (!this.client) throw new StorageDesligadoError();
    return this.client;
  }

  private async enviar<T>(key: string, op: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      this.registrar(op, key, err);
      throw new StorageError(`storage ${op} falhou`);
    }
  }

  private registrar(op: string, key: string, err: unknown): void {
    const nome = err instanceof Error ? err.name : 'Error';
    const texto = err instanceof Error ? err.message : 'erro';
    this.logger.error(`storage ${op} key=${key} ${nome} ${this.limpar(texto)}`);
  }

  private limpar(texto: string): string {
    let saida = texto;
    if (this.accessKeyId) saida = saida.split(this.accessKeyId).join('[redigido]');
    if (this.secretAccessKey) saida = saida.split(this.secretAccessKey).join('[redigido]');
    return saida.slice(0, 180);
  }
}
