import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { ProvidersService } from './providers.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { CreateProviderDto } from './dto/create-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { getUploadsDir } from '../common/paths';

const logosUploadDir = getUploadsDir('logos');

@Controller('providers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin')
export class ProvidersController {
  constructor(private readonly providersService: ProvidersService) {}

  @Get()
  findAll(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.providersService.findAllProviders({
      status,
      search,
      page: page ? +page : 1,
      limit: limit ? +limit : 10,
    });
  }

  @Get('stats')
  stats() {
    return this.providersService.stats();
  }

  @Get('plans')
  findAllPlans() {
    return this.providersService.findAllPlans();
  }

  @Get('plans/:id')
  findPlan(@Param('id') id: string) {
    return this.providersService.findPlan(id);
  }

  @Post('plans')
  createPlan(@Body() dto: CreatePlanDto) {
    return this.providersService.createPlan(dto);
  }

  @Patch('plans/:id')
  updatePlan(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.providersService.updatePlan(id, dto);
  }

  @Patch('plans/:id/toggle')
  togglePlanStatus(@Param('id') id: string) {
    return this.providersService.togglePlanStatus(id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.providersService.findProvider(id);
  }

  @Post()
  create(@Body() dto: CreateProviderDto) {
    return this.providersService.createProvider(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProviderDto) {
    return this.providersService.updateProvider(id, dto);
  }

  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.providersService.updateStatus(id, status);
  }

  @Post(':id/logo')
  @UseInterceptors(FileInterceptor('logo', {
    storage: diskStorage({
      destination: logosUploadDir,
      filename: (req, file, cb) => {
        const uniqueName = `${uuidv4()}${extname(file.originalname)}`;
        cb(null, uniqueName);
      },
    }),
    fileFilter: (req, file, cb) => {
      if (!file.mimetype.match(/\/(jpg|jpeg|png|webp)$/)) {
        cb(null, false);
        return;
      }
      cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
  }))
  uploadLogo(@Param('id') id: string, @UploadedFile() file: any) {
    if (!file) {
      return { error: 'Arquivo inválido. Envie uma imagem (jpg, png, webp).' };
    }
    return this.providersService.uploadLogo(id, file.filename);
  }
}
