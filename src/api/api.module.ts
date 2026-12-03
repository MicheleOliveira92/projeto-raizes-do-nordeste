import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AplicacaoModule } from '../application/aplicacao.module';
import { FiltroErros } from './comum/filtro-erros';
import { AutenticacaoGuard, PerfisGuard } from './comum/guardas';
import { RequestIdMiddleware } from './comum/request-id.middleware';
import { AuthController } from './controllers/auth.controller';
import { ProdutosController, UnidadesController } from './controllers/catalogo.controller';
import { GestaoController, SistemaController } from './controllers/gestao.controller';
import { EstoqueController, FidelidadeController, PagamentosController, PedidosController } from './controllers/operacao.controller';
import { UsuariosController } from './controllers/usuarios.controller';

/** Interface HTTP: rotas, autenticação/autorização, contratos e erros. */
@Module({
  imports: [
    AplicacaoModule,
    // Limite global por IP (protege a API em picos/abuso). Login tem limite próprio mais restrito.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: Number(process.env.RATE_LIMIT_POR_MINUTO ?? 300) }]),
  ],
  controllers: [
    SistemaController,
    AuthController,
    UsuariosController,
    UnidadesController,
    ProdutosController,
    EstoqueController,
    PedidosController,
    PagamentosController,
    FidelidadeController,
    GestaoController,
  ],
  providers: [
    { provide: APP_FILTER, useClass: FiltroErros },
    // Ordem: limite de requisições → autenticação → autorização por perfil
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AutenticacaoGuard },
    { provide: APP_GUARD, useClass: PerfisGuard },
  ],
})
export class ApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*path');
  }
}
