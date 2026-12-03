import { TipoUnidade } from '../comum/enums';

export interface ProdutoDisponibilidade {
  ativo: boolean;
  exigeCozinhaCompleta: boolean;
  sazonal: boolean;
  disponivelDe: Date | null;
  disponivelAte: Date | null;
}

export type MotivoIndisponibilidade =
  | 'PRODUTO_INATIVO'
  | 'FORA_DO_CARDAPIO_DA_UNIDADE'
  | 'FORA_DA_TEMPORADA'
  | 'EXIGE_COZINHA_COMPLETA';

/**
 * Decide se um produto pode ser vendido em uma unidade numa data.
 * Retorna null quando disponível, ou o motivo da indisponibilidade.
 * (O saldo de estoque é verificado à parte, no momento da venda.)
 */
export function motivoIndisponibilidade(
  produto: ProdutoDisponibilidade,
  itemCardapioAtivo: boolean | null,
  tipoUnidade: TipoUnidade,
  data: Date = new Date(),
): MotivoIndisponibilidade | null {
  if (!produto.ativo) return 'PRODUTO_INATIVO';
  if (!itemCardapioAtivo) return 'FORA_DO_CARDAPIO_DA_UNIDADE';
  if (produto.exigeCozinhaCompleta && tipoUnidade !== 'COMPLETA') return 'EXIGE_COZINHA_COMPLETA';
  if (produto.sazonal && !dentroDaTemporada(produto, data)) return 'FORA_DA_TEMPORADA';
  return null;
}

function dentroDaTemporada(p: ProdutoDisponibilidade, data: Date): boolean {
  const dia = data.toISOString().slice(0, 10);
  const de = p.disponivelDe?.toISOString().slice(0, 10);
  const ate = p.disponivelAte?.toISOString().slice(0, 10);
  return (!de || dia >= de) && (!ate || dia <= ate);
}
