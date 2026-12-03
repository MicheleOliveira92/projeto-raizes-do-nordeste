import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Db, PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { AuditoriaService } from './auditoria.service';
import { FidelidadeService } from './fidelidade.service';
import { GATEWAY_PAGAMENTO, GatewayPagamento } from '../portas/gateway-pagamento.port';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { CanalPedido, FormaPagamento, StatusPedido } from '../../domain/comum/enums';
import {
  AcessoNegadoError,
  DetalheErro,
  NaoEncontradoError,
  RegraNegocioError,
  ServicoExternoIndisponivelError,
  ValidacaoError,
} from '../../domain/comum/erros';
import { paraCentavos, paraReais } from '../../domain/comum/dinheiro';
import { calcularPedido, consolidarItens } from '../../domain/pedido/calculo-pedido';
import {
  devolveEstoqueAoCancelar,
  garantirCancelamento,
  garantirTransicaoOperacional,
} from '../../domain/pedido/maquina-estados';
import { calcularDescontoResgate } from '../../domain/fidelidade/regras-fidelidade';
import { motivoIndisponibilidade } from '../../domain/cardapio/disponibilidade';
import { unidadeDoEscopo } from '../comum/escopo';
import { Paginacao, paginar, skipTake } from '../comum/paginacao';

export interface CriarPedidoInput {
  unidadeId: number;
  canalPedido: CanalPedido;
  clienteId?: number;
  itens: { produtoId: number; quantidade: number }[];
  formaPagamento: FormaPagamento;
  pontosResgatar?: number;
  observacao?: string;
}

export interface FiltrosPedido {
  canalPedido?: CanalPedido;
  status?: StatusPedido;
  unidadeId?: number;
  dataInicio?: string;
  dataFim?: string;
}

/** Canais exclusivos de atendimento presencial feito por funcionário. */
const CANAIS_DE_FUNCIONARIO: CanalPedido[] = ['BALCAO'];
const CANAIS_DE_CLIENTE: CanalPedido[] = ['APP', 'WEB', 'TOTEM', 'PICKUP'];

const incluirDetalhe = {
  itens: { include: { produto: { select: { nome: true } } }, orderBy: { id: 'asc' } },
  unidade: { select: { nome: true } },
} satisfies Prisma.PedidoInclude;

type PedidoDetalhado = Prisma.PedidoGetPayload<{ include: typeof incluirDetalhe }>;

