import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../common/decorators/provider-slug.decorator';
import { MessagingAlertRulesService } from './messaging-alert-rules.service';
import { MessagingAlertSchedulerService } from './messaging-alert-scheduler.service';
import { CreateMessagingAlertRuleDto } from './dto/create-messaging-alert-rule.dto';
import { UpdateMessagingAlertRuleDto } from './dto/update-messaging-alert-rule.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/messaging/alert-rules')
export class MessagingAlertsController {
  constructor(
    private readonly alertRulesService: MessagingAlertRulesService,
    private readonly alertSchedulerService: MessagingAlertSchedulerService,
  ) {}

  @Get()
  listRules(
    @ProviderSlug() slug: string,
    @Query('active') active?: string,
  ) {
    const activeOnly = active === '1' || active === 'true';
    return this.alertRulesService.listRules(slug, activeOnly);
  }

  @Post('run-now')
  runNow(@ProviderSlug() slug: string) {
    return this.alertSchedulerService.runAlertsForProvider(slug);
  }

  @Post(':id/run-now')
  runRuleNow(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.alertSchedulerService.runAlertsForProvider(slug, id);
  }

  @Get(':id')
  getRule(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.alertRulesService.getRule(slug, id);
  }

  @Post()
  createRule(
    @ProviderSlug() slug: string,
    @Body() dto: CreateMessagingAlertRuleDto,
  ) {
    return this.alertRulesService.createRule(slug, dto);
  }

  @Put(':id')
  updateRule(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMessagingAlertRuleDto,
  ) {
    return this.alertRulesService.updateRule(slug, id, dto);
  }

  @Delete(':id')
  deleteRule(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.alertRulesService.deleteRule(slug, id);
  }
}
