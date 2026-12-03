import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { InfraestruturaModule } from './infrastructure/infraestrutura.module';
import { ApiModule } from './api/api.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), InfraestruturaModule, ApiModule],
})
export class AppModule {}
