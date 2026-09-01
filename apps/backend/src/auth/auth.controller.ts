import { Controller, Post, Get, Body, HttpCode, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { getClientIp } from '../common/client-ip';
import { JwtAuthGuard } from './jwt-auth.guard';

export class SuperAdminLoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

export class ProviderLoginDto {
  @IsString()
  @MinLength(3)
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

function authMeta(req: Request) {
  return {
    ip: getClientIp(req),
    userAgent: (req.headers['user-agent'] as string) || '',
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('super-admin/login')
  @HttpCode(200)
  loginSuperAdmin(@Body() dto: SuperAdminLoginDto) {
    return this.authService.loginSuperAdmin(dto.email, dto.password);
  }

  @Post('provider/login')
  @HttpCode(200)
  loginProvider(@Body() dto: ProviderLoginDto, @Req() req: Request) {
    return this.authService.loginProvider(dto.email, dto.password, authMeta(req));
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: Request) {
    const user = req.user as {
      id?: number;
      email?: string;
      role?: string;
      name?: string;
      permissions?: Record<string, unknown>;
      providerSlug?: string;
    };
    return {
      id: user?.id,
      email: user?.email,
      role: user?.role,
      name: user?.name,
      permissions: user?.permissions ?? null,
      providerSlug: user?.providerSlug,
    };
  }

  @Post('provider/logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  logoutProvider(@Req() req: Request) {
    return this.authService.logoutProvider(req.user as any, authMeta(req));
  }

  @Post('super-admin/logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  logoutSuperAdmin(@Req() req: Request) {
    return this.authService.logoutSuperAdmin(req.user as any);
  }
}
