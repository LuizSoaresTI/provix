import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateFinancingDto } from './dto/create-financing.dto';
import { PayInstallmentDto } from './dto/pay-installment.dto';

type PriceInstallment = {
  installmentNumber: number;
  dueDate: string;
  principalAmount: number;
  interestAmount: number;
  totalAmount: number;
  remainingBalance: number;
};

@Injectable()
export class FinancingService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  /** Sistema Price — parcela fixa com juros decrescentes */
  calculatePriceInstallments(
    pv: number,
    monthlyRate: number,
    count: number,
    startDate: string,
  ): PriceInstallment[] {
    if (count < 1) {
      throw new BadRequestException('Numero de parcelas invalido');
    }

    let pmt: number;
    if (monthlyRate === 0) {
      pmt = this.round(pv / count);
    } else {
      const factor = Math.pow(1 + monthlyRate, count);
      pmt = this.round((pv * (monthlyRate * factor)) / (factor - 1));
    }

    const installments: PriceInstallment[] = [];
    let balance = this.round(pv);

    for (let n = 1; n <= count; n++) {
      const isLast = n === count;
      const interestAmount = monthlyRate === 0 ? 0 : this.round(balance * monthlyRate);
      let principalAmount = isLast ? balance : this.round(pmt - interestAmount);
      if (principalAmount < 0) principalAmount = 0;

      const totalAmount = this.round(principalAmount + interestAmount);
      balance = this.round(balance - principalAmount);
      if (isLast && balance !== 0) {
        principalAmount = this.round(principalAmount + balance);
        balance = 0;
      }

      installments.push({
        installmentNumber: n,
        dueDate: this.addMonths(startDate, n - 1),
        principalAmount,
        interestAmount,
        totalAmount: this.round(principalAmount + interestAmount),
        remainingBalance: balance,
      });
    }

    return installments;
  }

  private addMonths(dateStr: string, months: number): string {
    const [year, month, day] = dateStr.split('-').map(Number);
    const target = new Date(year, month - 1 + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    const d = Math.min(day, lastDay);
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-${String(d).padStart(2, '0')}`;
  }

  async findAll(slug: string) {
    const schema = this.schema(slug);
    return this.dataSource.query(
      `SELECT f.*,
        COALESCE(SUM(CASE WHEN fi.status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_installments,
        COALESCE(SUM(CASE WHEN fi.status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_installments,
        COALESCE(SUM(CASE WHEN fi.status = 'overdue' THEN 1 ELSE 0 END), 0) AS overdue_installments,
        COALESCE(SUM(CASE WHEN fi.status IN ('pending', 'overdue') THEN fi.total_amount ELSE 0 END), 0) AS remaining_debt,
        MIN(CASE WHEN fi.status IN ('pending', 'overdue') THEN fi.due_date END) AS next_due_date
       FROM \`${schema}\`.\`fin_financing\` f
       LEFT JOIN \`${schema}\`.\`fin_financing_installments\` fi ON fi.financing_id = f.id
       GROUP BY f.id
       ORDER BY f.created_at DESC`,
    );
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [financing] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`fin_financing\` WHERE id = ?`,
      [id],
    );
    if (!financing) throw new NotFoundException('Financiamento nao encontrado');

    const installments = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`fin_financing_installments\`
       WHERE financing_id = ?
       ORDER BY installment_number ASC`,
      [id],
    );

    return { ...financing, installments };
  }

  async create(slug: string, dto: CreateFinancingDto, createdBy?: number) {
    if (dto.downPayment >= dto.totalAmount) {
      throw new BadRequestException('Entrada deve ser menor que o valor total');
    }

    const pv = this.round(dto.totalAmount - dto.downPayment + dto.iof);
    if (pv <= 0) {
      throw new BadRequestException('Valor financiado invalido');
    }

    const installments = this.calculatePriceInstallments(
      pv,
      dto.interestRate,
      dto.installmentsCount,
      dto.startDate,
    );

    const schema = this.schema(slug);
    const conn = this.dataSource;

    const result = await conn.query(
      `INSERT INTO \`${schema}\`.\`fin_financing\`
        (type, description, total_amount, down_payment, interest_rate, iof,
         installments_count, start_date, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.type,
        dto.description,
        dto.totalAmount,
        dto.downPayment,
        dto.interestRate,
        dto.iof,
        dto.installmentsCount,
        dto.startDate,
        dto.notes || null,
        createdBy || null,
      ],
    );

    const financingId = result.insertId;

    for (const inst of installments) {
      await conn.query(
        `INSERT INTO \`${schema}\`.\`fin_financing_installments\`
          (financing_id, installment_number, due_date, principal_amount, interest_amount,
           total_amount, remaining_balance, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
          financingId,
          inst.installmentNumber,
          inst.dueDate,
          inst.principalAmount,
          inst.interestAmount,
          inst.totalAmount,
          inst.remainingBalance,
        ],
      );
    }

    return this.findOne(slug, financingId);
  }

  async payInstallment(
    slug: string,
    financingId: number,
    installmentId: number,
    dto: PayInstallmentDto,
  ) {
    const financing = await this.findOne(slug, financingId);
    if (financing.status === 'cancelled') {
      throw new BadRequestException('Financiamento cancelado');
    }
    if (financing.status === 'paid_off') {
      throw new BadRequestException('Financiamento ja quitado');
    }

    const installment = financing.installments.find((i: { id: number }) => i.id === installmentId);
    if (!installment) throw new NotFoundException('Parcela nao encontrada');
    if (installment.status === 'paid') {
      throw new BadRequestException('Parcela ja esta paga');
    }

    const paidAt = dto.paidAt || new Date().toISOString().slice(0, 19).replace('T', ' ');
    const schema = this.schema(slug);

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_financing_installments\`
       SET status = 'paid', paid_at = ?, paid_amount = ?, payment_method = ?
       WHERE id = ? AND financing_id = ?`,
      [paidAt, dto.paidAmount, dto.paymentMethod, installmentId, financingId],
    );

    const [pendingCount] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${schema}\`.\`fin_financing_installments\`
       WHERE financing_id = ? AND status != 'paid'`,
      [financingId],
    );

    if (+pendingCount.c === 0) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`fin_financing\` SET status = 'paid_off' WHERE id = ?`,
        [financingId],
      );
    }

    return this.findOne(slug, financingId);
  }

  async cancel(slug: string, id: number) {
    const financing = await this.findOne(slug, id);
    if (financing.status === 'cancelled') {
      throw new BadRequestException('Financiamento ja esta cancelado');
    }
    if (financing.status === 'paid_off') {
      throw new BadRequestException('Financiamento quitado nao pode ser cancelado');
    }

    const hasPaid = financing.installments.some((i: { status: string }) => i.status === 'paid');
    if (hasPaid) {
      throw new BadRequestException('Financiamento com parcelas pagas nao pode ser cancelado');
    }

    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_financing\` SET status = 'cancelled' WHERE id = ?`,
      [id],
    );

    return this.findOne(slug, id);
  }

  async getStats(slug: string) {
    const schema = this.schema(slug);
    const today = new Date().toISOString().slice(0, 10);

    const [activeDebt] = await this.dataSource.query(
      `SELECT COALESCE(SUM(fi.total_amount), 0) AS total
       FROM \`${schema}\`.\`fin_financing_installments\` fi
       JOIN \`${schema}\`.\`fin_financing\` f ON f.id = fi.financing_id
       WHERE f.status = 'active' AND fi.status IN ('pending', 'overdue')`,
    );

    const [openInstallments] = await this.dataSource.query(
      `SELECT COUNT(*) AS c
       FROM \`${schema}\`.\`fin_financing_installments\` fi
       JOIN \`${schema}\`.\`fin_financing\` f ON f.id = fi.financing_id
       WHERE f.status = 'active' AND fi.status = 'pending'`,
    );

    const [overdueInstallments] = await this.dataSource.query(
      `SELECT COUNT(*) AS c
       FROM \`${schema}\`.\`fin_financing_installments\` fi
       JOIN \`${schema}\`.\`fin_financing\` f ON f.id = fi.financing_id
       WHERE f.status = 'active'
         AND fi.status IN ('pending', 'overdue')
         AND fi.due_date < ?`,
      [today],
    );

    return {
      totalActiveDebt: +activeDebt.total,
      openInstallments: +openInstallments.c,
      overdueInstallments: +overdueInstallments.c,
    };
  }
}
