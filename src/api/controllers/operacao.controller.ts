import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { EstoqueService } from '../../application/servicos/estoque.service';
import { FidelidadeService } from '../../application/servicos/fidelidade.service';
import { PagamentosService } from '../../application/servicos/pagamentos.service';
import { PedidosService } from '../../application/servicos/pedidos.service';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { AtorAtual, Contexto, Perfis, Publico } from '../comum/decoradores';
import { validarChaveIdempotencia } from '../comum/idempotencia';
import { ApiErros } from '../comum/swagger';
import { FiltroEstoqueDto, FiltroMovimentacoesDto, MovimentacaoEstoqueDto } from '../dto/catalogo.dto';
import { PaginacaoDto } from '../dto/comum.dto';
import { AtualizarStatusDto, CancelarPedidoDto, CriarPedidoDto, FiltroPedidosDto, SolicitarPagamentoDto, WebhookPagamentoDto } from '../dto/pedidos.dto';

const HEADER_IDEMPOTENCIA = {
  name: 'Idempotency-Key',
  required: false,
  description: 'Chave única gerada pelo cliente (8–80 caracteres). Reenviar a mesma chave devolve o mesmo recurso em vez de duplicar (ex.: totem que perdeu a conexão).',
};

@ApiTags('Estoque')
@ApiBearerAuth()
@Controller('estoque')
export class EstoqueController {
  constructor(private readonly estoque: EstoqueService) {}

  @Get()
  @Perfis('ATENDENTE', 'COZINHA', 'GERENTE', 'ADMIN')
  @ApiOperation({ summary: 'Saldo de estoque por unidade', description: 'Funcionários consultam apenas a própria unidade; ADMIN consulta qualquer uma.' })
  @ApiErros(401, 403, 422)
  saldos(@AtorAtual() ator: Ator, @Query() f: FiltroEstoqueDto) {
    return this.estoque.saldos(ator, f.unidadeId, { apenasBaixo: f.apenasBaixo }, f);
  }

  @Post('movimentacoes')
  @Perfis('GERENTE', 'ADMIN')
  @ApiOperation({ summary: 'Registrar entrada, saída ou ajuste de inventário' })
  @ApiErros(401, 403, 404, 409, 422)
  movimentar(@AtorAtual() ator: Ator, @Body() dto: MovimentacaoEstoqueDto, @Contexto() ctx: ContextoRequisicao) {
    return this.estoque.movimentar(ator, dto, ctx);
  }

  @Get('movimentacoes')
  @Perfis('GERENTE', 'ADMIN')
  @ApiOperation({ summary: 'Histórico de movimentações (rastreabilidade)' })
  @ApiErros(401, 403, 422)
  movimentacoes(@AtorAtual() ator: Ator, @Query() f: FiltroMovimentacoesDto) {
    return this.estoque.movimentacoes(ator, f.unidadeId, { produtoId: f.produtoId }, f);
  }
}

@ApiTags('Pedidos')
@ApiBearerAuth()
@Controller('pedidos')
export class PedidosController {
  constructor(
    private readonly pedidos: PedidosService,
    private readonly pagamentos: PagamentosService,
  ) {}

  @Post()
  @Perfis('CLIENTE', 'ATENDENTE', 'GERENTE')
  @ApiOperation({
    summary: 'Criar pedido (fluxo crítico)',
    description: 'Valida canal, unidade, disponibilidade e estoque; aplica promoções e resgate de pontos; baixa o estoque; status inicial AGUARDANDO_PAGAMENTO. O canal BALCAO é exclusivo de funcionários.',
  })
  @ApiHeader(HEADER_IDEMPOTENCIA)
  @ApiResponse({ status: 201, description: 'Pedido criado' })
  @ApiResponse({ status: 200, description: 'Mesma Idempotency-Key: pedido já existente devolvido' })
  @ApiErros(401, 403, 404, 409, 422)
  async criar(
    @AtorAtual() ator: Ator,
    @Body() dto: CriarPedidoDto,
    @Headers('idempotency-key') chave: string | undefined,
    @Contexto() ctx: ContextoRequisicao,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.pedidos.criar(ator, dto, validarChaveIdempotencia(chave), ctx);
    if (r.reaproveitado) res.status(200).setHeader('Idempotent-Replayed', 'true');
    return r.pedido;
  }

