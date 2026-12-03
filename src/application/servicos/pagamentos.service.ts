import { Inject, Injectable, Logger } from '@nestjs/common';
import { Pagamento, Prisma } from '@prisma/client';
import { randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../infrastructure/persistencia/prisma.service';
import { CONFIGURACAO, Configuracao } from '../../infrastructure/config/configuracao';
import { AuditoriaService } from './auditoria.service';
import { FidelidadeService } from './fidelidade.service';
import { PedidosService } from './pedidos.service';
import {
  GATEWAY_PAGAMENTO,
  GatewayIndisponivelError,
  GatewayPagamento,
  RespostaGateway,
  SimulacaoPagamento,
} from '../portas/gateway-pagamento.port';
import { Ator, ContextoRequisicao } from '../../domain/comum/ator';
import { ErroDominio, RegraNegocioError, NaoEncontradoError, ServicoExternoIndisponivelError } from '../../domain/comum/erros';
import { FormaPagamento } from '../../domain/comum/enums';
import { paraCentavos } from '../../domain/comum/dinheiro';
import { aceitaPagamento } from '../../domain/pedido/maquina-estados';

export interface SolicitarPagamentoInput {
  pedidoId: number;
  formaPagamento?: FormaPagamento;
  simulacao?: SimulacaoPagamento;
}

export interface WebhookPagamentoInput {
  transacaoId: string;
  status: 'APROVADO' | 'RECUSADO';
  motivo?: string;
}

/** Assinatura inválida do webhook → HTTP 401 */
export class WebhookNaoAutorizadoError extends ErroDominio {
  constructor() {
    super('WEBHOOK_NAO_AUTORIZADO', 'Assinatura do webhook inválida.');
  }
}

/**
 * Integração com o provedor de pagamento (desacoplada via porta GatewayPagamento).
 *
 * Tolerância a falhas:
 *  - a tentativa é registrada como PENDENTE ANTES da chamada externa (nada se perde se a API cair no meio);
 *  - cada chamada tem timeout e é repetida com backoff exponencial;
 *  - esgotadas as tentativas, o pagamento fica ERRO, o pedido continua aguardando e a API responde 503;
 *  - Idempotency-Key evita cobrança duplicada em reenvios do cliente;
 *  - confirmações assíncronas chegam pelo webhook, que também é idempotente.
 */
@Injectable()
export class PagamentosService {
  private readonly logger = new Logger('PagamentosService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly fidelidade: FidelidadeService,
    private readonly pedidos: PedidosService,
    @Inject(GATEWAY_PAGAMENTO) private readonly gateway: GatewayPagamento,
    @Inject(CONFIGURACAO) private readonly config: Configuracao,
  ) {}

  async solicitar(ator: Ator, input: SolicitarPagamentoInput, idempotencyKey: string | undefined, ctx: ContextoRequisicao) {
    if (idempotencyKey) {
      const existente = await this.prisma.pagamento.findUnique({ where: { idempotencyKey } });
      if (existente) return { ...(await this.resultado(ator, existente)), reaproveitado: true };
    }

    const pedido = await this.pedidos.carregarVisivel(ator, input.pedidoId);
    if (pedido.status === 'CANCELADO') throw new RegraNegocioError('PEDIDO_CANCELADO', 'Pedido cancelado não pode ser pago.');
    if (!aceitaPagamento(pedido.status)) throw new RegraNegocioError('PEDIDO_JA_PAGO', `O pedido já foi pago (status atual: ${pedido.status}).`);
    const pendente = await this.prisma.pagamento.findFirst({ where: { pedidoId: pedido.id, status: 'PENDENTE' } });
    if (pendente) {
      throw new RegraNegocioError('PAGAMENTO_EM_ANDAMENTO', 'Já existe um pagamento aguardando confirmação para este pedido.', [{ field: 'pedidoId', issue: `pagamento ${pendente.id}` }]);
    }

    const forma = input.formaPagamento ?? pedido.formaPagamento;
    const chave = idempotencyKey ?? `pag-${pedido.id}-${randomUUID()}`;
    const pagamento = await this.prisma.pagamento.create({
      data: { pedidoId: pedido.id, forma, valor: pedido.total, status: 'PENDENTE', idempotencyKey: chave },
    });
    await this.auditoria.registrar({ ator, acao: 'PAGAMENTO_SOLICITADO', entidade: 'Pagamento', entidadeId: pagamento.id, detalhes: { pedidoId: pedido.id, valor: Number(pedido.total), forma }, ctx });

    let resposta: RespostaGateway;
    let tentativas = 0;
    try {
      resposta = await this.comRetentativas(() => {
        tentativas++;
        return this.gateway.solicitar({ pedidoId: pedido.id, valorCentavos: paraCentavos(pedido.total), forma, idempotencyKey: chave, simulacao: input.simulacao });
      });
    } catch (e) {
      await this.prisma.pagamento.update({
        where: { id: pagamento.id },
        data: { status: 'ERRO', tentativas, motivoRecusa: 'Gateway indisponível (timeout)' },
      });
      await this.auditoria.registrar({ ator, acao: 'PAGAMENTO_FALHA_GATEWAY', entidade: 'Pagamento', entidadeId: pagamento.id, detalhes: { pedidoId: pedido.id, tentativas, erro: String(e?.message ?? e) }, ctx });
      throw new ServicoExternoIndisponivelError(
        'GATEWAY_INDISPONIVEL',
        'O serviço de pagamento não respondeu. O pedido continua AGUARDANDO_PAGAMENTO e pode ser pago novamente.',
        [{ field: 'pagamentoId', issue: `Tentativa ${pagamento.id} registrada com status ERRO após ${tentativas} chamada(s)` }],
      );
    }

    const atualizado = await this.aplicarResposta(pagamento, resposta, ator, ctx, tentativas);
    return { ...(await this.resultado(ator, atualizado)), reaproveitado: false };
  }

  /** Confirmação assíncrona enviada pelo provedor (ex.: PIX pago minutos depois). */
  async webhook(assinatura: string | undefined, input: WebhookPagamentoInput, ctx: ContextoRequisicao) {
    if (!this.assinaturaValida(assinatura)) throw new WebhookNaoAutorizadoError();
    const pagamento = await this.prisma.pagamento.findUnique({ where: { transacaoExternaId: input.transacaoId } });
    if (!pagamento) throw new NaoEncontradoError('PAGAMENTO_NAO_ENCONTRADO', 'Transação desconhecida.', [{ field: 'transacaoId', issue: input.transacaoId }]);
    if (pagamento.status !== 'PENDENTE') {
      // Provedores reenviam webhooks: processar duas vezes não pode mudar nada.
      return { recebido: true, processado: false, motivo: `Pagamento já estava ${pagamento.status}` };
    }
    await this.aplicarResposta(
      pagamento,
      { status: input.status, transacaoId: input.transacaoId, motivo: input.motivo, payload: { ...input, via: 'webhook', recebidoEm: new Date().toISOString() } },
      null,
      ctx,
      pagamento.tentativas,
    );
    return { recebido: true, processado: true };
  }

  async listarPorPedido(ator: Ator, pedidoId: number) {
    await this.pedidos.carregarVisivel(ator, pedidoId);
    const lista = await this.prisma.pagamento.findMany({ where: { pedidoId }, orderBy: { id: 'asc' } });
    return lista.map((p) => this.formatar(p));
  }

  // ---------------------------------------------------------------------------
  /** Grava o resultado do gateway e atualiza o pedido — tudo numa transação. */
  private async aplicarResposta(pagamento: Pagamento, r: RespostaGateway, ator: Ator | null, ctx: ContextoRequisicao, tentativas: number) {
    return this.prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUniqueOrThrow({ where: { id: pagamento.pedidoId } });
      const status = r.status === 'APROVADO' ? 'APROVADO' : r.status === 'RECUSADO' ? 'RECUSADO' : 'PENDENTE';
      const atualizado = await tx.pagamento.update({
        where: { id: pagamento.id },
        data: { status, transacaoExternaId: r.transacaoId, motivoRecusa: r.motivo ?? null, respostaGateway: r.payload as Prisma.InputJsonValue, tentativas },
      });
      if (status === 'APROVADO') {
        await this.pedidos.transicionar(tx, pedido.id, pedido.status, 'PAGO', ator?.id ?? null, `Pagamento ${pagamento.id} aprovado (${r.transacaoId})`);
        if (pedido.clienteId) await this.fidelidade.acumular(tx, pedido.clienteId, paraCentavos(pedido.total), pedido.id);
      } else if (status === 'RECUSADO') {
        await this.pedidos.transicionar(tx, pedido.id, pedido.status, 'PAGAMENTO_RECUSADO', ator?.id ?? null, r.motivo ?? 'Pagamento recusado');
      }
      if (status !== 'PENDENTE') {
        await this.auditoria.registrar(
          { ator, acao: status === 'APROVADO' ? 'PAGAMENTO_APROVADO' : 'PAGAMENTO_RECUSADO', entidade: 'Pagamento', entidadeId: pagamento.id, detalhes: { pedidoId: pedido.id, transacaoId: r.transacaoId, motivo: r.motivo }, ctx },
          tx,
        );
      }
      return atualizado;
    });
  }

  /** Timeout por chamada + backoff exponencial (100 ms, 200 ms, ...). Só repete falhas de disponibilidade. */
  private async comRetentativas<T>(fn: () => Promise<T>): Promise<T> {
    const max = this.config.paymentMaxRetries;
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await this.comTimeout(fn(), this.config.paymentTimeoutMs);
      } catch (e) {
        if (!(e instanceof GatewayIndisponivelError) || tentativa >= max) throw e;
        const espera = 100 * 2 ** tentativa;
        this.logger.warn(`Gateway indisponível (tentativa ${tentativa + 1}/${max + 1}); nova tentativa em ${espera} ms`);
        await new Promise((r) => setTimeout(r, espera));
      }
    }
  }

  private comTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout;
    const limite = new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new GatewayIndisponivelError(`Sem resposta em ${ms} ms`)), ms);
    });
    return Promise.race([p, limite]).finally(() => clearTimeout(timer));
  }

  private assinaturaValida(recebida: string | undefined): boolean {
    if (!recebida) return false;
    const a = Buffer.from(recebida);
    const b = Buffer.from(this.config.paymentWebhookSecret);
    return a.length === b.length && timingSafeEqual(a, b); // comparação em tempo constante
  }

  private async resultado(ator: Ator, pagamento: Pagamento) {
    const pedido = await this.prisma.pedido.findUniqueOrThrow({ where: { id: pagamento.pedidoId }, select: { id: true, status: true, total: true } });
    const mensagens: Record<string, string> = {
      APROVADO: 'Pagamento aprovado. O pedido foi enviado para a cozinha.',
      RECUSADO: `Pagamento recusado: ${pagamento.motivoRecusa ?? 'motivo não informado'}. O pedido pode ser pago novamente.`,
      PENDENTE: 'Pagamento em processamento. A confirmação chegará pelo provedor (webhook).',
      ERRO: 'Falha de comunicação com o provedor de pagamento.',
      ESTORNADO: 'Pagamento estornado.',
    };
    return {
      pagamento: this.formatar(pagamento),
      pedido: { id: pedido.id, status: pedido.status, total: Number(pedido.total) },
      mensagem: mensagens[pagamento.status],
    };
  }

  private formatar(p: Pagamento) {
    return {
      id: p.id,
      pedidoId: p.pedidoId,
      forma: p.forma,
      valor: Number(p.valor),
      status: p.status,
      transacaoExternaId: p.transacaoExternaId,
      motivoRecusa: p.motivoRecusa,
      tentativas: p.tentativas,
      respostaGateway: p.respostaGateway,
      createdAt: p.createdAt,
    };
  }
}
