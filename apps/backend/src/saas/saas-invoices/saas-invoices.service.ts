import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SaasInvoice } from './saas-invoice.entity';
import { GenerateSaasInvoiceDto } from './dto/generate-saas-invoice.dto';
import { PaySaasInvoiceDto } from './dto/pay-saas-invoice.dto';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class SaasInvoicesService {
  constructor(@InjectRepository(SaasInvoice) private repo: Repository<SaasInvoice>) {}

  async findAll(filters?: { providerId?: string; status?: string; referenceMonth?: string; page?: number; limit?: number }) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const qb = this.repo.createQueryBuilder('i').leftJoinAndSelect('i.provider', 'p').orderBy('i.due_date', 'DESC');
    if (filters?.providerId) qb.andWhere('i.provider_id = :pid', { pid: filters.providerId });
    if (filters?.status) qb.andWhere('i.status = :s', { s: filters.status });
    if (filters?.referenceMonth) qb.andWhere('i.reference_month = :rm', { rm: filters.referenceMonth });
    const [data, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string) {
    const inv = await this.repo.findOne({ where: { id } });
    if (!inv) throw new NotFoundException('Fatura SaaS não encontrada');
    return inv;
  }

  async getSaasStats() {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const qb = this.repo.createQueryBuilder('i').where('i.reference_month = :m', { m: currentMonth });
    const all = await qb.getMany();
    const totalInvoiced = all.reduce((s, i) => s + +i.amount, 0);
    const totalPaid = all.filter(i => i.status === 'paid').reduce((s, i) => s + +i.amount, 0);
    const totalPending = all.filter(i => i.status === 'pending').reduce((s, i) => s + +i.amount, 0);
    const totalOverdue = all.filter(i => i.status === 'overdue').reduce((s, i) => s + +i.amount, 0);
    return { currentMonth, totalInvoiced, totalPaid, totalPending, totalOverdue, countPaid: all.filter(i => i.status === 'paid').length, countPending: all.filter(i => i.status === 'pending').length, countOverdue: all.filter(i => i.status === 'overdue').length, countCancelled: all.filter(i => i.status === 'cancelled').length };
  }

  async generate(dto: GenerateSaasInvoiceDto) {
    const existing = await this.repo.findOne({ where: { provider_id: dto.providerId, reference_month: dto.referenceMonth } });
    if (existing) throw new ConflictException('Fatura já existe para este provedor neste mês');
    const inv = this.repo.create({ id: uuidv4(), provider_id: dto.providerId, reference_month: dto.referenceMonth, amount: dto.amount, due_date: dto.dueDate, status: 'pending', notes: dto.notes || null });
    return this.repo.save(inv);
  }

  async pay(id: string, dto: PaySaasInvoiceDto) {
    const inv = await this.findOne(id);
    if (inv.status === 'cancelled') throw new BadRequestException('Fatura cancelada');
    if (inv.status === 'paid') throw new ConflictException('Fatura já paga');
    inv.status = 'paid';
    inv.paid_at = new Date(dto.paidAt);
    inv.payment_method = dto.paymentMethod;
    if (dto.notes) inv.notes = dto.notes;
    return this.repo.save(inv);
  }

  async cancel(id: string) {
    const inv = await this.findOne(id);
    if (inv.status === 'paid') throw new BadRequestException('Fatura paga não pode ser cancelada');
    inv.status = 'cancelled';
    return this.repo.save(inv);
  }
}