  @Get()
  @ApiOperation({
    summary: 'Listar pedidos (filtros por canal, status, unidade e período)',
    description: 'CLIENTE vê os próprios pedidos; funcionários veem os da sua unidade; ADMIN vê a rede. Ex.: GET /pedidos?canalPedido=TOTEM&status=AGUARDANDO_PAGAMENTO',
  })
  @ApiErros(401, 403, 422)
  listar(@AtorAtual() ator: Ator, @Query() f: FiltroPedidosDto) {
    return this.pedidos.listar(ator, f, f);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consultar pedido (acompanhar status)' })
  @ApiErros(401, 404)
  obter(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number) {
    return this.pedidos.obter(ator, id);
  }

  @Get(':id/historico')
  @ApiOperation({ summary: 'Linha do tempo de status do pedido' })
  @ApiErros(401, 404)
  historico(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number) {
    return this.pedidos.historico(ator, id);
  }

  @Patch(':id/status')
  @Perfis('COZINHA', 'ATENDENTE', 'GERENTE', 'ADMIN')
  @ApiOperation({
    summary: 'Avançar status operacional',
    description: 'PAGO→EM_PREPARO e EM_PREPARO→PRONTO (COZINHA/GERENTE); PRONTO→ENTREGUE (ATENDENTE/GERENTE). PAGO/RECUSADO são definidos pelo pagamento; CANCELADO pela rota de cancelamento.',
  })
  @ApiErros(401, 403, 404, 409, 422)
  status(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number, @Body() dto: AtualizarStatusDto, @Contexto() ctx: ContextoRequisicao) {
    return this.pedidos.atualizarStatus(ator, id, dto.status, dto.motivo, ctx);
  }

  @Post(':id/cancelamento')
  @HttpCode(200)
  @Perfis('CLIENTE', 'ATENDENTE', 'GERENTE', 'ADMIN')
  @ApiOperation({
    summary: 'Cancelar pedido',
    description: 'Cliente: só antes do pagamento. Atendente: até PAGO. Gerente/Admin: até EM_PREPARO. Estorna pagamento, devolve estoque (se não iniciou preparo) e pontos.',
  })
  @ApiErros(401, 403, 404, 409, 422, 503)
  cancelar(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number, @Body() dto: CancelarPedidoDto, @Contexto() ctx: ContextoRequisicao) {
    return this.pedidos.cancelar(ator, id, dto.motivo, ctx);
  }

  @Get(':id/pagamentos')
  @ApiOperation({ summary: 'Tentativas de pagamento do pedido' })
  @ApiErros(401, 404)
  pagamentosDoPedido(@AtorAtual() ator: Ator, @Param('id', ParseIntPipe) id: number) {
    return this.pagamentos.listarPorPedido(ator, id);
  }
}

@ApiTags('Pagamentos')
@Controller('pagamentos')
export class PagamentosController {
  constructor(private readonly pagamentos: PagamentosService) {}

  @Post()
  @ApiBearerAuth()
  @Perfis('CLIENTE', 'ATENDENTE', 'GERENTE')
  @ApiOperation({
    summary: 'Solicitar pagamento ao gateway externo (mock)',
    description: 'Registra a tentativa, chama o gateway (timeout + retentativas) e atualiza o pedido: APROVADO→PAGO, RECUSADO→PAGAMENTO_RECUSADO, PENDENTE→aguarda webhook. Use "simulacao" para forçar o resultado.',
  })
  @ApiHeader(HEADER_IDEMPOTENCIA)
  @ApiResponse({
    status: 201,
    description: 'Tentativa registrada (aprovada, recusada ou pendente)',
    schema: {
      example: {
        pagamento: { id: 1, pedidoId: 1, forma: 'PIX', valor: 37.8, status: 'APROVADO', transacaoExternaId: 'mock_tx_...', motivoRecusa: null, tentativas: 1 },
        pedido: { id: 1, status: 'PAGO', total: 37.8 },
        mensagem: 'Pagamento aprovado. O pedido foi enviado para a cozinha.',
      },
    },
  })
  @ApiErros(401, 403, 404, 409, 422, 503)
  async solicitar(
    @AtorAtual() ator: Ator,
    @Body() dto: SolicitarPagamentoDto,
    @Headers('idempotency-key') chave: string | undefined,
    @Contexto() ctx: ContextoRequisicao,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.pagamentos.solicitar(ator, dto, validarChaveIdempotencia(chave), ctx);
    if (r.reaproveitado) res.status(200).setHeader('Idempotent-Replayed', 'true');
    const { reaproveitado: _, ...corpo } = r;
    return corpo;
  }

  @Post('webhook')
  @Publico()
  @HttpCode(200)
  @ApiHeader({ name: 'X-Webhook-Secret', required: true, description: 'Segredo compartilhado com o provedor (PAYMENT_WEBHOOK_SECRET)' })
  @ApiOperation({ summary: 'Callback do provedor de pagamento (confirmação assíncrona, idempotente)' })
  @ApiErros(401, 404, 422)
  webhook(@Headers('x-webhook-secret') segredo: string | undefined, @Body() dto: WebhookPagamentoDto, @Contexto() ctx: ContextoRequisicao) {
    return this.pagamentos.webhook(segredo, dto, ctx);
  }
}

@ApiTags('Fidelidade')
@ApiBearerAuth()
@Controller('fidelidade')
export class FidelidadeController {
  constructor(private readonly fidelidade: FidelidadeService) {}

  @Get('saldo')
  @Perfis('CLIENTE')
  @ApiOperation({ summary: 'Saldo de pontos e regras do programa' })
  @ApiErros(401, 403)
  saldo(@AtorAtual() ator: Ator) {
    return this.fidelidade.saldo(ator);
  }

  @Get('historico')
  @Perfis('CLIENTE')
  @ApiOperation({ summary: 'Extrato de pontos (acúmulos, resgates e estornos)' })
  @ApiErros(401, 403)
  historico(@AtorAtual() ator: Ator, @Query() p: PaginacaoDto) {
    return this.fidelidade.historico(ator, p);
  }
}
