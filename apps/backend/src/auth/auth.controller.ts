import { Controller, Post, Body, HttpCode } from '@nestjs/common';
import { AuthService } from './auth.service';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('super-admin/login')
  @HttpCode(200)
  loginSuperAdmin(@Body() dto: LoginDto) {
    return this.authService.loginSuperAdmin(dto.email, dto.password);
  }

  @Post('provider/login')
  @HttpCode(200)
  loginProvider(@Body() dto: LoginDto) {
    return this.authService.loginProvider(dto.email, dto.password);
  }
}
