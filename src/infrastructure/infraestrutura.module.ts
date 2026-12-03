import { Global, Module } from '@nestjs/common';
import { PrismaService } from './persistencia/prisma.service';
import { GatewayPagamentoMock } from './pagamento/gateway-pagamento.mock';
import { GATEWAY_PAGAMENTO } from '../application/portas/gateway-pagamento.port';
import { CONFIGURACAO, carregarConfiguracao } from './config/configuracao';

/** Detalhes técnicos: banco, provedores externos e configuração. */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: GATEWAY_PAGAMENTO, useClass: GatewayPagamentoMock },
    { provide: CONFIGURACAO, useFactory: carregarConfiguracao },
  ],
  exports: [PrismaService, GATEWAY_PAGAMENTO, CONFIGURACAO],
})
export class InfraestruturaModule {}
