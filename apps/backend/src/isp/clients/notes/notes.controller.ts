import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/jwt-auth.guard';
import { ProviderSlug } from '../../../common/decorators/provider-slug.decorator';
import { NotesService } from './notes.service';

@UseGuards(JwtAuthGuard)
@Controller('isp/clients/:clientId/notes')
export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  @Get()
  findAll(@ProviderSlug() slug: string, @Param('clientId') clientId: string) {
    return this.notesService.findAll(slug, clientId);
  }

  @Post()
  create(
    @ProviderSlug() slug: string,
    @Param('clientId') clientId: string,
    @Body('contract_id') contractId: string,
    @Body('note') note: string,
    @Request() req: any,
  ) {
    return this.notesService.create(
      slug,
      clientId,
      contractId || null,
      note,
      req.user?.id,
    );
  }

  @Delete(':id')
  remove(
    @ProviderSlug() slug: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notesService.remove(slug, id);
  }
}
