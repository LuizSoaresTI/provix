import './isp/nas/mikrotik-routeros-patch';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PublicApiModule } from './public-api/public-api.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Apache faz proxy para :3001 — necessario para req.ip / X-Forwarded-For
  app.getHttpAdapter().getInstance().set('trust proxy', true);

  // CORS e global (Nest nao expoe enableCors por rota). Origem do srv-dev
  // (http://170.233.123.26, sem porta) ja estava na lista — necessaria para o
  // painel no Apache e para o Try it out do Swagger (hospedado no srv-dev)
  // mirar em producao. Sem wildcard.
  // http://170.233.123.28:8080 = frontend de teste no k3s-dev (porta distinta
  // da API em :8081, origem cruzada no browser).
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'https://app.provixisp.com.br',
      'http://170.233.123.26',
      'http://170.233.123.26:3000',
      'http://170.233.123.28:8080',
    ],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );

  app.setGlobalPrefix('api');

  const swaggerEnabled =
    app.get(ConfigService).get<string>('SWAGGER_ENABLED', 'false') === 'true';

  // Swagger somente da API publica, e somente se SWAGGER_ENABLED=true.
  // Producao deve deixar a flag ausente ou false — a UI nao sobe.
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Provix — API Publica')
      .setDescription(
        'REST da API publica (`/api/v1`). Autentique com Bearer Token — gere a API Key no painel em Configuracoes > Chaves de API (`/configuracoes/api-keys`). Rate limit: 60 requisicoes por minuto por IP. Rotas internas do painel (`/api/isp/...`) nao entram neste documento. Use o seletor de servidor para mirar o Try it out em Desenvolvimento (srv-dev) ou Producao.',
      )
      .setVersion('1.0')
      .addServer('http://170.233.123.26', 'Desenvolvimento (srv-dev)')
      .addServer('https://app.provixisp.com.br', 'Producao')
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
  }

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 Provix API rodando na porta ${port}`);
}
bootstrap();
