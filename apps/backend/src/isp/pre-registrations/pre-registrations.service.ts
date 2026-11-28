import { randomInt } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { cpfCnpjCadastroError, digitsOnly } from '../../common/utils/cpf-cnpj.util';
import { GeocodingService } from '../../geocoding/geocoding.service';
import { isValidProviderSlugFormat } from '../../common/provider-slug';
import { assertAllowedDueDay, getAllowedDueDays } from '../company/due-days.util';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { ClientsService } from '../clients/clients.service';
import { CreateClientDto } from '../clients/dto/create-client.dto';
import { ContractsService } from '../contracts/contracts.service';
import { nasLinkedToPopSql } from '../nas/nas-pop.util';
import { servicePlanAvailableForAnyPopsSql, servicePlanAvailableForPopSql } from '../service-plans/service-plan-pop.util';
import { ApprovePreRegistrationDto } from './dto/approve-pre-registration.dto';
import { RejectPreRegistrationDto } from './dto/reject-pre-registration.dto';
import { SubmitPreRegistrationDto } from './dto/submit-pre-registration.dto';

const STATUSES = ['pending', 'approved', 'rejected'] as const;

const LIST_COLUMNS = `
  p.id, p.name, p.cpf_cnpj, p.phone, p.whatsapp, p.email,
  p.address_city, p.address_state, p.status, p.client_id, p.created_at
`;

const DETAIL_COLUMNS = `
  p.id, p.name, p.cpf_cnpj, p.person_type, p.rg, p.inscricao_estadual,
  p.email, p.phone, p.whatsapp, p.birth_date,
  p.address_street, p.address_number, p.address_complement, p.address_neighborhood,
  p.address_city, p.address_state, p.address_ibge_code, p.address_zone, p.address_zip,
  p.address_lat, p.address_lng, p.notes,
  p.service_plan_id, p.due_day, p.payment_method, p.portal_password,
  p.status, p.rejection_reason, p.client_id, p.contract_id, p.reviewed_by, p.reviewed_at,
  p.created_at, p.updated_at, u.name AS reviewed_by_name,
  sp.name AS service_plan_name, sp.price AS service_plan_price
`;

