import { RegraNegocioError } from '../comum/erros';
import { Centavos } from '../comum/dinheiro';

/**
 * Regras do programa de fidelidade "Raízes+":
 *  - Acúmulo: 1 ponto a cada R$ 1,00 pago (valor final, após descontos), arredondado para baixo.
 *  - Resgate: 10 pontos = R$ 1,00 de desconto; mínimo de 100 pontos por resgate;
 *    múltiplos de 10; desconto limitado a 50% do valor do pedido após promoções.
 *  - Só participa quem deu consentimento explícito para a finalidade FIDELIDADE (LGPD).
 */
export const REGRAS_FIDELIDADE = {
  PONTOS_POR_REAL: 1,
  CENTAVOS_POR_PONTO: 10, // 10 pontos = 100 centavos
  RESGATE_MINIMO: 100,
  MULTIPLO_RESGATE: 10,
  PERCENTUAL_MAXIMO_DESCONTO: 50,
} as const;

export function pontosGanhos(valorPago: Centavos): number {
  return Math.floor(valorPago / 100) * REGRAS_FIDELIDADE.PONTOS_POR_REAL;
}

/** Valida o resgate e retorna o desconto em centavos. */
export function calcularDescontoResgate(pontos: number, saldo: number, valorPedido: Centavos): Centavos {
  const R = REGRAS_FIDELIDADE;
  if (pontos < R.RESGATE_MINIMO || pontos % R.MULTIPLO_RESGATE !== 0) {
    throw new RegraNegocioError(
      'RESGATE_INVALIDO',
      `O resgate deve ser de no mínimo ${R.RESGATE_MINIMO} pontos, em múltiplos de ${R.MULTIPLO_RESGATE}.`,
      [{ field: 'pontosResgatar', issue: `Informado: ${pontos}` }],
    );
  }
  if (pontos > saldo) {
    throw new RegraNegocioError('SALDO_PONTOS_INSUFICIENTE', 'Saldo de pontos insuficiente para o resgate.', [
      { field: 'pontosResgatar', issue: `Saldo disponível: ${saldo}` },
    ]);
  }
  const desconto = pontos * R.CENTAVOS_POR_PONTO;
  const limite = Math.floor((valorPedido * R.PERCENTUAL_MAXIMO_DESCONTO) / 100);
  if (desconto > limite) {
    throw new RegraNegocioError(
      'RESGATE_ACIMA_DO_LIMITE',
      `O desconto por pontos não pode ultrapassar ${R.PERCENTUAL_MAXIMO_DESCONTO}% do valor do pedido.`,
      [{ field: 'pontosResgatar', issue: `Máximo de pontos para este pedido: ${Math.floor(limite / R.CENTAVOS_POR_PONTO / R.MULTIPLO_RESGATE) * R.MULTIPLO_RESGATE}` }],
    );
  }
  return desconto;
}
