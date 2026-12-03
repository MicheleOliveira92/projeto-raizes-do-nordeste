/**
 * Utilitários monetários. Todos os cálculos são feitos em CENTAVOS (inteiros)
 * para evitar erros de arredondamento de ponto flutuante (ex.: 0.1 + 0.2).
 */
export type Centavos = number;

export function paraCentavos(valor: number | string | { toString(): string }): Centavos {
  const n = typeof valor === 'number' ? valor : Number(valor.toString());
  return Math.round(n * 100);
}

export function paraReais(centavos: Centavos): number {
  return Math.round(centavos) / 100;
}

/** Aplica percentual (ex.: 10 = 10%) e arredonda para o centavo mais próximo. */
export function percentualDe(centavos: Centavos, percentual: number): Centavos {
  return Math.round((centavos * percentual) / 100);
}
