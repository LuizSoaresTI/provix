import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { PaymentPromisesService } from './payment-promises.service';
import { CreatePaymentPromiseDto } from './dto/create-payment-promise.dto';
import { UpdatePaymentPromiseSettingsDto } from './dto/update-payment-promise-settings.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/payment-promises')
export class PaymentPromisesController {
  constructor(private readonly paymentPromisesService: PaymentPromisesService) {}

  @Post()
  create(
    @ProviderSlug() slug: string,
    @Body() dto: CreatePaymentPromiseDto,
    @Request() req: any,
  ) {
    return this.paymentPromisesService.create(slug, dto, {
      id: req.user?.id,
      name: req.user?.name,
      email: req.user?.email,
    });
  }

  @Get('contract/:contractId')
  findByContract(
    @ProviderSlug() slug: string,
    @Param('contractId', ParseIntPipe) contractId: number,
  ) {
    return this.paymentPromisesService.findByContract(slug, contractId);
  }

  @Get('active')
  findActive(@ProviderSlug() slug: string) {
    return this.paymentPromisesService.findActive(slug);
  }

  @Get('settings')
  getSettings(@ProviderSlug() slug: string) {
    return this.paymentPromisesService.getSettings(slug);
  }

  @Patch('settings')
  @UseGuards(RolesGuard)
  @Roles('admin', 'financial')
  updateSettings(@ProviderSlug() slug: string, @Body() dto: UpdatePaymentPromiseSettingsDto) {
    return this.paymentPromisesService.updateSettings(slug, dto);
  }

  @Delete(':id')
  cancel(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ) {
    return this.paymentPromisesService.cancel(slug, id, {
      id: req.user?.id,
      name: req.user?.name,
      email: req.user?.email,
    });
  }
}
