import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  GatewayIndisponivelError,
  GatewayPagamento,
  RespostaGateway,
  SolicitacaoPagamento,
} from '../../application/portas/gateway-pagamento.port';

/**
 * ADAPTADOR MOCK do provedor de pagamentos.
 * Simula latência e as respostas de um PSP real. O resultado é determinístico
 * para permitir testes reproduzíveis:
 *   - simulacao = RECUSAR      → RECUSADO (saldo insuficiente)
 *   - simulacao = PENDENTE     → PENDENTE (ex.: PIX aguardando; confirmado depois via webhook)
 *   - simulacao = INDISPONIVEL → lança GatewayIndisponivelError (timeout)
 *   - sem simulacao / APROVAR  → APROVADO
 * Mesma idempotencyKey → mesma resposta (como fazem os PSPs reais).
 */
@Injectable()
export class GatewayPagamentoMock implements GatewayPagamento {
  private readonly logger = new Logger('GatewayPagamentoMock');
  private readonly respostasPorChave = new Map<string, RespostaGateway>();

  async solicitar(req: SolicitacaoPagamento): Promise<RespostaGateway> {
    await this.latencia();
    const anterior = this.respostasPorChave.get(req.idempotencyKey);
    if (anterior) return anterior;

    if (req.simulacao === 'INDISPONIVEL') {
      this.logger.warn(`Simulando indisponibilidade do gateway (pedido ${req.pedidoId})`);
      throw new GatewayIndisponivelError('Tempo de resposta do gateway excedido');
    }

    const transacaoId = `mock_tx_${randomUUID()}`;
    let resposta: RespostaGateway;
    if (req.simulacao === 'RECUSAR') {
      resposta = this.montar('RECUSADO', transacaoId, req, 'Transação não autorizada: saldo insuficiente', '51');
    } else if (req.simulacao === 'PENDENTE') {
      resposta = this.montar('PENDENTE', transacaoId, req);
    } else {
      resposta = this.montar('APROVADO', transacaoId, req, undefined, '00');
    }
    this.respostasPorChave.set(req.idempotencyKey, resposta);
    this.logger.log(`Pedido ${req.pedidoId}: ${resposta.status} (${transacaoId})`);
    return resposta;
  }

  async estornar(transacaoId: string, valorCentavos: number) {
    await this.latencia();
    return {
      estornado: true,
      payload: { provider: 'raizes-pay-mock', operation: 'refund', transactionId: transacaoId, amount: valorCentavos, refundedAt: new Date().toISOString() },
    };
  }

  private montar(
    status: RespostaGateway['status'],
    transacaoId: string,
    req: SolicitacaoPagamento,
    motivo?: string,
    codigoAutorizacao?: string,
  ): RespostaGateway {
    return {
      status,
      transacaoId,
      motivo,
      payload: {
        provider: 'raizes-pay-mock',
        transactionId: transacaoId,
        status,
        amount: req.valorCentavos,
        currency: 'BRL',
        method: req.forma,
        responseCode: codigoAutorizacao ?? null,
        message: motivo ?? (status === 'PENDENTE' ? 'Aguardando confirmação' : 'Transação autorizada'),
        processedAt: new Date().toISOString(),
      },
    };
  }

  private latencia() {
    return new Promise((r) => setTimeout(r, 30 + Math.random() * 50));
  }
}