@Injectable()
export class PreRegistrationsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private clientsService: ClientsService,
    private contractsService: ContractsService,
    private activityLogs: ActivityLogsService,
    private geocoding: GeocodingService,
  ) {}

  async submit(slug: string, dto: SubmitPreRegistrationDto) {
    await this.assertProvider(slug);
    const row = this.normalize(dto);
    await this.assertCityServed(slug, dto.addressCity, row.addressCity);
    await this.assertPlanForCity(slug, row.addressCity, row.servicePlanId);
    await assertAllowedDueDay(this.dataSource, this.schema(slug), row.dueDay);
    await this.assertDocumentAvailable(slug, row.cpfDigits);
    const schema = this.schema(slug);
    const portalPassword = this.generatePortalPassword();

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`client_pre_registrations\`
        (name, cpf_cnpj, person_type, rg, inscricao_estadual, email, phone, whatsapp,
         birth_date, address_street, address_number, address_complement, address_neighborhood,
         address_city, address_state, address_ibge_code, address_zone, address_zip,
         address_lat, address_lng, notes,
         service_plan_id, due_day, payment_method, portal_password, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'carne', ?, 'pending')
      `,
      [
        row.name,
        row.cpfCnpj,
        row.personType,
        row.rg,
        row.inscricaoEstadual,
        row.email,
        row.phone,
        row.whatsapp,
        row.birthDate,
        row.addressStreet,
        row.addressNumber,
        row.addressComplement,
        row.addressNeighborhood,
        row.addressCity,
        row.addressState,
        row.addressIbgeCode,
        row.addressZone,
        row.addressZip,
        row.addressLat,
        row.addressLng,
        row.notes,
        row.servicePlanId,
        row.dueDay,
        portalPassword,
      ],
    );

    const id = Number(result?.insertId ?? result?.[0]?.insertId ?? 0);
    return {
      id,
      status: 'pending',
      username: row.cpfCnpj,
      portalPassword,
      centralPath: `/${slug}/central/login`,
    };
  }

  async locate(slug: string, query?: string) {
    await this.assertProvider(slug);
    const q = String(query || '').trim().slice(0, 200);
    if (!q) return null;
    return this.geocoding.searchAddress(q);
  }

  async options(slug: string, city?: string) {
    await this.assertProvider(slug);
    const schema = this.schema(slug);
    const dueDays = await getAllowedDueDays(this.dataSource, schema);
    const displayCity = String(city || '').trim();
    if (!displayCity) {
      return { served: false, city: '', message: null, plans: [], dueDays };
    }
    const pops = await this.popsForCity(slug, displayCity);
    if (!pops.length) {
      return {
        served: false,
        city: displayCity,
        message: this.unservedMessage(displayCity),
        plans: [],
        dueDays,
      };
    }
    const plans = await this.plansForPops(slug, pops.map((pop) => Number(pop.id)));
    return { served: true, city: displayCity, message: null, plans, dueDays };
  }

  async findAll(
    slug: string,
    filters?: { search?: string; status?: string; page?: number; limit?: number },
  ) {
    const schema = this.schema(slug);
    const page = Math.max(1, filters?.page || 1);
    const limit = Math.min(100, Math.max(1, filters?.limit || 15));
    const offset = (page - 1) * limit;
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (filters?.status && (STATUSES as readonly string[]).includes(filters.status)) {
      where.push('p.status = ?');
      params.push(filters.status);
    }

    const search = String(filters?.search || '').trim().replace(/[%_]/g, '');
    if (search) {
      where.push('(p.name LIKE ? OR p.cpf_cnpj LIKE ? OR p.phone LIKE ? OR p.whatsapp LIKE ? OR p.email LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.\`client_pre_registrations\` p WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRow?.total || 0);
    const data = await this.dataSource.query(
      `
      SELECT ${LIST_COLUMNS}
      FROM \`${schema}\`.\`client_pre_registrations\` p
      WHERE ${whereSql}
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset],
    );

    return {
      data: data.map((row: Record<string, unknown>) => this.present(row)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(slug: string, id: number) {
    const row = await this.findRow(slug, id);
    return this.present(row);
  }

  async approve(slug: string, id: number, dto: ApprovePreRegistrationDto, userId: unknown, userName?: string) {
    const current = await this.findRow(slug, id);
    if (current.status !== 'pending') {
      throw new BadRequestException('Este pre-cadastro ja foi analisado.');
    }

    const city = String(current.address_city || '');
    const planId = Number(current.service_plan_id);
    const dueDay = Number(current.due_day);
    if (!Number.isInteger(planId) || planId <= 0 || !Number.isInteger(dueDay)) {
      throw new BadRequestException('O pre-cadastro ainda nao tem plano e vencimento.');
    }

    const digits = digitsOnly(String(current.cpf_cnpj || ''));
    const existing = await this.clientsService.checkCpf(slug, digits);
    if (existing.exists) {
      throw new ConflictException('CPF/CNPJ ja pertence a um cliente. Nao e possivel aprovar.');
    }

    const schema = this.schema(slug);
    await this.assertPopServesCity(slug, dto.popId, city);
    await this.assertNasOnPop(slug, dto.nasId, dto.popId);
    const plan = await this.assertPlanForPop(slug, planId, dto.popId);
    await assertAllowedDueDay(this.dataSource, schema, dueDay);

    const sameAddress = dto.installAddressSameAsClient !== false;
    if (!sameAddress && !String(dto.installAddressStreet || '').trim()) {
      throw new BadRequestException('Informe a rua do endereco de instalacao.');
    }

    let portalPassword = String(current.portal_password || '');
    if (!/^\d{6}$/.test(portalPassword)) {
      portalPassword = this.generatePortalPassword();
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`client_pre_registrations\` SET portal_password = ? WHERE id = ? AND status = 'pending'`,
        [portalPassword, id],
      );
    }

    const paymentMethod = dto.paymentMethod === 'boleto' ? 'boleto' : 'carne';
    const reviewerId = this.reviewerId(userId);
    const client = await this.clientsService.create(
      slug,
      this.toClientDto(current),
      reviewerId ? String(reviewerId) : (null as unknown as string),
    );

    let contractId = 0;
    try {
      const contract = await this.contractsService.create(slug, {
        type: 'residencial',
        clientId: Number(client.id),
        popId: dto.popId,
        nasId: dto.nasId,
        servicePlanId: planId,
        pppoeUsername: dto.pppoeUsername.trim(),
        pppoePassword: dto.pppoePassword.trim(),
        portalPassword,
        macAddress: dto.macAddress,
        price: Number(plan.price),
        paymentMethod,
        paymentType: paymentMethod,
        paymentAccountId: dto.paymentAccountId,
        dueDay,
        startDate: this.todayFortaleza(),
        installAddressSameAsClient: sameAddress,
        installAddressStreet: sameAddress ? undefined : dto.installAddressStreet,
        installAddressNumber: sameAddress ? undefined : dto.installAddressNumber,
        installAddressComplement: sameAddress ? undefined : dto.installAddressComplement,
        installAddressNeighborhood: sameAddress ? undefined : dto.installAddressNeighborhood,
        installAddressCity: sameAddress ? undefined : dto.installAddressCity,
        installAddressState: sameAddress ? undefined : dto.installAddressState,
        installAddressIbgeCode: sameAddress ? undefined : dto.installAddressIbgeCode,
        installAddressZone: sameAddress ? undefined : dto.installAddressZone,
        installAddressZip: sameAddress ? undefined : dto.installAddressZip,
        installAddressLat: dto.installAddressLat ?? this.coordFromRow(current.address_lat, -90, 90) ?? undefined,
        installAddressLng: dto.installAddressLng ?? this.coordFromRow(current.address_lng, -180, 180) ?? undefined,
        osNotes: current.notes ? String(current.notes) : undefined,
      }, reviewerId ? String(reviewerId) : undefined);
      contractId = Number(contract.id);
    } catch (error) {
      try {
        await this.clientsService.remove(slug, Number(client.id));
      } catch {
        /* o cliente fica cancelavel pela tela se o contrato nao nasceu */
      }
      throw error;
    }

    const updated = await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`client_pre_registrations\`
      SET status = 'approved', client_id = ?, contract_id = ?, payment_method = ?,
          reviewed_by = ?, reviewed_at = NOW(), rejection_reason = NULL
      WHERE id = ? AND status = 'pending'
      `,
      [client.id, contractId, paymentMethod, reviewerId, id],
    );

    if (!this.affectedRows(updated)) {
      throw new ConflictException('Este pre-cadastro ja foi analisado.');
    }

    try {
      await this.activityLogs.log(slug, {
        clientId: client.id,
        contractId,
        userId: reviewerId ? String(reviewerId) : undefined,
        userName: userName || undefined,
        relatedObject: `Pre-cadastro #${id}`,
        action: 'Cliente e contrato criados a partir do pre-cadastro',
      });
    } catch {
      /* o cliente e o contrato ja existem; a falha do historico nao desfaz a aprovacao */
    }

    return { id, status: 'approved', client_id: Number(client.id), contract_id: contractId };
  }

  async reject(slug: string, id: number, dto: RejectPreRegistrationDto, userId: unknown) {
    await this.findRow(slug, id);
    const schema = this.schema(slug);
    const reason = String(dto.reason || '').trim().slice(0, 500) || null;
    const reviewerId = this.reviewerId(userId);
    const updated = await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`client_pre_registrations\`
      SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
      WHERE id = ? AND status = 'pending'
      `,
      [reason, reviewerId, id],
    );

    if (!this.affectedRows(updated)) {
      throw new BadRequestException('Este pre-cadastro ja foi analisado.');
    }

    return this.findOne(slug, id);
  }

  async update(slug: string, id: number, dto: SubmitPreRegistrationDto) {
    const current = await this.findRow(slug, id);
    if (current.status !== 'pending') {
      throw new BadRequestException('So e possivel editar um pre-cadastro pendente.');
    }

    const row = this.normalize(dto);
    await this.assertCityServed(slug, dto.addressCity, row.addressCity);
    await this.assertPlanForCity(slug, row.addressCity, row.servicePlanId);
    await assertAllowedDueDay(this.dataSource, this.schema(slug), row.dueDay);
    await this.assertDocumentAvailable(slug, row.cpfDigits, id);
    const schema = this.schema(slug);
    const updated = await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`client_pre_registrations\`
      SET name = ?, cpf_cnpj = ?, person_type = ?, rg = ?, inscricao_estadual = ?,
          email = ?, phone = ?, whatsapp = ?, birth_date = ?,
          address_street = ?, address_number = ?, address_complement = ?,
          address_neighborhood = ?, address_city = ?, address_state = ?,
          address_ibge_code = ?, address_zone = ?, address_zip = ?,
          address_lat = ?, address_lng = ?, notes = ?,
          service_plan_id = ?, due_day = ?
      WHERE id = ? AND status = 'pending'
      `,
      [
        row.name,
        row.cpfCnpj,
        row.personType,
        row.rg,
        row.inscricaoEstadual,
        row.email,
        row.phone,
        row.whatsapp,
        row.birthDate,
        row.addressStreet,
        row.addressNumber,
        row.addressComplement,
        row.addressNeighborhood,
        row.addressCity,
        row.addressState,
        row.addressIbgeCode,
        row.addressZone,
        row.addressZip,
        row.addressLat,
        row.addressLng,
        row.notes,
        row.servicePlanId,
        row.dueDay,
        id,
      ],
    );

    if (!this.affectedRows(updated)) {
      throw new BadRequestException('So e possivel editar um pre-cadastro pendente.');
    }

    return this.findOne(slug, id);
  }

  private async assertProvider(slug: string) {
    if (!isValidProviderSlugFormat(slug)) {
      throw new NotFoundException('Provedor nao encontrado');
    }
    const [provider] = await this.dataSource.query(
      `
      SELECT p.slug
      FROM provix_core.providers p
      WHERE p.slug = ? AND p.status IN ('active', 'trial')
      LIMIT 1
      `,
      [slug],
    );
    if (!provider) throw new NotFoundException('Provedor nao encontrado');
  }

  private async assertDocumentAvailable(slug: string, digits: string, exceptId?: number) {
    const existing = await this.clientsService.checkCpf(slug, digits);
    if (existing.exists) {
      throw new ConflictException('CPF/CNPJ ja cadastrado.');
    }

    const schema = this.schema(slug);
    const params: unknown[] = [digits];
    let exceptSql = '';
    if (exceptId) {
      exceptSql = ' AND p.id <> ?';
      params.push(exceptId);
    }
    const [pending] = await this.dataSource.query(
      `
      SELECT p.id
      FROM \`${schema}\`.\`client_pre_registrations\` p
      WHERE p.status = 'pending'
        AND REPLACE(REPLACE(REPLACE(p.cpf_cnpj, '.', ''), '-', ''), '/', '') = ?
        ${exceptSql}
      LIMIT 1
      `,
      params,
    );
    if (pending) {
      throw new ConflictException('Ja existe um pre-cadastro pendente com este CPF/CNPJ.');
    }
  }

  private async findRow(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `
      SELECT ${DETAIL_COLUMNS}
      FROM \`${schema}\`.\`client_pre_registrations\` p
      LEFT JOIN \`${schema}\`.\`isp_users\` u ON u.id = p.reviewed_by
      LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = p.service_plan_id
      WHERE p.id = ?
      LIMIT 1
      `,
      [id],
    );
    if (!row) throw new NotFoundException('Pre-cadastro nao encontrado');
    return row as Record<string, unknown>;
  }

  private toClientDto(row: Record<string, unknown>): CreateClientDto {
    const personType = this.resolvePersonType(
      row.person_type ? String(row.person_type) : undefined,
      String(row.cpf_cnpj || ''),
    );
    return {
      name: String(row.name || ''),
      cpfCnpj: String(row.cpf_cnpj || ''),
      personType: personType || undefined,
      rg: row.rg ? String(row.rg) : undefined,
      inscricaoEstadual: personType === 'pj' && row.inscricao_estadual
        ? String(row.inscricao_estadual)
        : undefined,
      email: row.email ? String(row.email) : undefined,
      phone: row.phone ? String(row.phone) : undefined,
      whatsapp: row.whatsapp ? String(row.whatsapp) : undefined,
      birthDate: this.dateOnly(row.birth_date) || undefined,
      addressStreet: row.address_street ? String(row.address_street) : undefined,
      addressNumber: row.address_number ? String(row.address_number) : undefined,
      addressComplement: row.address_complement ? String(row.address_complement) : undefined,
      addressNeighborhood: row.address_neighborhood ? String(row.address_neighborhood) : undefined,
      addressCity: row.address_city ? String(row.address_city) : undefined,
      addressState: row.address_state ? String(row.address_state) : undefined,
      addressIbgeCode: row.address_ibge_code ? String(row.address_ibge_code) : undefined,
      addressZone: row.address_zone === 'urbana' || row.address_zone === 'rural'
        ? row.address_zone
        : undefined,
      addressZip: row.address_zip ? String(row.address_zip) : undefined,
      addressLat: this.coordFromRow(row.address_lat, -90, 90) ?? undefined,
      addressLng: this.coordFromRow(row.address_lng, -180, 180) ?? undefined,
      notes: row.notes ? String(row.notes) : undefined,
    };
  }

  private normalize(dto: SubmitPreRegistrationDto) {
    const documentError = cpfCnpjCadastroError(dto.cpfCnpj, true);
    if (documentError) throw new BadRequestException(documentError);

    const cpfDigits = digitsOnly(dto.cpfCnpj);
    const personType = this.resolvePersonType(dto.personType, cpfDigits);
    const name = this.upper(dto.name);
    if (!name || name.length < 3) {
      throw new BadRequestException('Preencha o campo Nome.');
    }

    return {
      name,
      cpfDigits,
      cpfCnpj: this.formatDocument(cpfDigits),
      personType,
      rg: this.normalizeRg(dto.rg),
      inscricaoEstadual: personType === 'pj' ? this.normalizeInscricaoEstadual(dto.inscricaoEstadual) : null,
      email: this.clean(dto.email, 180),
      phone: this.clean(dto.phone, 20),
      whatsapp: this.clean(dto.whatsapp, 20),
      birthDate: dto.birthDate ? String(dto.birthDate).slice(0, 10) : null,
      addressStreet: this.upper(dto.addressStreet) || (() => { throw new BadRequestException('Preencha a rua.'); })(),
      addressNumber: this.upper(dto.addressNumber),
      addressComplement: this.upper(dto.addressComplement),
      addressNeighborhood: this.upper(dto.addressNeighborhood),
      addressCity: this.upper(dto.addressCity) || (() => { throw new BadRequestException('Preencha a cidade.'); })(),
      addressState: this.upper(dto.addressState)?.slice(0, 2) || null,
      addressIbgeCode: this.clean(dto.addressIbgeCode, 7),
      addressZone: dto.addressZone === 'urbana' || dto.addressZone === 'rural' ? dto.addressZone : null,
      addressZip: this.normalizeAddressZip(dto.addressZip),
      addressLat: this.coord(dto.addressLat, -90, 90),
      addressLng: this.coord(dto.addressLng, -180, 180),
      notes: this.upper(dto.notes)?.slice(0, 2000) || null,
      servicePlanId: Number(dto.servicePlanId),
      dueDay: Number(dto.dueDay),
    };
  }

  private coord(value: number | undefined, min: number, max: number): number | null {
    if (value == null) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) {
      throw new BadRequestException('Localizacao invalida.');
    }
    return Math.round(n * 1e7) / 1e7;
  }

  private coordFromRow(value: unknown, min: number, max: number): number | null {
    if (value == null || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
  }

  private resolvePersonType(personType: string | undefined, cpfCnpj: string): 'pf' | 'pj' | 'uso_proprio' | null {
    if (personType === 'pf' || personType === 'pj' || personType === 'uso_proprio') return personType;
    const digits = digitsOnly(cpfCnpj);
    if (digits.length === 11) return 'pf';
    if (digits.length === 14) return 'pj';
    return null;
  }

  private formatDocument(digits: string): string {
    if (digits.length === 11) {
      return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    }
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }

  private normalizeAddressZip(value?: string | null): string {
    const digits = digitsOnly(value);
    if (digits.length !== 8) {
      throw new BadRequestException('CEP invalido. Informe 8 numeros, no formato 00000-000.');
    }
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }

  private normalizeInscricaoEstadual(value?: string | null): string | null {
    const digits = digitsOnly(value);
    return digits ? digits.slice(0, 14) : null;
  }

  private normalizeRg(value?: string | null): string | null {
    const text = String(value || '').trim().replace(/\s+/g, ' ');
    return text ? text.slice(0, 30) : null;
  }

  private upper(value?: string | null): string | null {
    const text = String(value || '').trim().toLocaleUpperCase('pt-BR');
    return text || null;
  }

  private clean(value: string | null | undefined, max: number): string | null {
    const text = String(value || '').trim();
    return text ? text.slice(0, max) : null;
  }

  private affectedRows(result: { affectedRows?: number } | Array<{ affectedRows?: number }> | null | undefined): number {
    if (Array.isArray(result)) return Number(result[0]?.affectedRows ?? 0);
    return Number(result?.affectedRows ?? 0);
  }

  private reviewerId(userId: unknown): number | null {
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) return null;
    return id;
  }

  private dateOnly(value: unknown): string | null {
    if (!value) return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const year = value.getUTCFullYear();
      const month = String(value.getUTCMonth() + 1).padStart(2, '0');
      const day = String(value.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
  }

  private present(row: Record<string, unknown>) {
    return {
      ...row,
      birth_date: this.dateOnly(row.birth_date),
    };
  }

  private unservedMessage(city: string) {
    return `Infelizmente não atendemos a ${city}.`;
  }

  private cityKey(value: unknown): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleUpperCase('pt-BR');
  }

  private async popsForCity(slug: string, city: string) {
    const schema = this.schema(slug);
    const key = this.cityKey(city);
    if (!key) return [] as Array<{ id: number; city: string }>;
    const pops = await this.dataSource.query(
      `SELECT id, city FROM \`${schema}\`.\`pops\` WHERE city IS NOT NULL AND TRIM(city) <> ''`,
    );
    return (pops as Array<{ id: number; city: string }>).filter((pop) => this.cityKey(pop.city) === key);
  }

  private async assertCityServed(slug: string, displayCity: string | undefined, storedCity: string | null) {
    const label = String(displayCity || storedCity || '').trim();
    const pops = await this.popsForCity(slug, label);
    if (!pops.length) {
      throw new BadRequestException(this.unservedMessage(label || 'esta cidade'));
    }
    return pops;
  }

  private async plansForPops(slug: string, popIds: number[]) {
    const schema = this.schema(slug);
    if (!popIds.length) return [];
    const available = servicePlanAvailableForAnyPopsSql(schema, 'sp', popIds.length);
    return this.dataSource.query(
      `
      SELECT sp.id, sp.name, sp.download_mbps, sp.upload_mbps, sp.price
      FROM \`${schema}\`.\`service_plans\` sp
      WHERE sp.is_active = 1 AND ${available}
      ORDER BY sp.price ASC, sp.name ASC
      `,
      popIds,
    );
  }

  private async assertPlanForCity(slug: string, city: string | null, planId: number) {
    const pops = await this.popsForCity(slug, String(city || ''));
    const plans = await this.plansForPops(slug, pops.map((pop) => Number(pop.id)));
    const plan = (plans as Array<{ id: number }>).find((item) => Number(item.id) === planId);
    if (!plan) throw new BadRequestException('O plano escolhido nao esta disponivel nesta cidade.');
    return plan;
  }

  private async assertPopServesCity(slug: string, popId: number, city: string) {
    const schema = this.schema(slug);
    const [pop] = await this.dataSource.query(
      `SELECT id, city FROM \`${schema}\`.\`pops\` WHERE id = ? LIMIT 1`,
      [popId],
    );
    if (!pop || this.cityKey(pop.city) !== this.cityKey(city)) {
      throw new BadRequestException('O POP escolhido nao atende a cidade deste pre-cadastro.');
    }
  }

  private async assertNasOnPop(slug: string, nasId: number, popId: number) {
    const schema = this.schema(slug);
    const linked = nasLinkedToPopSql(schema, 'n');
    const [nas] = await this.dataSource.query(
      `SELECT n.id FROM \`${schema}\`.\`nas\` n WHERE n.id = ? AND ${linked} LIMIT 1`,
      [nasId, popId, popId],
    );
    if (!nas) throw new BadRequestException('O NAS escolhido nao pertence ao POP.');
  }

  private async assertPlanForPop(slug: string, planId: number, popId: number) {
    const schema = this.schema(slug);
    const available = servicePlanAvailableForPopSql(schema, 'sp');
    const [plan] = await this.dataSource.query(
      `
      SELECT sp.id, sp.name, sp.price
      FROM \`${schema}\`.\`service_plans\` sp
      WHERE sp.id = ? AND sp.is_active = 1 AND ${available}
      LIMIT 1
      `,
      [planId, popId],
    );
    if (!plan) throw new BadRequestException('O plano escolhido nao esta disponivel no POP selecionado.');
    return plan as { id: number; name: string; price: string | number };
  }

  private generatePortalPassword() {
    return String(randomInt(0, 1000000)).padStart(6, '0');
  }

  private todayFortaleza() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date());
  }

  private schema(slug: string) {
    if (!isValidProviderSlugFormat(slug)) {
      throw new NotFoundException('Provedor nao encontrado');
    }
    return `provix_isp_${slug}`;
  }
}
