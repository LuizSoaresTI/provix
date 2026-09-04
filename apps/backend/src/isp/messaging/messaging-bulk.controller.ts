import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { CreateBulkCampaignDto } from './dto/create-bulk-campaign.dto';
import { PreviewBulkCampaignDto } from './dto/preview-bulk-campaign.dto';
import { MessagingBulkCampaignsService } from './messaging-bulk-campaigns.service';
import { MessagingBulkSchedulerService } from './messaging-bulk-scheduler.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/messaging/bulk-campaigns')
export class MessagingBulkController {
  constructor(
    private readonly bulkCampaignsService: MessagingBulkCampaignsService,
    private readonly bulkSchedulerService: MessagingBulkSchedulerService,
  ) {}

  @Post('preview')
  preview(
    @ProviderSlug() slug: string,
    @Body() dto: PreviewBulkCampaignDto,
  ) {
    return this.bulkCampaignsService.preview(slug, dto);
  }

  @Get()
  list(
    @ProviderSlug() slug: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bulkCampaignsService.listCampaigns(
      slug,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Post()
  create(
    @ProviderSlug() slug: string,
    @Body() dto: CreateBulkCampaignDto,
    @Req() req: { user?: { id?: number; name?: string } },
  ) {
    return this.bulkCampaignsService.create(slug, dto, {
      id: req.user?.id,
      name: req.user?.name,
    });
  }

  @Get(':id')
  getOne(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bulkCampaignsService.getCampaign(
      slug,
      id,
      undefined,
      page ? Number(page) : 1,
      limit ? Number(limit) : 50,
    );
  }

  @Post(':id/cancel')
  cancel(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.bulkCampaignsService.cancel(slug, id);
  }

  @Post(':id/process-now')
  processNow(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.bulkSchedulerService.processCampaignNow(slug, id);
  }
}
