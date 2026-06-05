import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { getUploadsDir } from '../../../common/paths';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';

const ALLOWED_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

@Injectable()
export class DocumentsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private getUploadDir(slug: string): string {
    return getUploadsDir(slug, 'documentos');
  }

  private getFileUrl(slug: string, filename: string): string {
    return `/uploads/${slug}/documentos/${filename}`;
  }

  async findAll(slug: string, clientId: string) {
    const s = this.schema(slug);
    return this.dataSource.query(
      `SELECT
        d.*,
        u.name AS uploaded_by_name,
        sp.name AS plan_name
      FROM \`${s}\`.client_documents d
      LEFT JOIN \`${s}\`.isp_users u ON u.id = d.uploaded_by
      LEFT JOIN \`${s}\`.contracts ct ON ct.id = d.contract_id
      LEFT JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE d.client_id = ?
      ORDER BY d.created_at DESC`,
      [clientId],
    );
  }

  async upload(
    slug: string,
    clientId: string,
    contractId: string | null,
    description: string | null,
    file: Express.Multer.File,
    userId?: string,
    userName?: string,
    ipAddress?: string,
  ) {
    if (!file) throw new BadRequestException('Arquivo obrigatorio');
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Arquivo excede o limite de 10MB');
    }
    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      throw new BadRequestException('Tipo de arquivo nao permitido');
    }

    const uploadDir = this.getUploadDir(slug);
    fs.mkdirSync(uploadDir, { recursive: true });

    const ext = path.extname(file.originalname);
    const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`;
    const filepath = path.join(uploadDir, uniqueName);

    fs.writeFileSync(filepath, file.buffer);

    const fileurl = this.getFileUrl(slug, uniqueName);
    const s = this.schema(slug);

    const result = await this.dataSource.query(
      `INSERT INTO \`${s}\`.client_documents
        (client_id, contract_id, filename, filepath, fileurl, filetype, filesize, description, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        clientId,
        contractId || null,
        file.originalname,
        filepath,
        fileurl,
        file.mimetype,
        file.size,
        description || null,
        userId || null,
      ],
    );

    await this.activityLogsService.log(slug, {
      clientId,
      contractId: contractId || undefined,
      application: 'provix',
      userId,
      userName: userName || 'Sistema',
      relatedObject: `Documento: ${file.originalname}`,
      action: `Documento "${file.originalname}" cadastrado${description ? ` — ${description}` : ''}`,
      ipAddress,
    });

    return { id: result.insertId, fileurl, message: 'Documento salvo com sucesso' };
  }

  async remove(slug: string, id: number) {
    const s = this.schema(slug);
    const [doc] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.client_documents WHERE id = ?`,
      [id],
    );
    if (!doc) throw new NotFoundException('Documento nao encontrado');

    if (fs.existsSync(doc.filepath)) {
      fs.unlinkSync(doc.filepath);
    }

    await this.dataSource.query(
      `DELETE FROM \`${s}\`.client_documents WHERE id = ?`,
      [id],
    );

    return { message: 'Documento removido' };
  }
}
