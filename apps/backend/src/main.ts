import './isp/nas/mikrotik-routeros-patch';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PublicApiModule } from './public-api/public-api.module';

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

  // Swagger somente da API publica (PublicApiModule). Nao inclui /api/isp.
  // Rota /api/v1/docs: mesmo prefixo da API publica; Apache ja faz proxy de /api.
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Provix — API Publica')
    .setDescription(
      'REST da API publica (`/api/v1`). Autentique com Bearer Token — gere a API Key no painel em Configuracoes > Chaves de API (`/configuracoes/api-keys`). Rate limit: 60 requisicoes por minuto por IP. Rotas internas do painel (`/api/isp/...`) nao entram neste documento.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'API Key',
        description:
          'Token gerado em Configuracoes > Chaves de API. Enviado como Authorization: Bearer <token>.',
      },
      'api_key',
    )
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig, {
    include: [PublicApiModule],
    deepScanRoutes: false,
  });

  SwaggerModule.setup('v1/docs', app, swaggerDocument, {
    useGlobalPrefix: true,
    customSiteTitle: 'Provix — API Publica',
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 Provix API rodando na porta ${port}`);
}
bootstrap();
