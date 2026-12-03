import { CanalPedido } from '../comum/enums';
import { Centavos, percentualDe } from '../comum/dinheiro';

export interface ItemParaCalculo {
  produtoId: number;
  quantidade: number;
  precoUnitario: Centavos;
}

export interface PromocaoVigente {
  id: number;
  percentual: number;
  produtoId: number | null;
  unidadeId: number | null;
  canal: CanalPedido | null;
  inicio: Date;
  fim: Date;
}

export interface ItemCalculado extends ItemParaCalculo {
  bruto: Centavos;
  desconto: Centavos;
  subtotal: Centavos;
  promocaoId: number | null;
}

export interface ResultadoCalculo {
  itens: ItemCalculado[];
  subtotal: Centavos; // soma bruta dos itens
  descontoPromocao: Centavos;
  totalAposPromocao: Centavos;
}

/** Promoção se aplica se produto, unidade, canal e período combinam (null = qualquer). */
export function promocaoAplicavel(
  p: PromocaoVigente,
  produtoId: number,
  unidadeId: number,
  canal: CanalPedido,
  agora: Date,
): boolean {
  return (
    (p.produtoId === null || p.produtoId === produtoId) &&
    (p.unidadeId === null || p.unidadeId === unidadeId) &&
    (p.canal === null || p.canal === canal) &&
    p.inicio <= agora &&
    agora <= p.fim
  );
}

/**
 * Calcula valores do pedido. Promoções NÃO são cumulativas: cada item recebe
 * a de maior percentual entre as aplicáveis.
 */
export function calcularPedido(
  itens: ItemParaCalculo[],
  promocoes: PromocaoVigente[],
  unidadeId: number,
  canal: CanalPedido,
  agora: Date = new Date(),
): ResultadoCalculo {
  const calculados = itens.map((item) => {
    const bruto = item.precoUnitario * item.quantidade;
    const melhor = promocoes
      .filter((p) => promocaoAplicavel(p, item.produtoId, unidadeId, canal, agora))
      .sort((a, b) => b.percentual - a.percentual)[0];
    const desconto = melhor ? percentualDe(bruto, melhor.percentual) : 0;
    return { ...item, bruto, desconto, subtotal: bruto - desconto, promocaoId: melhor?.id ?? null };
  });
  const subtotal = calculados.reduce((s, i) => s + i.bruto, 0);
  const descontoPromocao = calculados.reduce((s, i) => s + i.desconto, 0);
  return { itens: calculados, subtotal, descontoPromocao, totalAposPromocao: subtotal - descontoPromocao };
}

/** Agrupa itens repetidos (mesmo produto informado duas vezes) somando quantidades. */
export function consolidarItens<T extends { produtoId: number; quantidade: number }>(itens: T[]): T[] {
  const mapa = new Map<number, T>();
  for (const item of itens) {
    const existente = mapa.get(item.produtoId);
    if (existente) existente.quantidade += item.quantidade;
    else mapa.set(item.produtoId, { ...item });
  }
  return [...mapa.values()];
}
