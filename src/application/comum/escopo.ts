import { Ator } from '../../domain/comum/ator';
import { AcessoNegadoError } from '../../domain/comum/erros';

/**
 * Regras de escopo multiunidade: funcionários só operam a própria unidade;
 * ADMIN (matriz) enxerga toda a rede.
 */
export function garantirAcessoUnidade(ator: Ator, unidadeId: number): void {
  if (ator.perfil === 'ADMIN') return;
  if (ator.unidadeId !== unidadeId) {
    throw new AcessoNegadoError('Você só pode operar dados da sua própria unidade.', [
      { field: 'unidadeId', issue: `Sua unidade: ${ator.unidadeId ?? 'nenhuma'}` },
    ]);
  }
}

/** Retorna a unidade que o ator pode consultar (ou undefined = todas). */
export function unidadeDoEscopo(ator: Ator, unidadeSolicitada?: number): number | undefined {
  if (ator.perfil === 'ADMIN') return unidadeSolicitada;
  if (unidadeSolicitada !== undefined) garantirAcessoUnidade(ator, unidadeSolicitada);
  return ator.unidadeId ?? -1;
}
