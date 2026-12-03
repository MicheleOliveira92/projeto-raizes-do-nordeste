import { Controller, Get, Query, ServiceUnavailableException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AuditoriaService } from '../../application/servicos/auditoria.service';
import { RelatoriosService } from '../../application/servicos/relatorios.service';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { Ator } from '../../domain/comum/ator';
import { INVENTARIO_DADOS_PESSOAIS, RETENCAO_PEDIDOS_ANOS, VERSAO_TERMO_ATUAL } from '../../domain/lgpd/politica-dados';
import { AtorAtual, Perfis, Publico } from '../comum/decoradores';
import { ApiErros } from '../comum/swagger';
import { FiltroAuditoriaDto, FiltroVendasDto } from '../dto/pedidos.dto';

@ApiTags('Matriz: relatórios e auditoria')
@ApiBearerAuth()
@Controller()
export class GestaoController {
  constructor(
    private readonly relatorios: RelatoriosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Get('relatorios/vendas')
  @Perfis('ADMIN', 'GERENTE')
  @ApiOperation({ summary: 'Vendas consolidadas por unidade, região, canal ou produto', description: 'GERENTE recebe apenas a própria unidade.' })
  @ApiErros(401, 403, 422)
  vendas(@AtorAtual() ator: Ator, @Query() f: FiltroVendasDto) {
    return this.relatorios.vendas(ator, f);
  }

  @Get('auditoria')
  @Perfis('ADMIN')
  @ApiOperation({ summary: 'Trilha de auditoria de ações sensíveis', description: 'Ex.: GET /auditoria?entidade=Pedido&entidadeId=1' })
  @ApiErros(401, 403, 422)
  listar(@Query() f: FiltroAuditoriaDto) {
    return this.auditoria.listar({ acao: f.acao, entidade: f.entidade, entidadeId: f.entidadeId, usuarioId: f.usuarioId }, f);
  }
}

@ApiTags('Sistema')
@Controller()
export class SistemaController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  @Publico()
  @SkipThrottle()
  @ApiOperation({ summary: 'Health check (usado pelo balanceador/orquestrador)' })
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', banco: 'ok', timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  @Get('privacidade/politica')
  @Publico()
  @ApiOperation({ summary: 'Inventário de dados pessoais: finalidade e base legal (transparência — LGPD art. 9º)' })
  politica() {
    return {
      versaoTermo: VERSAO_TERMO_ATUAL,
      controlador: 'Rede Raízes do Nordeste',
      dados: INVENTARIO_DADOS_PESSOAIS,
      retencao: `Pedidos são mantidos por ${RETENCAO_PEDIDOS_ANOS} anos (obrigação fiscal); ao excluir a conta, os dados do titular são anonimizados.`,
      direitos: {
        acessoEPortabilidade: 'GET /usuarios/me/dados',
        consentimentos: 'GET /usuarios/me/consentimentos e PUT /usuarios/me/consentimentos/{finalidade}',
        eliminacao: 'DELETE /usuarios/me',
      },
    };
  }
}
