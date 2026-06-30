import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../../auth/roles.guard';
import { SaasPricingTiersService } from './saas-pricing-tiers.service';
import { UpdatePricingTierDto } from './dto/update-pricing-tier.dto';
import { CreatePricingTierDto } from './dto/create-pricing-tier.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
@Controller('saas/pricing-tiers')
export class SaasPricingTiersController {
  constructor(private readonly service: SaasPricingTiersService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePricingTierDto,
  ) {
    return this.service.update(id, dto);
  }

  @Post()
  create(@Body() dto: CreatePricingTierDto) {
    return this.service.create(dto);
  }
}
