import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuditoriaService } from './servicos/auditoria.service';
import { AuthService } from './servicos/auth.service';
import { CatalogoService } from './servicos/catalogo.service';
import { ConsentimentoService } from './servicos/consentimento.service';
import { EstoqueService } from './servicos/estoque.service';
import { FidelidadeService } from './servicos/fidelidade.service';
import { PagamentosService } from './servicos/pagamentos.service';
import { PedidosService } from './servicos/pedidos.service';
import { RelatoriosService } from './servicos/relatorios.service';
import { UsuariosService } from './servicos/usuarios.service';

const servicos = [
  AuditoriaService,
  AuthService,
  CatalogoService,
  ConsentimentoService,
  EstoqueService,
  FidelidadeService,
  PagamentosService,
  PedidosService,
  RelatoriosService,
  UsuariosService,
];

/** Casos de uso: orquestram domínio + infraestrutura. Não conhecem HTTP. */
@Module({
  imports: [JwtModule.register({})],
  providers: servicos,
  exports: servicos,
})
export class AplicacaoModule {}
