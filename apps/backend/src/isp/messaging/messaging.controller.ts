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
import { MessagingConfigsService } from './messaging-configs.service';
import { MessagingSenderService } from './messaging-sender.service';
import { CreateMessagingConfigDto } from './dto/create-messaging-config.dto';
import { UpdateMessagingConfigDto } from './dto/update-messaging-config.dto';
import { TestSendMessagingDto } from './dto/test-send-messaging.dto';

@UseGuards(JwtAuthGuard)
@Controller('isp/messaging/configs')
export class MessagingController {
  constructor(
    private readonly messagingConfigsService: MessagingConfigsService,
    private readonly messagingSenderService: MessagingSenderService,
  ) {}

  @Get()
  listConfigs(@ProviderSlug() slug: string, @Query('channel') channel?: string) {
    return this.messagingConfigsService.listConfigs(slug, channel);
  }

  @Get(':id')
  getConfig(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.messagingConfigsService.getConfig(slug, id);
  }

  @Post()
  createConfig(
    @ProviderSlug() slug: string,
    @Body() dto: CreateMessagingConfigDto,
  ) {
    return this.messagingConfigsService.createConfig(slug, dto);
  }

  @Put(':id')
  updateConfig(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMessagingConfigDto,
  ) {
    return this.messagingConfigsService.updateConfig(slug, id, dto);
  }

  @Post(':id/toggle-active')
  toggleActive(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.messagingConfigsService.toggleActive(slug, id);
  }

  @Post(':id/set-default')
  setDefault(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.messagingConfigsService.setDefault(slug, id);
  }

  @Delete(':id')
  deleteConfig(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.messagingConfigsService.deleteConfig(slug, id);
  }

  @Post(':id/test-send')
  testSend(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TestSendMessagingDto,
  ) {
    return this.messagingSenderService.sendMessage(slug, id, {
      to: dto.to,
      message: dto.message,
      contractId: dto.contract_id,
      purpose: 'manual',
    });
  }
}
