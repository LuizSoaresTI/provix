import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateServicePlanDto } from './dto/create-service-plan.dto';
import { UpdateServicePlanDto } from './dto/update-service-plan.dto';
import { servicePlanAvailableForPopSql } from './service-plan-pop.util';

@Injectable()
export class ServicePlansService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAll(providerSlug: string, includeInactive = false) {
    const schema = `provix_isp_${providerSlug}`;
    const activeFilter = includeInactive ? '' : 'WHERE is_active = 1';
    return this.dataSource.query(
      `SELECT id, name, description, download_mbps, upload_mbps, price, mikrotik_profile, contract_template, promo_enabled, promo_price, promo_months, early_payment_discount, is_active, created_at, updated_at FROM \`${schema}\`.\`service_plans\` ${activeFilter} ORDER BY price ASC`,
    );
  }

  async findByPop(providerSlug: string, popId: number) {
    const schema = `provix_isp_${providerSlug}`;
    const [pop] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`pops\` WHERE id = ? LIMIT 1`,
      [popId],
    );
    if (!pop) throw new NotFoundException('POP nao encontrado');

    return this.dataSource.query(
      `SELECT sp.id, sp.name, sp.description, sp.download_mbps, sp.upload_mbps, sp.price,
              sp.mikrotik_profile, sp.promo_enabled, sp.promo_price, sp.promo_months,
              sp.early_payment_discount, sp.is_active
       FROM \`${schema}\`.\`service_plans\` sp
       WHERE sp.is_active = 1
         AND ${servicePlanAvailableForPopSql(schema, 'sp')}
       ORDER BY sp.price ASC`,
      [popId],
    );
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [plan] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`service_plans\` WHERE id = ?`, [id]);
    if (!plan) throw new NotFoundException('Plano não encontrado');
    const links = await this.dataSource.query(
      `SELECT pop_id FROM \`${schema}\`.\`service_plan_pops\` WHERE service_plan_id = ? ORDER BY pop_id ASC`,
      [id],
    );
    plan.pop_ids = links.map((row: { pop_id: number }) => Number(row.pop_id));
    return plan;
  }

  async create(providerSlug: string, dto: CreateServicePlanDto) {
    const schema = `provix_isp_${providerSlug}`;
    if (dto.promoEnabled) {
      if (!dto.promoPrice || !dto.promoMonths) throw new BadRequestException('Promoção ativada exige valor promocional e duração em meses.');
      if (dto.promoPrice >= dto.price) throw new BadRequestException('Valor promocional deve ser menor que o valor normal.');
    }

    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`service_plans\` (name, description, download_mbps, upload_mbps, price, promo_enabled, promo_price, promo_months, mikrotik_profile, early_payment_discount, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [dto.name, dto.description || null, dto.downloadMbps, dto.uploadMbps, dto.price, dto.promoEnabled ? 1 : 0, dto.promoEnabled ? dto.promoPrice : null, dto.promoEnabled ? dto.promoMonths : null, dto.mikrotikProfile?.trim() || null, dto.earlyPaymentDiscount ?? null]
    );
    const planId = result.insertId;
    if (dto.popIds !== undefined) {
      await this.syncPopLinks(providerSlug, planId, dto.popIds);
    }
    return this.findOne(providerSlug, planId);
  }

  async update(providerSlug: string, id: number, dto: UpdateServicePlanDto) {
    const schema = `provix_isp_${providerSlug}`;
    const existing = await this.findOne(providerSlug, id);

    const finalPrice = dto.price ?? +existing.price;
    const finalPromoEnabled = dto.promoEnabled ?? !!existing.promo_enabled;
    const finalPromoPrice = dto.promoPrice ?? +existing.promo_price;

    if (finalPromoEnabled) {
      if (!finalPromoPrice || !(dto.promoMonths ?? existing.promo_months)) throw new BadRequestException('Promoção ativada exige valor promocional e duração em meses.');
      if (finalPromoPrice >= finalPrice) throw new BadRequestException('Valor promocional deve ser menor que o valor normal.');
    }

    const fields: string[] = [];
    const values: any[] = [];
    if (dto.name) { fields.push('name = ?'); values.push(dto.name); }
    if (dto.description !== undefined) { fields.push('description = ?'); values.push(dto.description); }
    if (dto.downloadMbps !== undefined) { fields.push('download_mbps = ?'); values.push(dto.downloadMbps); }
    if (dto.uploadMbps !== undefined) { fields.push('upload_mbps = ?'); values.push(dto.uploadMbps); }
    if (dto.price !== undefined) { fields.push('price = ?'); values.push(dto.price); }
    if (dto.promoEnabled !== undefined) { fields.push('promo_enabled = ?'); values.push(dto.promoEnabled ? 1 : 0); }
    if (dto.promoPrice !== undefined) { fields.push('promo_price = ?'); values.push(dto.promoPrice); }
    if (dto.promoMonths !== undefined) { fields.push('promo_months = ?'); values.push(dto.promoMonths); }
    if (dto.mikrotikProfile !== undefined) { fields.push('mikrotik_profile = ?'); values.push(dto.mikrotikProfile?.trim() || null); }
    if (dto.earlyPaymentDiscount !== undefined) { fields.push('early_payment_discount = ?'); values.push(dto.earlyPaymentDiscount || null); }
    if (fields.length > 0) { values.push(id); await this.dataSource.query(`UPDATE \`${schema}\`.\`service_plans\` SET ${fields.join(', ')} WHERE id = ?`, values); }
    if (dto.popIds !== undefined) {
      await this.syncPopLinks(providerSlug, id, dto.popIds);
    }
    return this.findOne(providerSlug, id);
  }

  async toggleStatus(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    const plan = await this.findOne(providerSlug, id);
    await this.dataSource.query(`UPDATE \`${schema}\`.\`service_plans\` SET is_active = ? WHERE id = ?`, [plan.is_active ? 0 : 1, id]);
    return this.findOne(providerSlug, id);
  }

  async remove(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    await this.findOne(providerSlug, id);

    const [vinculos] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.\`contracts\` WHERE service_plan_id = ?`,
      [id],
    );
    if (Number(vinculos?.total) > 0) {
      throw new BadRequestException(
        'Plano vinculado a contratos. Nao e possivel desativar — mantenha inativo ou altere os contratos.',
      );
    }

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`service_plans\` SET is_active = 0, updated_at = NOW() WHERE id = ?`,
      [id],
    );
    return { message: 'Plano desativado com sucesso' };
  }

  getPriceForMonth(
    plan: { price: number; promo_enabled: number; promo_price: number; promo_months: number },
    contractStartDate: Date,
    referenceMonth: string,
  ): number {
    if (!plan.promo_enabled || !plan.promo_price || !plan.promo_months) {
      return Number(plan.price);
    }
    const start = new Date(contractStartDate);
    const [year, month] = referenceMonth.split('-').map(Number);
    const ref = new Date(year, month - 1, 1);
    const monthsDiff = (ref.getFullYear() - start.getFullYear()) * 12 + (ref.getMonth() - start.getMonth());
    if (monthsDiff < plan.promo_months) return Number(plan.promo_price);
    return Number(plan.price);
  }

  private async syncPopLinks(providerSlug: string, planId: number, popIds: number[]) {
    const schema = `provix_isp_${providerSlug}`;
    const unique = [
      ...new Set(
        (popIds || [])
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];

    if (unique.length > 0) {
      const placeholders = unique.map(() => '?').join(',');
      const rows = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.\`pops\` WHERE id IN (${placeholders})`,
        unique,
      );
      if (rows.length !== unique.length) {
        throw new BadRequestException('Um ou mais POPs nao foram encontrados');
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `DELETE FROM \`${schema}\`.\`service_plan_pops\` WHERE service_plan_id = ?`,
        [planId],
      );
      for (const popId of unique) {
        await manager.query(
          `INSERT INTO \`${schema}\`.\`service_plan_pops\` (service_plan_id, pop_id) VALUES (?, ?)`,
          [planId, popId],
        );
      }
    });
  }
}