@Injectable()
export class PedidosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly fidelidade: FidelidadeService,
    @Inject(GATEWAY_PAGAMENTO) private readonly gateway: GatewayPagamento,
  ) {}

  // ======================================================================= CRIAR
  /**
   * Fluxo crítico: valida canal, unidade, itens e estoque; calcula promoções e
   * resgate de pontos; e grava tudo numa única transação (pedido + itens +
   * baixa de estoque + débito de pontos + histórico + auditoria).
   * Com Idempotency-Key, repetir a mesma requisição devolve o mesmo pedido.
   */
  async criar(ator: Ator, input: CriarPedidoInput, idempotencyKey: string | undefined, ctx: ContextoRequisicao) {
    if (idempotencyKey) {
      const existente = await this.prisma.pedido.findUnique({ where: { idempotencyKey }, include: incluirDetalhe });
      if (existente) return { pedido: this.formatar(existente), reaproveitado: true };
    }

    const clienteId = await this.resolverCliente(ator, input);
    this.validarCanal(ator, input.canalPedido);

    const unidade = await this.prisma.unidade.findUnique({ where: { id: input.unidadeId } });
    if (!unidade || !unidade.ativa) {
      throw new NaoEncontradoError('UNIDADE_NAO_ENCONTRADA', 'Unidade não encontrada.', [{ field: 'unidadeId', issue: `id ${input.unidadeId}` }]);
    }
    if (ator.perfil !== 'CLIENTE' && ator.perfil !== 'ADMIN' && ator.unidadeId !== unidade.id) {
      throw new AcessoNegadoError('Funcionários só registram pedidos na própria unidade.');
    }

    const itens = consolidarItens(input.itens);
    const produtos = await this.prisma.produto.findMany({
      where: { id: { in: itens.map((i) => i.produtoId) } },
      include: { cardapio: { where: { unidadeId: unidade.id } }, estoques: { where: { unidadeId: unidade.id } } },
    });

    // 404: produto inexistente
    const inexistentes = itens.filter((i) => !produtos.some((p) => p.id === i.produtoId));
    if (inexistentes.length) {
      throw new NaoEncontradoError(
        'PRODUTO_NAO_ENCONTRADO',
        'Um ou mais produtos não existem.',
        inexistentes.map((i) => ({ field: `itens[${input.itens.findIndex((x) => x.produtoId === i.produtoId)}].produtoId`, issue: `Produto ${i.produtoId} não encontrado` })),
      );
    }

    // 409: produto indisponível na unidade ou sem estoque suficiente
    const agora = new Date();
    const indisponiveis: DetalheErro[] = [];
    const semEstoque: DetalheErro[] = [];
    for (const item of itens) {
      const p = produtos.find((x) => x.id === item.produtoId)!;
      const idx = input.itens.findIndex((x) => x.produtoId === item.produtoId);
      const motivo = motivoIndisponibilidade(p, p.cardapio[0]?.ativo ?? null, unidade.tipo, agora);
      if (motivo) indisponiveis.push({ field: `itens[${idx}].produtoId`, issue: `${p.nome}: ${motivo}` });
      const saldo = p.estoques[0]?.quantidade ?? 0;
      if (!motivo && saldo < item.quantidade) semEstoque.push({ field: `itens[${idx}].quantidade`, issue: `${p.nome} — disponível: ${saldo}` });
    }
    if (indisponiveis.length) throw new RegraNegocioError('PRODUTO_INDISPONIVEL', 'Um ou mais produtos não estão disponíveis nesta unidade.', indisponiveis);
    if (semEstoque.length) throw new RegraNegocioError('ESTOQUE_INSUFICIENTE', 'Não há quantidade suficiente para um ou mais itens.', semEstoque);

    // Preço praticado = preço regional da unidade (se houver) ou preço base
    const promocoes = await this.prisma.promocao.findMany({
      where: { ativa: true, inicio: { lte: agora }, fim: { gte: agora }, OR: [{ unidadeId: null }, { unidadeId: unidade.id }] },
    });
    const calculo = calcularPedido(
      itens.map((i) => {
        const p = produtos.find((x) => x.id === i.produtoId)!;
        return { produtoId: i.produtoId, quantidade: i.quantidade, precoUnitario: paraCentavos(p.cardapio[0]?.precoRegional ?? p.precoBase) };
      }),
      promocoes.map((p) => ({ ...p, percentual: Number(p.percentual) })),
      unidade.id,
      input.canalPedido,
      agora,
    );

    // Resgate de pontos (opcional): exige cliente identificado e consentimento
    let descontoPontos = 0;
    const pontos = input.pontosResgatar ?? 0;
    if (pontos > 0) {
      if (!clienteId) throw new ValidacaoError('CLIENTE_OBRIGATORIO', 'Para resgatar pontos o pedido precisa de um cliente identificado.', [{ field: 'clienteId', issue: 'obrigatório com pontosResgatar' }]);
      const saldo = await this.fidelidade.garantirParticipacao(clienteId);
      descontoPontos = calcularDescontoResgate(pontos, saldo, calculo.totalAposPromocao);
    }
    const total = calculo.totalAposPromocao - descontoPontos;

    try {
      const pedido = await this.prisma.$transaction(async (tx) => {
        const criado = await tx.pedido.create({
          data: {
            unidadeId: unidade.id,
            clienteId,
            operadorId: ator.perfil === 'CLIENTE' ? null : ator.id,
            canalPedido: input.canalPedido,
            formaPagamento: input.formaPagamento,
            status: 'AGUARDANDO_PAGAMENTO',
            subtotal: paraReais(calculo.subtotal),
            descontoPromocao: paraReais(calculo.descontoPromocao),
            descontoPontos: paraReais(descontoPontos),
            total: paraReais(total),
            pontosResgatados: pontos,
            observacao: input.observacao,
            idempotencyKey: idempotencyKey ?? null,
            itens: {
              create: calculo.itens.map((i) => ({
                produtoId: i.produtoId,
                quantidade: i.quantidade,
                precoUnitario: paraReais(i.precoUnitario),
                desconto: paraReais(i.desconto),
                subtotal: paraReais(i.subtotal),
              })),
            },
            historico: { create: { de: null, para: 'AGUARDANDO_PAGAMENTO', usuarioId: ator.id, motivo: `Pedido criado via ${input.canalPedido}` } },
          },
        });

        // Baixa de estoque atômica: só decrementa se ainda houver saldo (evita vender o mesmo item duas vezes no pico).
        for (const item of itens) {
          const r = await tx.estoque.updateMany({
            where: { unidadeId: unidade.id, produtoId: item.produtoId, quantidade: { gte: item.quantidade } },
            data: { quantidade: { decrement: item.quantidade } },
          });
          if (r.count === 0) {
            throw new RegraNegocioError('ESTOQUE_INSUFICIENTE', 'Não há quantidade suficiente para um ou mais itens.', [
              { field: 'itens', issue: `Produto ${item.produtoId} esgotou durante o processamento` },
            ]);
          }
          const est = await tx.estoque.findUniqueOrThrow({ where: { unidadeId_produtoId: { unidadeId: unidade.id, produtoId: item.produtoId } } });
          await tx.movimentacaoEstoque.create({
            data: { estoqueId: est.id, tipo: 'VENDA', quantidade: item.quantidade, saldoApos: est.quantidade, pedidoId: criado.id, usuarioId: ator.id, motivo: `Venda — pedido ${criado.id}` },
          });
        }

        if (pontos > 0 && clienteId) await this.fidelidade.debitar(tx, clienteId, pontos, criado.id);

        await this.auditoria.registrar(
          {
            ator,
            acao: 'PEDIDO_CRIADO',
            entidade: 'Pedido',
            entidadeId: criado.id,
            detalhes: { canalPedido: input.canalPedido, unidadeId: unidade.id, total: paraReais(total), itens: itens.length, pontosResgatados: pontos },
            ctx,
          },
          tx,
        );
        return tx.pedido.findUniqueOrThrow({ where: { id: criado.id }, include: incluirDetalhe });
      });
      return { pedido: this.formatar(pedido), reaproveitado: false };
    } catch (e) {
      // Corrida de idempotência: duas requisições iguais ao mesmo tempo — a segunda devolve o pedido da primeira.
      if (idempotencyKey && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existente = await this.prisma.pedido.findUniqueOrThrow({ where: { idempotencyKey }, include: incluirDetalhe });
        return { pedido: this.formatar(existente), reaproveitado: true };
      }
      throw e;
    }
  }

  private async resolverCliente(ator: Ator, input: CriarPedidoInput): Promise<number | null> {
    if (ator.perfil === 'CLIENTE') {
      if (input.clienteId !== undefined && input.clienteId !== ator.id) {
        throw new AcessoNegadoError('Um cliente só pode criar pedidos para si mesmo.', [{ field: 'clienteId', issue: 'diferente do usuário autenticado' }]);
      }
      return ator.id;
    }
    if (input.clienteId === undefined) return null; // venda de balcão sem identificação
    const cliente = await this.prisma.usuario.findUnique({ where: { id: input.clienteId } });
    if (!cliente || cliente.perfil !== 'CLIENTE' || !cliente.ativo) {
      throw new NaoEncontradoError('CLIENTE_NAO_ENCONTRADO', 'Cliente não encontrado.', [{ field: 'clienteId', issue: `id ${input.clienteId}` }]);
    }
    return cliente.id;
  }

  private validarCanal(ator: Ator, canal: CanalPedido) {
    if (ator.perfil === 'CLIENTE' && CANAIS_DE_FUNCIONARIO.includes(canal)) {
      throw new AcessoNegadoError(`O canal ${canal} é exclusivo de atendimento por funcionário.`, [{ field: 'canalPedido', issue: `Canais do cliente: ${CANAIS_DE_CLIENTE.join(', ')}` }]);
    }
  }

  // ======================================================================= CONSULTAS
  async listar(ator: Ator, filtros: FiltrosPedido, p: Paginacao) {
    const where: Prisma.PedidoWhereInput = {
      canalPedido: filtros.canalPedido,
      status: filtros.status,
      createdAt: filtros.dataInicio || filtros.dataFim
        ? { gte: filtros.dataInicio ? new Date(filtros.dataInicio) : undefined, lte: filtros.dataFim ? new Date(`${filtros.dataFim}T23:59:59.999Z`) : undefined }
        : undefined,
    };
    if (ator.perfil === 'CLIENTE') {
      where.clienteId = ator.id;
      where.unidadeId = filtros.unidadeId;
    } else {
      where.unidadeId = unidadeDoEscopo(ator, filtros.unidadeId);
    }
    const [lista, total] = await Promise.all([
      this.prisma.pedido.findMany({ where, orderBy: { id: 'desc' }, include: { _count: { select: { itens: true } } }, ...skipTake(p) }),
      this.prisma.pedido.count({ where }),
    ]);
    return paginar(
      lista.map((x) => ({
        id: x.id,
        unidadeId: x.unidadeId,
        clienteId: x.clienteId,
        canalPedido: x.canalPedido,
        status: x.status,
        total: Number(x.total),
        quantidadeItens: x._count.itens,
        createdAt: x.createdAt,
      })),
      total,
      p,
    );
  }

  async obter(ator: Ator, id: number) {
    return this.formatar(await this.carregarVisivel(ator, id));
  }

  async historico(ator: Ator, id: number) {
    await this.carregarVisivel(ator, id);
    const h = await this.prisma.historicoStatusPedido.findMany({ where: { pedidoId: id }, orderBy: { id: 'asc' } });
    return h.map((x) => ({ de: x.de, para: x.para, usuarioId: x.usuarioId, motivo: x.motivo, em: x.createdAt }));
  }

  /**
   * Retorna o pedido se o ator puder vê-lo. Para quem não pode, responde 404
   * (e não 403) para não revelar a existência de pedidos de terceiros.
   */
  async carregarVisivel(ator: Ator, id: number, db: Db = this.prisma): Promise<PedidoDetalhado> {
    const pedido = await db.pedido.findUnique({ where: { id }, include: incluirDetalhe });
    const visivel =
      pedido &&
      (ator.perfil === 'ADMIN' ||
        (ator.perfil === 'CLIENTE' && pedido.clienteId === ator.id) ||
        (ator.perfil !== 'CLIENTE' && pedido.unidadeId === ator.unidadeId));
    if (!pedido || !visivel) throw new NaoEncontradoError('PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado.', [{ field: 'id', issue: `id ${id}` }]);
    return pedido;
  }

  // ======================================================================= STATUS
  async atualizarStatus(ator: Ator, id: number, para: StatusPedido, motivo: string | undefined, ctx: ContextoRequisicao) {
    const pedido = await this.carregarVisivel(ator, id);
    garantirTransicaoOperacional(ator.perfil, pedido.status, para);
    await this.prisma.$transaction(async (tx) => {
      await this.transicionar(tx, pedido.id, pedido.status, para, ator.id, motivo);
      await this.auditoria.registrar({ ator, acao: 'PEDIDO_STATUS_ALTERADO', entidade: 'Pedido', entidadeId: id, detalhes: { de: pedido.status, para, motivo }, ctx }, tx);
    });
    return this.obter(ator, id);
  }

  /**
   * Troca de status com controle otimista: o UPDATE só acontece se o status
   * ainda for o lido. Se outra requisição mudou antes, devolve 409.
   */
  async transicionar(db: Db, pedidoId: number, de: StatusPedido, para: StatusPedido, usuarioId: number | null, motivo?: string) {
    const r = await db.pedido.updateMany({ where: { id: pedidoId, status: de }, data: { status: para } });
    if (r.count === 0) throw new RegraNegocioError('CONFLITO_CONCORRENCIA', 'O pedido foi alterado por outra operação. Consulte o status atual e tente novamente.');
    await db.historicoStatusPedido.create({ data: { pedidoId, de, para, usuarioId, motivo } });
  }

  // ======================================================================= CANCELAR
  async cancelar(ator: Ator, id: number, motivo: string | undefined, ctx: ContextoRequisicao) {
    const pedido = await this.carregarVisivel(ator, id);
    garantirCancelamento(ator.perfil, pedido.status);
    if (ator.perfil !== 'CLIENTE' && !motivo?.trim()) {
      throw new ValidacaoError('MOTIVO_OBRIGATORIO', 'Cancelamentos feitos por funcionários exigem motivo (auditoria).', [{ field: 'motivo', issue: 'obrigatório' }]);
    }

    // 1) Estorno no provedor externo (fora da transação do banco: é uma chamada de rede).
    const aprovado = await this.prisma.pagamento.findFirst({ where: { pedidoId: id, status: 'APROVADO' } });
    let estorno: Record<string, unknown> | null = null;
    if (aprovado?.transacaoExternaId) {
      try {
        const r = await this.gateway.estornar(aprovado.transacaoExternaId, paraCentavos(aprovado.valor));
        estorno = r.payload;
      } catch {
        throw new ServicoExternoIndisponivelError('GATEWAY_INDISPONIVEL', 'Não foi possível estornar o pagamento agora. O pedido não foi cancelado; tente novamente.');
      }
    }

    // 2) Efeitos internos, todos na mesma transação.
    await this.prisma.$transaction(async (tx) => {
      await this.transicionar(tx, id, pedido.status, 'CANCELADO', ator.id, motivo ?? 'Cancelado pelo cliente');
      if (devolveEstoqueAoCancelar(pedido.status)) {
        for (const item of pedido.itens) {
          const est = await tx.estoque.update({
            where: { unidadeId_produtoId: { unidadeId: pedido.unidadeId, produtoId: item.produtoId } },
            data: { quantidade: { increment: item.quantidade } },
          });
          await tx.movimentacaoEstoque.create({
            data: { estoqueId: est.id, tipo: 'ESTORNO', quantidade: item.quantidade, saldoApos: est.quantidade, pedidoId: id, usuarioId: ator.id, motivo: `Cancelamento do pedido ${id}` },
          });
        }
      }
      if (pedido.clienteId) await this.fidelidade.estornarPedido(tx, pedido.clienteId, id);
      if (aprovado) {
        await tx.pagamento.update({ where: { id: aprovado.id }, data: { status: 'ESTORNADO', respostaGateway: { ...(aprovado.respostaGateway as object), estorno } as Prisma.InputJsonValue } });
        await this.auditoria.registrar({ ator, acao: 'PAGAMENTO_ESTORNADO', entidade: 'Pagamento', entidadeId: aprovado.id, detalhes: { pedidoId: id, valor: Number(aprovado.valor) }, ctx }, tx);
      }
      await this.auditoria.registrar(
        { ator, acao: 'PEDIDO_CANCELADO', entidade: 'Pedido', entidadeId: id, detalhes: { statusAnterior: pedido.status, motivo, estoqueDevolvido: devolveEstoqueAoCancelar(pedido.status), pagamentoEstornado: !!aprovado }, ctx },
        tx,
      );
    });
    return this.obter(ator, id);
  }

  // ======================================================================= APRESENTAÇÃO
  formatar(p: PedidoDetalhado) {
    return {
      id: p.id,
      unidadeId: p.unidadeId,
      unidade: p.unidade.nome,
      clienteId: p.clienteId,
      canalPedido: p.canalPedido,
      status: p.status,
      formaPagamento: p.formaPagamento,
      itens: p.itens.map((i) => ({
        produtoId: i.produtoId,
        nome: i.produto.nome,
        quantidade: i.quantidade,
        precoUnitario: Number(i.precoUnitario),
        desconto: Number(i.desconto),
        subtotal: Number(i.subtotal),
      })),
      subtotal: Number(p.subtotal),
      descontoPromocao: Number(p.descontoPromocao),
      descontoPontos: Number(p.descontoPontos),
      pontosResgatados: p.pontosResgatados,
      total: Number(p.total),
      observacao: p.observacao,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }
}
