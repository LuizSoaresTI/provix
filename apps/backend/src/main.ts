import './isp/nas/mikrotik-routeros-patch';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Apache faz proxy para :3001 — necessario para req.ip / X-Forwarded-For
  app.getHttpAdapter().getInstance().set('trust proxy', true);

  app.enableCors({
    origin: [
      'http://localhost:3000',
      'https://app.provixisp.com.br',
      'http://170.233.123.26',
      'http://170.233.123.26:3000',
    ],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );

  app.setGlobalPrefix('api');

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 Provix API rodando na porta ${port}`);
}
bootstrap();
