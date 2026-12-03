import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { criarValidationPipe } from './api/comum/validacao';

export function configurarApp(app: INestApplication) {
  app.use(helmet({ contentSecurityPolicy: false })); // CSP desligada só para o Swagger carregar
  app.enableCors();
  app.useGlobalPipes(criarValidationPipe());
  app.enableShutdownHooks();
  (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);

  const config = new DocumentBuilder()
    .setTitle('Raízes do Nordeste — API')
    .setDescription(
      [
        'API back-end da rede de lanchonetes **Raízes do Nordeste**: pedidos multicanal (APP, TOTEM, BALCAO, PICKUP, WEB), ',
        'cardápio e estoque por unidade, pagamento via gateway externo (mock), fidelidade com consentimento e LGPD.',
        '\n\n**Como testar:** faça `POST /auth/login` com um usuário do seed (ex.: `cliente@raizes.com` / `Cliente@123`), ',
        'clique em **Authorize** e cole o `accessToken`.',
        '\n\n**Erros:** todas as falhas usam o formato `{ error, message, details[], timestamp, path, requestId }`.',
      ].join(''),
    )
    .setVersion('1.0.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();
  const documento = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, documento, { jsonDocumentUrl: 'docs-json', swaggerOptions: { persistAuthorization: true } });
  return documento;
}
