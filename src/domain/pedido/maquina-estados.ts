import { AcessoNegadoError, RegraNegocioError } from '../comum/erros';
import { Perfil, StatusPedido } from '../comum/enums';

/**
 * Máquina de estados do pedido.
 *
 *  AGUARDANDO_PAGAMENTO ──aprovado──▶ PAGO ──▶ EM_PREPARO ──▶ PRONTO ──▶ ENTREGUE
 *        │  ▲  │                        │           │
 *  recusado │  └─nova tentativa aprovada┘           │
 *        ▼  │                                       │
 *  PAGAMENTO_RECUSADO                               │
 *        └──────────────┴────────┴──────────────────┴──▶ CANCELADO
 *
 * ENTREGUE e CANCELADO são estados finais.
 */
const TRANSICOES: Record<StatusPedido, readonly StatusPedido[]> = {
  AGUARDANDO_PAGAMENTO: ['PAGO', 'PAGAMENTO_RECUSADO', 'CANCELADO'],
  PAGAMENTO_RECUSADO: ['PAGO', 'PAGAMENTO_RECUSADO', 'CANCELADO'],
  PAGO: ['EM_PREPARO', 'CANCELADO'],
  EM_PREPARO: ['PRONTO', 'CANCELADO'],
  PRONTO: ['ENTREGUE'],
  ENTREGUE: [],
  CANCELADO: [],
};

/** Transições operacionais (feitas por pessoas via PATCH /pedidos/{id}/status) e quem pode fazê-las. */
export const TRANSICOES_OPERACIONAIS: Partial<Record<StatusPedido, readonly Perfil[]>> = {
  EM_PREPARO: ['COZINHA', 'GERENTE', 'ADMIN'],
  PRONTO: ['COZINHA', 'GERENTE', 'ADMIN'],
  ENTREGUE: ['ATENDENTE', 'GERENTE', 'ADMIN'],
};

/** Em quais status cada perfil pode cancelar um pedido. */
const CANCELAMENTO_PERMITIDO: Record<Perfil, readonly StatusPedido[]> = {
  CLIENTE: ['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO'],
  ATENDENTE: ['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO', 'PAGO'],
  COZINHA: [],
  GERENTE: ['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO', 'PAGO', 'EM_PREPARO'],
  ADMIN: ['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO', 'PAGO', 'EM_PREPARO'],
};

export function podeTransitar(de: StatusPedido, para: StatusPedido): boolean {
  return TRANSICOES[de].includes(para);
}

export function garantirTransicao(de: StatusPedido, para: StatusPedido): void {
  if (!podeTransitar(de, para)) {
    throw new RegraNegocioError(
      'TRANSICAO_STATUS_INVALIDA',
      `Não é possível alterar o pedido de ${de} para ${para}.`,
      [{ field: 'status', issue: `Transições permitidas a partir de ${de}: ${TRANSICOES[de].join(', ') || 'nenhuma (estado final)'}` }],
    );
  }
}

/** Valida uma transição operacional solicitada por uma pessoa (cozinha/atendente/gerente). */
export function garantirTransicaoOperacional(perfil: Perfil, de: StatusPedido, para: StatusPedido): void {
  const perfisPermitidos = TRANSICOES_OPERACIONAIS[para];
  if (!perfisPermitidos) {
    throw new RegraNegocioError(
      'STATUS_NAO_OPERACIONAL',
      `O status ${para} não pode ser definido manualmente. Use o fluxo de pagamento ou de cancelamento.`,
      [{ field: 'status', issue: `Valores aceitos: ${Object.keys(TRANSICOES_OPERACIONAIS).join(', ')}` }],
    );
  }
  if (!perfisPermitidos.includes(perfil)) {
    throw new AcessoNegadoError(`O perfil ${perfil} não pode mover pedidos para ${para}.`);
  }
  garantirTransicao(de, para);
}

export function garantirCancelamento(perfil: Perfil, status: StatusPedido): void {
  if (status === 'CANCELADO' || status === 'ENTREGUE') {
    throw new RegraNegocioError('PEDIDO_FINALIZADO', `Pedido já está ${status} e não pode ser cancelado.`);
  }
  if (!CANCELAMENTO_PERMITIDO[perfil].includes(status)) {
    throw new AcessoNegadoError(`O perfil ${perfil} não pode cancelar pedidos com status ${status}.`);
  }
}

/** Status a partir dos quais se pode solicitar (ou repetir) o pagamento. */
export function aceitaPagamento(status: StatusPedido): boolean {
  return status === StatusPedido.AGUARDANDO_PAGAMENTO || status === StatusPedido.PAGAMENTO_RECUSADO;
}

/** Se o cancelamento deve devolver os itens ao estoque (antes do preparo os insumos não foram usados). */
export function devolveEstoqueAoCancelar(status: StatusPedido): boolean {
  return status !== StatusPedido.EM_PREPARO;
}
