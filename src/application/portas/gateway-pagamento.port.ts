import { FormaPagamento } from '../../domain/comum/enums';

/**
 * PORTA (Ports & Adapters) para o provedor externo de pagamentos.
 * A aplicação depende só desta interface; o adaptador concreto fica na
 * infraestrutura (hoje um mock; amanhã um PSP real) — troca sem mexer nas regras.
 */
export const GATEWAY_PAGAMENTO = Symbol('GATEWAY_PAGAMENTO');

/** Permite ao corretor forçar o resultado do mock. Ignorado por um gateway real. */
export type SimulacaoPagamento = 'APROVAR' | 'RECUSAR' | 'PENDENTE' | 'INDISPONIVEL';

export interface SolicitacaoPagamento {
  pedidoId: number;
  valorCentavos: number;
  forma: FormaPagamento;
  idempotencyKey: string;
  simulacao?: SimulacaoPagamento;
}

export interface RespostaGateway {
  status: 'APROVADO' | 'RECUSADO' | 'PENDENTE';
  transacaoId: string;
  motivo?: string;
  /** Payload bruto devolvido pelo provedor (guardado para auditoria/conciliação). */
  payload: Record<string, unknown>;
}

export interface GatewayPagamento {
  solicitar(req: SolicitacaoPagamento): Promise<RespostaGateway>;
  estornar(transacaoId: string, valorCentavos: number): Promise<{ estornado: boolean; payload: Record<string, unknown> }>;
}

/** Lançado pelo adaptador quando o provedor não responde a tempo ou está fora do ar. */
export class GatewayIndisponivelError extends Error {
  constructor(message = 'Gateway de pagamento indisponível') {
    super(message);
  }
}
