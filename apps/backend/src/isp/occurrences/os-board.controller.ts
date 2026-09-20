import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard, RequirePermission } from '../../auth/permissions.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { OccurrenceServiceOrdersService } from './occurrence-service-orders.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('isp/os')
export class OsBoardController {
  constructor(private readonly service: OccurrenceServiceOrdersService) {}

  @Get('board')
  @RequirePermission('service_orders', 'view')
  getBoard(@ProviderSlug() slug: string, @Request() req: any) {
    return this.service.getBoardCounts(slug, req.user);
  }

  @Get('board/clients')
  @RequirePermission('service_orders', 'view')
  listClients(
    @ProviderSlug() slug: string,
    @Request() req: any,
    @Query('status') status = 'open',
  ) {
    return this.service.listClientsByStatus(slug, status, req.user);
  }
}
