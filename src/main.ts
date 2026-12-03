import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configurarApp } from './configurar-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  const porta = Number(process.env.PORT ?? 3000);
  await app.listen(porta);
  Logger.log(`API em http://localhost:${porta}  |  Swagger em http://localhost:${porta}/docs`, 'Bootstrap');
}
bootstrap();
