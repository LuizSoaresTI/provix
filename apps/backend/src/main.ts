import './isp/nas/mikrotik-routeros-patch';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationError } from 'class-validator';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { messageForValidation } from './common/filters/user-facing-error';
import { PublicApiModule } from './public-api/public-api.module';

function validationMessages(errors: ValidationError[]): string[] {
  const messages: string[] = [];
  const walk = (list: ValidationError[]) => {
    for (const error of list) {
      if (error.constraints) messages.push(messageForValidation(error.property, error.constraints));
      if (error.children?.length) walk(error.children);
    }
  };
  walk(errors);
  return messages;
}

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

  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[]) =>
        new BadRequestException(validationMessages(errors).join(' ') || 'Dados invalidos. Revise o formulario.'),
    }),
  );

  app.setGlobalPrefix('api');

  const configService = app.get(ConfigService);
  const swaggerEnabled = configService.get<string>('SWAGGER_ENABLED', 'false') === 'true';

  // Swagger somente da API publica, e somente se SWAGGER_ENABLED=true.
  // Sem SWAGGER_SERVER_URL, o seletor continua em producao.
  if (swaggerEnabled) {
    const productionUrl = 'https://app.provixisp.com.br';
    const swaggerServerUrl = configService.get<string>(
      'SWAGGER_SERVER_URL',
      'http://170.233.123.26',
    );
    const swaggerServerName = configService.get<string>(
      'SWAGGER_SERVER_NAME',
      'Desenvolvimento (srv-dev)',
    );

    const swaggerConfig = new DocumentBuilder()
      .setTitle('Provix — API Publica')
      .setDescription(
        'REST da API publica (`/api/v1`). Autentique com Bearer Token — gere a API Key no painel em Configuracoes > Chaves de API (`/configuracoes/api-keys`). Rate limit: 1000 requisicoes por minuto por IP e 300 por minuto para o mesmo IP, a mesma chave e a mesma rota. Rotas internas do painel (`/api/isp/...`) nao entram neste documento. O seletor Servers lista o ambiente desta pagina e a producao.',
      )
      .setVersion('1.0')
      .addServer(swaggerServerUrl, swaggerServerName);

    if (swaggerServerUrl.replace(/\/+$/, '') !== productionUrl) {
      swaggerConfig.addServer(productionUrl, 'Producao');
    }

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig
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
      .build(), {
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
