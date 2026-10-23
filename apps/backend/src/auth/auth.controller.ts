import { Controller, Post, Get, Body, HttpCode, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { TotpService } from './totp.service';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { getClientIp } from '../common/client-ip';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, RolesGuard } from './roles.guard';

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

export class TotpCodeDto {
  @IsString()
  @MinLength(6)
  @MaxLength(16)
  code: string;
}

export class TotpVerifyDto {
  @IsString()
  @MinLength(10)
  pre_auth_token: string;

  @IsString()
  @MinLength(6)
  @MaxLength(16)
  code: string;
}

function authMeta(req: Request) {
  return {
    ip: getClientIp(req),
    userAgent: (req.headers['user-agent'] as string) || '',
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly totpService: TotpService,
  ) {}

  @Post('super-admin/login')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
  loginSuperAdmin(@Body() dto: SuperAdminLoginDto) {
    return this.authService.loginSuperAdmin(dto.email, dto.password);
  }

  @Post('provider/login')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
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

  @Get('super-admin/2fa/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  totpStatus(@Req() req: Request) {
    return this.totpService.status(String((req.user as any).id));
  }

  @Post('super-admin/2fa/setup')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  totpSetup(@Req() req: Request) {
    return this.totpService.setup(String((req.user as any).id));
  }

  @Post('super-admin/2fa/activate')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard, JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  totpActivate(@Req() req: Request, @Body() dto: TotpCodeDto) {
    return this.totpService.activate(String((req.user as any).id), dto.code);
  }

  @Post('super-admin/2fa/disable')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard, JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  totpDisable(@Req() req: Request, @Body() dto: TotpCodeDto) {
    return this.totpService.disable(String((req.user as any).id), dto.code);
  }

  @Post('super-admin/2fa/regenerate-backup-codes')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  totpRegenerateBackup(@Req() req: Request, @Body() dto: TotpCodeDto) {
    return this.totpService.regenerateBackupCodes(String((req.user as any).id), dto.code);
  }

  @Post('super-admin/2fa/verify')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
  totpVerify(@Body() dto: TotpVerifyDto) {
    return this.authService.verifySuperAdmin2fa(dto.pre_auth_token, dto.code);
  }

  @Post('provider/2fa/verify')
  @HttpCode(200)
  @SkipThrottle({ 'public-api': true, 'public-api-route': true })
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @UseGuards(ThrottlerGuard)
  providerTotpVerify(@Body() dto: TotpVerifyDto, @Req() req: Request) {
    return this.authService.verifyProvider2fa(dto.pre_auth_token, dto.code, authMeta(req));
  }
}
