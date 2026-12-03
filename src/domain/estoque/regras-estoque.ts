import { RegraNegocioError } from '../comum/erros';
import { TipoMovimentacao } from '../comum/enums';

/** Calcula o novo saldo após uma movimentação, impedindo saldo negativo. */
export function aplicarMovimentacao(saldoAtual: number, tipo: TipoMovimentacao, quantidade: number): number {
  let novo: number;
  switch (tipo) {
    case 'ENTRADA':
    case 'ESTORNO':
      novo = saldoAtual + quantidade;
      break;
    case 'SAIDA':
    case 'VENDA':
      novo = saldoAtual - quantidade;
      break;
    case 'AJUSTE': // inventário: a quantidade informada passa a ser o saldo
      novo = quantidade;
      break;
  }
  if (novo < 0) {
    throw new RegraNegocioError('ESTOQUE_INSUFICIENTE', 'A movimentação deixaria o estoque negativo.', [
      { field: 'quantidade', issue: `Disponível: ${saldoAtual}` },
    ]);
  }
  return novo;
}
